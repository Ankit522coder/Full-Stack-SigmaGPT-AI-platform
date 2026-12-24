import express from "express";
import "dotenv/config";
import cors from "cors";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.js";
import chatRoutes from "./routes/chat.js";
import realtimeRoutes, { attachRealtimeWebSocket } from "./routes/realtime.js";
import { authenticate } from "./middleware/authenticate.js";

const app = express();
const PORT = process.env.PORT || 8080;

app.use(express.json());
app.use(cors());

app.use("/api/auth", authRoutes);
app.use("/api/audio", authenticate, realtimeRoutes);
app.use("/api", authenticate, chatRoutes);
app.get("/", (req, res) => {
    res.json({ status: "ok", message: "SigmaGPT backend is running" });
});
app.get("/health", (req, res) => {
    res.json({
        status: "ok",
        database: mongoose.connection.readyState === 1 ? "connected" : "disconnected"
    });
});

app.use((req, res) => {
    res.status(404).json({ error: "Route not found" });
});

app.use((error, req, res, next) => {
    if (error instanceof SyntaxError && "body" in error) {
        return res.status(400).json({ error: "Invalid JSON body" });
    }
    console.error(error);
    return res.status(500).json({ error: "Internal server error" });
});

const connectDB = async () => {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is not configured");
        }
        await mongoose.connect(process.env.MONGODB_URI);
        console.log("Connected to Database!");
    } catch (error) {
        console.error("Error connecting to Database:", error.message);
        process.exitCode = 1;
    }
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error("JWT_SECRET must be configured with at least 32 characters");
    process.exitCode = 1;
} else {
    connectDB().then(() => {
        if (mongoose.connection.readyState === 1) {
            const server = app.listen(PORT, () => {
                console.log(`server running on ${PORT}`);
            });
            attachRealtimeWebSocket(server);
        }
    });
}

// app.post("/test", async (req, res) => {
//     const options = {
//         method: "POST",
//         headers: {
//             "Content-Type": "application/json",
//             "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`
//         },
//         body: JSON.stringify({
//             model: "gpt-4o-mini",
//             messages: [{
//                 role: "user",
//                 content: req.body.message
//             }]
//         })
//     };

//     try {
//         const response = await fetch("https://api.openai.com/v1/chat/completions", options);
//         const data = await response.json();
//         console.log(data.choices[0].message.content); //reply
//         res.send(data.choices[0].message.content);
//     } catch(error) {
//         console.log(error);
//     }
// });