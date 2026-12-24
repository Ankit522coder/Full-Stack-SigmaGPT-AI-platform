import { randomBytes } from "node:crypto";
import express from "express";
import "dotenv/config";
import WebSocket, { WebSocketServer } from "ws";

const router = express.Router();
const realtimeTickets = new Map();
const ticketLifetimeMs = 30_000;
const maxSessionMs = 180_000;
const maxBufferedAudioBytes = 1_000_000;

router.post("/realtime-session", (req, res) => {
    if (!process.env.OPENROUTER_API_KEY) {
        return res.status(503).json({ error: "OPENROUTER_API_KEY is not configured" });
    }

    const sampleRateHertz = Number(req.body?.sampleRateHertz);
    if (!Number.isInteger(sampleRateHertz) || sampleRateHertz < 8000 || sampleRateHertz > 48000) {
        return res.status(400).json({ error: "Audio sample rate must be between 8000 and 48000 Hz" });
    }

    const now = Date.now();
    for (const [ticket, session] of realtimeTickets) {
        if (session.expiresAt <= now || session.userId === req.user.id) {
            realtimeTickets.delete(ticket);
        }
    }

    const ticket = randomBytes(32).toString("hex");
    realtimeTickets.set(ticket, {
        userId: req.user.id,
        sampleRateHertz,
        expiresAt: now + ticketLifetimeMs
    });

    res.set("Cache-Control", "no-store");
    return res.status(201).json({ ticket });
});

export const attachRealtimeWebSocket = (
    server,
    realtimeEndpoint = "wss://openrouter.ai/api/alpha/realtime"
) => {
    const webSocketServer = new WebSocketServer({
        noServer: true,
        maxPayload: 32 * 1024,
        perMessageDeflate: false
    });

    server.on("upgrade", (request, socket, head) => {
        const requestUrl = new URL(request.url, "http://localhost");
        if (requestUrl.pathname !== "/api/audio/realtime") {
            socket.destroy();
            return;
        }

        const ticket = requestUrl.searchParams.get("ticket");
        const session = ticket ? realtimeTickets.get(ticket) : null;
        if (!session || session.expiresAt <= Date.now()) {
            if (ticket) realtimeTickets.delete(ticket);
            socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
            socket.destroy();
            return;
        }
        realtimeTickets.delete(ticket);

        webSocketServer.handleUpgrade(request, socket, head, client => {
            webSocketServer.emit("connection", client, request, session);
        });
    });

    webSocketServer.on("connection", (client, _request, session) => {
        const model = process.env.OPENROUTER_STT_MODEL || "inworld/inworld-stt-1.5-realtime:free";
        const upstreamUrl = new URL(realtimeEndpoint);
        upstreamUrl.searchParams.set("model", model);
        const upstream = new WebSocket(upstreamUrl, {
            headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
            maxPayload: 32 * 1024,
            perMessageDeflate: false
        });
        let closeRequested = false;
        let failureReported = false;
        let drainTimeout;

        const sendClient = (message) => {
            if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(message));
        };
        const reportFailure = (message) => {
            if (failureReported) return;
            failureReported = true;
            sendClient({ type: "error", message });
        };

        const sessionTimeout = setTimeout(() => {
            reportFailure("Realtime voice sessions are limited to three minutes. Stop and start a new recording.");
            closeRequested = true;
            if (upstream.readyState === WebSocket.OPEN) {
                upstream.send(JSON.stringify({ closeStream: {} }));
            }
            drainTimeout = setTimeout(() => {
                upstream.terminate();
                if (client.readyState === WebSocket.OPEN) client.close(1000);
            }, 10_000);
        }, maxSessionMs);

        upstream.on("open", () => {
            upstream.send(JSON.stringify({
                audioProtocol: "BINARY",
                transcribeConfig: {
                    audioEncoding: "LINEAR16",
                    sampleRateHertz: session.sampleRateHertz,
                    numberOfChannels: 1
                }
            }));
            sendClient({ type: "ready" });
        });

        upstream.on("message", (data) => {
            let message;
            try {
                message = JSON.parse(data.toString());
            } catch {
                reportFailure("Received an invalid response from the realtime transcription service.");
                return;
            }

            const transcription = message?.result?.transcription;
            if (typeof transcription?.transcript === "string") {
                sendClient({
                    type: "transcription",
                    transcript: transcription.transcript,
                    isFinal: Boolean(transcription.isFinal)
                });
            }

            const upstreamError = message?.error?.message || message?.error || message?.result?.error;
            if (upstreamError) {
                reportFailure(typeof upstreamError === "string"
                    ? upstreamError
                    : "Realtime transcription failed.");
            }
        });

        upstream.on("unexpected-response", (_request, response) => {
            const message = response.statusCode === 402
                ? "OpenRouter rejected the realtime session. Check account credit, realtime access, and free-model limits."
                : `OpenRouter realtime connection failed (${response.statusCode || "unknown status"}).`;
            reportFailure(message);
            response.resume();
            if (client.readyState === WebSocket.OPEN) client.close(1011);
        });

        upstream.on("error", (error) => {
            console.error("OpenRouter realtime WebSocket error:", error.message);
            reportFailure("Could not connect to OpenRouter realtime transcription.");
        });

        upstream.on("close", () => {
            clearTimeout(sessionTimeout);
            clearTimeout(drainTimeout);
            if (!closeRequested && !failureReported) {
                reportFailure("Realtime transcription disconnected unexpectedly.");
            }
            if (client.readyState === WebSocket.OPEN) client.close(1000);
        });

        client.on("message", (data, isBinary) => {
            if (isBinary) {
                if (upstream.readyState !== WebSocket.OPEN || upstream.bufferedAmount > maxBufferedAudioBytes) {
                    reportFailure("Realtime audio connection is not ready. Stop and try again.");
                    client.close(1011);
                    return;
                }
                if (data.length === 0 || data.length % 2 !== 0) {
                    reportFailure("Invalid PCM audio chunk received.");
                    client.close(1003);
                    return;
                }
                upstream.send(data, { binary: true });
                return;
            }

            let message;
            try {
                message = JSON.parse(data.toString());
            } catch {
                reportFailure("Invalid realtime control message.");
                client.close(1003);
                return;
            }

            if (message?.type !== "stop") {
                reportFailure("Unsupported realtime control message.");
                client.close(1003);
                return;
            }

            closeRequested = true;
            if (upstream.readyState === WebSocket.OPEN) {
                upstream.send(JSON.stringify({ closeStream: {} }));
                drainTimeout = setTimeout(() => {
                    upstream.terminate();
                    if (client.readyState === WebSocket.OPEN) client.close(1000);
                }, 10_000);
            } else {
                upstream.terminate();
            }
        });

        client.on("close", () => {
            clearTimeout(sessionTimeout);
            clearTimeout(drainTimeout);
            if (upstream.readyState === WebSocket.OPEN) {
                upstream.send(JSON.stringify({ closeStream: {} }));
                upstream.close();
            } else if (upstream.readyState !== WebSocket.CLOSED) {
                upstream.terminate();
            }
        });

        client.on("error", (error) => {
            console.error("Client realtime WebSocket error:", error.message);
        });
    });

    return webSocketServer;
};

export default router;
