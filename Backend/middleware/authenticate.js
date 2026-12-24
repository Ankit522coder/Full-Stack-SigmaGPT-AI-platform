import jwt from "jsonwebtoken";

export const authenticate = (req, res, next) => {
    const authorization = req.get("authorization") || "";
    const [scheme, token, ...extra] = authorization.split(" ");

    if (scheme !== "Bearer" || !token || extra.length > 0) {
        return res.status(401).json({ error: "Authentication required" });
    }

    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
        if (typeof payload === "string" || !payload.sub) {
            return res.status(401).json({ error: "Invalid or expired token" });
        }

        req.user = { id: payload.sub, email: payload.email };
        return next();
    } catch (error) {
        if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
            return res.status(401).json({ error: "Invalid or expired token" });
        }
        return next(error);
    }
};
