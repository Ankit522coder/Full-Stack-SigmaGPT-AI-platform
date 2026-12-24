import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import WebSocket, { WebSocketServer } from "ws";
import realtimeRoutes, { attachRealtimeWebSocket } from "../routes/realtime.js";

const listen = (server) => new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
});

const closeServer = (server) => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
});

test("realtime route relays PCM and final transcripts", async(t) => {
    const previousKey = process.env.OPENROUTER_API_KEY;
    const previousModel = process.env.OPENROUTER_STT_MODEL;
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    process.env.OPENROUTER_STT_MODEL = "inworld/inworld-stt-1.5-realtime:free";

    const providerServer = createServer();
    const provider = new WebSocketServer({ server: providerServer });
    const providerState = { authorization: null, model: null, config: null, audioReceived: false };
    provider.on("connection", (socket, request) => {
        providerState.authorization = request.headers.authorization;
        providerState.model = new URL(request.url, "http://localhost").searchParams.get("model");
        socket.on("message", (data, isBinary) => {
            if (isBinary) {
                providerState.audioReceived = true;
                socket.send(JSON.stringify({
                    result: { transcription: { transcript: "hello", isFinal: false } }
                }));
                return;
            }

            const message = JSON.parse(data.toString());
            if (message.transcribeConfig) {
                providerState.config = message;
            } else if (message.closeStream) {
                socket.send(JSON.stringify({
                    result: { transcription: { transcript: "hello there", isFinal: true } }
                }));
                socket.close();
            }
        });
    });
    await listen(providerServer);

    const app = express();
    app.use(express.json());
    app.use("/api/audio", (req, _res, next) => {
        req.user = { id: "test-user" };
        next();
    }, realtimeRoutes);
    const server = createServer(app);
    await listen(server);
    const webSocketServer = attachRealtimeWebSocket(
        server,
        `ws://127.0.0.1:${providerServer.address().port}`
    );
    let client;

    t.after(async() => {
        if (client && client.readyState !== WebSocket.CLOSED) {
            const closed = once(client, "close");
            client.close();
            await closed;
        }
        await new Promise(resolve => webSocketServer.close(resolve));
        await new Promise(resolve => provider.close(resolve));
        await closeServer(server);
        await closeServer(providerServer);
        if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
        else process.env.OPENROUTER_API_KEY = previousKey;
        if (previousModel === undefined) delete process.env.OPENROUTER_STT_MODEL;
        else process.env.OPENROUTER_STT_MODEL = previousModel;
    });

    const address = server.address();
    const ticketResponse = await fetch(`http://127.0.0.1:${address.port}/api/audio/realtime-session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sampleRateHertz: 16000 })
    });
    assert.equal(ticketResponse.status, 201);
    const { ticket } = await ticketResponse.json();
    assert.ok(ticket);

    const transcripts = [];
    const finalTranscript = new Promise((resolve, reject) => {
        client = new WebSocket(`ws://127.0.0.1:${address.port}/api/audio/realtime?ticket=${ticket}`);
        const timeout = setTimeout(() => reject(new Error("Timed out waiting for final transcript")), 5000);
        client.on("error", reject);
        client.on("message", data => {
            const message = JSON.parse(data.toString());
            if (message.type === "ready") {
                client.send(Buffer.from([0, 0, 1, 0]), { binary: true });
            } else if (message.type === "transcription") {
                transcripts.push(message);
                if (!message.isFinal) client.send(JSON.stringify({ type: "stop" }));
                else {
                    clearTimeout(timeout);
                    resolve(message.transcript);
                }
            } else if (message.type === "error") {
                clearTimeout(timeout);
                reject(new Error(message.message));
            }
        });
    });

    assert.equal(await finalTranscript, "hello there");
    assert.deepEqual(transcripts.map(message => message.isFinal), [false, true]);
    assert.equal(providerState.authorization, "Bearer test-openrouter-key");
    assert.equal(providerState.model, "inworld/inworld-stt-1.5-realtime:free");
    assert.deepEqual(providerState.config, {
        audioProtocol: "BINARY",
        transcribeConfig: {
            audioEncoding: "LINEAR16",
            sampleRateHertz: 16000,
            numberOfChannels: 1
        }
    });
    assert.equal(providerState.audioReceived, true);
});
