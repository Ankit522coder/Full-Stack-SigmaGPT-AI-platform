import bcrypt from "bcryptjs";
import express from "express";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { authenticate } from "../middleware/authenticate.js";

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publicUser = (user) => ({ id: user.id, email: user.email });

const createToken = (user) => jwt.sign(
    { email: user.email },
    process.env.JWT_SECRET,
    { subject: user.id, expiresIn: "7d", algorithm: "HS256" }
);

router.post("/register", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!emailPattern.test(email) || email.length > 254) {
        return res.status(400).json({ error: "Enter a valid email address" });
    }
    if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
        return res.status(400).json({ error: "Password must be at least 8 characters and no more than 72 bytes" });
    }

    try {
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await User.create({ email, passwordHash });
        return res.status(201).json({ token: createToken(user), user: publicUser(user) });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ error: "An account with this email already exists" });
        }
        console.error("Error registering user:", error);
        return res.status(500).json({ error: "Failed to create account" });
    }
});

router.post("/login", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
        return res.status(400).json({ error: "Email and password are required" });
    }
    if (Buffer.byteLength(password, "utf8") > 72) {
        return res.status(400).json({ error: "Password must not exceed 72 bytes" });
    }

    try {
        const user = await User.findOne({ email }).select("+passwordHash");
        if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
            return res.status(401).json({ error: "Invalid email or password" });
        }
        return res.json({ token: createToken(user), user: publicUser(user) });
    } catch (error) {
        console.error("Error logging in:", error);
        return res.status(500).json({ error: "Failed to log in" });
    }
});

router.get("/me", authenticate, async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select("email");
        if (!user) {
            return res.status(401).json({ error: "Invalid or expired token" });
        }
        return res.json({ user: publicUser(user) });
    } catch (error) {
        console.error("Error fetching current user:", error);
        return res.status(500).json({ error: "Failed to fetch account" });
    }
});

export default router;
