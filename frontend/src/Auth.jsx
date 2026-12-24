import { useState } from "react";
import "./Auth.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

function Auth({ onAuthenticated, sessionError, theme, onToggleTheme }) {
    const [isRegistering, setIsRegistering] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);

        try {
            const response = await fetch(`${API_URL}/api/auth/${isRegistering ? "register" : "login"}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Authentication failed");
            onAuthenticated(result);
        } catch (requestError) {
            setError(requestError.message || "Unable to connect to the server");
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="authPage">
            <button
                type="button"
                className="authThemeToggle"
                onClick={onToggleTheme}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
                title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            >
                <i className={`fa-solid ${theme === "dark" ? "fa-sun" : "fa-moon"}`}></i>
            </button>
            <form className="authCard" onSubmit={submit}>
                <div className="authMark"><i className="fa-solid fa-comments"></i></div>
                <h1>{isRegistering ? "Create your account" : "Welcome back"}</h1>
                <p className="authDescription">
                    {isRegistering ? "Sign up to keep your chats private." : "Sign in to continue to SigmaGPT."}
                </p>
                {sessionError && <p className="authError" role="alert">{sessionError}</p>}
                <label htmlFor="auth-email">Email</label>
                <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    maxLength={254}
                />
                <label htmlFor="auth-password">Password</label>
                <input
                    id="auth-password"
                    type="password"
                    autoComplete={isRegistering ? "new-password" : "current-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={isRegistering ? 8 : undefined}
                    maxLength={72}
                />
                {isRegistering && <p className="passwordHint">Use at least 8 characters.</p>}
                {error && <p className="authError" role="alert">{error}</p>}
                <button className="authSubmit" type="submit" disabled={loading}>
                    {loading ? "Please wait..." : isRegistering ? "Create account" : "Sign in"}
                </button>
                <p className="authSwitch">
                    {isRegistering ? "Already have an account?" : "New to SigmaGPT?"}
                    <button
                        type="button"
                        onClick={() => {
                            setIsRegistering(value => !value);
                            setError("");
                        }}
                    >
                        {isRegistering ? "Sign in" : "Create account"}
                    </button>
                </p>
            </form>
        </main>
    );
}

export default Auth;
