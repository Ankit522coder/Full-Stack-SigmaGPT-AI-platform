import express from "express";
import Thread from "../models/Thread.js";
import getOpenRouterResponse, {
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

        const assistantMessage = await getOpenRouterResponse(
            messages,
            requestedModel || getDefaultModel()
        );

        thread.messages.push({ role: "user", content: message });
        thread.messages.push(assistantMessage);
        thread.updatedAt = new Date();

        await thread.save();
        res.json({assistantReply: assistantMessage.content});
    } catch(err) {
        console.log(err);
        const status = err.message === "OPENROUTER_API_KEY is not configured" ? 503 : 502;
        res.status(status).json({ error: err.message || "something went wrong" });
    }
});

export default router;