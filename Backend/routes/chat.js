import express from "express";
import Thread from "../models/Thread.js";
import getOpenRouterResponse from "../utils/openai.js";

const router = express.Router();

//test
router.post("/test", async (req, res) => {
    try {
        const thread = new Thread({
            threadId: "xyz",
            title: "Testing New Thread"
        });
        const response = await thread.save();
        res.send(response);
    } catch (error) {
        console.log("Error creating thread:", error);
        res.status(500).json({ error: "Failed to save in DB" });
    }
});

//Get all threads
router.get("/thread", async(req, res) => {
    try {
        const threads = await Thread.find({}).sort({ updatedAt: -1 }).lean();
        res.json(threads);
    } catch (err) {
        console.log(err);
        res.status(500).json({ error: "Failed to fetch threads" });
    }
});

router.get("/thread/:threadId", async(req, res)=> {
    const { threadId } = req.params;
    try {
        const thread = await Thread.findOne({ threadId });

        if (!thread) {
            return res.status(404).json({ error: "Thread not found" });
        }

        res.json(thread.messages);
    } catch (err) {
        console.log(err);
        res.status(500).json({error: "Failed to fetch chat"});
    }
});

router.delete("/thread/:threadId", async(req, res) => {
    const { threadId } = req.params;
    try {
        const deletedThread = await Thread.findOneAndDelete({ threadId });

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
    const {threadId} = req.body;
    const message = typeof req.body.message === "string" ? req.body.message.trim() : "";

    if(!threadId || !message) {
        return res.status(400).json({error: "missing required fields"});
    }

    try {
        let thread = await Thread.findOne({threadId});

        if(!thread) {
            thread = new Thread({
                threadId,
                title: message
            });
        }

        const messages = thread.messages.map(({ role, content, reasoning_details }) => ({
            role,
            content,
            ...(reasoning_details === undefined ? {} : { reasoning_details })
        }));
        messages.push({ role: "user", content: message });

        const assistantMessage = await getOpenRouterResponse(messages);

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