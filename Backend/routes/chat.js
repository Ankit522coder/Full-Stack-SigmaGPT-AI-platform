import express from "express";
import Thread from "../models/Thread.js";
import getOpenRouterResponse, {
    getOpenRouterResponseStream,
    getAvailableModels,
    getDefaultModel,
    getModelDefinition
} from "../utils/openai.js";

const router = express.Router();

router.get("/models", (_req, res) => {
    res.json({
        models: getAvailableModels().map(({ id, name }) => ({ id, name })),
        defaultModel: getDefaultModel()
    });
});

//Get all threads
router.get("/thread", async(req, res) => {
    try {
        const threads = await Thread.find({ userId: req.user.id }).sort({ updatedAt: -1 }).lean();
        res.json(threads);
    } catch (err) {
        console.log(err);
        res.status(500).json({ error: "Failed to fetch threads" });
    }
});

router.get("/thread/:threadId", async(req, res)=> {
    const { threadId } = req.params;
    try {
        const thread = await Thread.findOne({ threadId, userId: req.user.id });

        if (!thread) {
            return res.status(404).json({ error: "Thread not found" });
        }

        res.json(thread.messages);
    } catch (err) {
        console.log(err);
        res.status(500).json({error: "Failed to fetch chat"});
    }
});

router.patch("/thread/:threadId", async(req, res) => {
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";

    if (!title || title.length > 120) {
        return res.status(400).json({ error: "Title must be between 1 and 120 characters" });
    }

    try {
        const thread = await Thread.findOneAndUpdate(
            { threadId: req.params.threadId, userId: req.user.id },
            { $set: { title } },
            { returnDocument: "after", runValidators: true, select: "threadId title" }
        ).lean();

        if (!thread) {
            return res.status(404).json({ error: "Thread not found" });
        }

        res.json({ threadId: thread.threadId, title: thread.title });
    } catch (err) {
        console.error("Error renaming thread:", err);
        res.status(500).json({ error: "Failed to rename thread" });
    }
});

router.delete("/thread/:threadId", async(req, res) => {
    const { threadId } = req.params;
    try {
        const deletedThread = await Thread.findOneAndDelete({ threadId, userId: req.user.id });

        if (!deletedThread) {
            return res.status(404).json({ error: "Thread not found" });
        }

        res.status(200).json({ success: "Thread deleted successfully" });
    } catch (err) {
        console.log(err);
        res.status(500).json({ error: "Failed to delete thread" });
    }
});

router.post("/chat", async(req, res) => {
    const threadId = typeof req.body?.threadId === "string" ? req.body.threadId : "";
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const requestedModel = req.body?.model;

    if(!threadId || !message) {
        return res.status(400).json({error: "missing required fields"});
    }

    if (
        requestedModel !== undefined &&
        (typeof requestedModel !== "string" || !getModelDefinition(requestedModel))
    ) {
        return res.status(400).json({ error: "Unsupported model" });
    }

    try {
        let thread = await Thread.findOne({ threadId, userId: req.user.id });

        if(!thread) {
            if (await Thread.exists({ threadId })) {
                return res.status(404).json({ error: "Thread not found" });
            }
            thread = new Thread({
                threadId,
                userId: req.user.id,
                title: message
            });
        }

        const messages = thread.messages.map(({ role, content, reasoning_details }) => ({
            role,
            content,
            ...(reasoning_details === undefined ? {} : { reasoning_details })
        }));
        messages.push({ role: "user", content: message });

        const modelId = requestedModel || getDefaultModel();
        let assistantMessage;

        if (req.body?.stream === true) {
            const controller = new AbortController();
            res.on("close", () => {
                if (!res.writableEnded) controller.abort();
            });
            res.status(200).set({
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache, no-transform",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no"
            });
            res.flushHeaders();
            const sendEvent = (event) => {
                if (!res.destroyed && !res.writableEnded) {
                    res.write(`data: ${JSON.stringify(event)}\n\n`);
                }
            };

            try {
                assistantMessage = await getOpenRouterResponseStream(
                    messages,
                    modelId,
                    content => sendEvent({ content }),
                    controller.signal
                );
            } catch (error) {
                console.error("Error streaming chat response:", error);
                const status = error.message === "OPENROUTER_API_KEY is not configured" ? 503 : 502;
                sendEvent({ error: error.message || "something went wrong", status });
                return res.end();
            }
        } else {
            assistantMessage = await getOpenRouterResponse(messages, modelId);
        }

        thread.messages.push({ role: "user", content: message });
        thread.messages.push(assistantMessage);
        thread.updatedAt = new Date();

        await thread.save();
        if (req.body?.stream === true) {
            res.write(`data: ${JSON.stringify({ done: true, assistantReply: assistantMessage.content })}\n\n`);
            return res.end();
        }
        res.json({assistantReply: assistantMessage.content});
    } catch(err) {
        console.log(err);
        const status = err.message === "OPENROUTER_API_KEY is not configured" ? 503 : 502;
        if (req.body?.stream === true && res.headersSent) {
            if (!res.destroyed && !res.writableEnded) {
                res.write(`data: ${JSON.stringify({ error: err.message || "something went wrong", status })}\n\n`);
            }
            return res.end();
        }
        res.status(status).json({ error: err.message || "something went wrong" });
    }
});

export default router;