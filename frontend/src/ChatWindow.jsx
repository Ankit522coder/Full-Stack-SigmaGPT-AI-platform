import "./ChatWindow.css";
import Chat from "./Chat.jsx";
import { MyContext } from "./MyContext.jsx";
import { useContext, useEffect, useState } from "react";
import { ScaleLoader } from "react-spinners";
import { v1 as uuidv1 } from "uuid";

function ChatWindow({ isSidebarOpen, onToggleSidebar }) {
    const {
        prompt, setPrompt, setReply, currThreadId, setCurrThreadId, setPrevChats, setNewChat,
        authToken, user, logout, theme, toggleTheme
    } = useContext(MyContext);
    const [loading, setLoading] = useState(false);
    const [openDropdown, setOpenDropdown] = useState(null);
    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

    useEffect(() => {
        if (!openDropdown) return;

        const closeOnOutsideClick = (event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            if (
                !target.closest(".navbar") &&
                !target.closest(".dropDown") &&
                !target.closest(".brandDropdown")
            ) {
                setOpenDropdown(null);
            }
        };
        const closeOnEscape = (event) => {
            if (event.key === "Escape") setOpenDropdown(null);
        };

        document.addEventListener("mousedown", closeOnOutsideClick);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("mousedown", closeOnOutsideClick);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [openDropdown]);

    const getReply = async () => {
        const message = prompt.trim();
        if (!message || loading) return;

        setLoading(true);
        setNewChat(false);

        const options = {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${authToken}`
            },
            body: JSON.stringify({
                message,
                threadId: currThreadId
            })
        };

        try {
            const response = await fetch(`${API_URL}/api/chat`, options);
            const res = await response.json();
            if (!response.ok) throw new Error(res.error || "Failed to get reply");

            setPrevChats(prevChats => [
                ...prevChats,
                { role: "user", content: message },
                { role: "assistant", content: res.assistantReply }
            ]);
            setReply(res.assistantReply);
        } catch (err) {
            console.log(err);
            setReply(null);
        } finally {
            setLoading(false);
            setPrompt("");
        }
    };

    const toggleDropdown = (dropdown) => {
        setOpenDropdown(current => current === dropdown ? null : dropdown);
    }

    const startNewChat = () => {
        setNewChat(true);
        setPrompt("");
        setReply(null);
        setCurrThreadId(uuidv1());
        setPrevChats([]);
        setOpenDropdown(null);
    }


    return (
        <div className="chatWindow">
            <div className="navbar">
                <div className="navbarStart">
                    {!isSidebarOpen && (
                        <button
                            type="button"
                            className="openSidebarButton"
                            onClick={onToggleSidebar}
                            aria-label="Open sidebar"
                            title="Open sidebar"
                        >
                            <i className="fa-solid fa-angles-right"></i>
                        </button>
                    )}
                    <div className="navbarBrandMenu">
                        <button
                            type="button"
                            className="navbarBrand"
                            onClick={() => toggleDropdown("brand")}
                            aria-haspopup="menu"
                            aria-expanded={openDropdown === "brand"}
                        >
                            SigmaGPT
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                viewBox="0 0 20 20"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                aria-hidden="true"
                                className={openDropdown === "brand" ? "dropdownChevron isOpen" : "dropdownChevron"}
                            >
                                <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        </button>
                        {openDropdown === "brand" && (
                            <div className="brandDropdown" role="menu" aria-label="SigmaGPT options">
                                <button type="button" role="menuitem" className="dropDownItem" onClick={startNewChat}>
                                    <i className="fa-solid fa-plus"></i>
                                    New chat
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="dropDownItem"
                                    onClick={() => {
                                        toggleTheme();
                                        setOpenDropdown(null);
                                    }}
                                >
                                    <i className={`fa-solid ${theme === "dark" ? "fa-sun" : "fa-moon"}`}></i>
                                    Switch to {theme === "dark" ? "light" : "dark"} theme
                                </button>
                            </div>
                        )}
                    </div>
                </div>
                <div className="navbarActions">
                    <button
                        type="button"
                        className="themeToggleButton"
                        onClick={() => {
                            toggleTheme();
                            setOpenDropdown(null);
                        }}
                        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
                        title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
                    >
                        <i className={`fa-solid ${theme === "dark" ? "fa-sun" : "fa-moon"}`}></i>
                    </button>
                    <button
                        type="button"
                        className="userIconDiv"
                        onClick={() => toggleDropdown("account")}
                        aria-label="Account menu"
                        aria-haspopup="menu"
                        aria-expanded={openDropdown === "account"}
                    >
                        <span className="userIcon"><i className="fa-solid fa-user"></i></span>
                    </button>
                </div>
            </div>
            {openDropdown === "account" && (
                <div className="dropDown" role="menu" aria-label="Account options">
                    <div className="dropDownItem accountEmail">{user.email}</div>
                    <button type="button" role="menuitem" className="dropDownItem" onClick={() => setOpenDropdown(null)}><i className="fa-solid fa-gear"></i>Settings</button>
                    <button type="button" role="menuitem" className="dropDownItem" onClick={() => setOpenDropdown(null)}><i className="fa-solid fa-cloud-arrow-up"></i>Upgrade plan</button>
                    <button type="button" role="menuitem" className="dropDownItem" onClick={logout}><i className="fa-solid fa-arrow-right-from-bracket"></i>Logout</button>
                </div>
            )}
            <Chat></Chat>

            <ScaleLoader color={theme === "dark" ? "#fff" : "#26262b"} loading={loading} >

            </ScaleLoader>

            <div className="chatInput">
                <div className="inputBox">
                    <input placeholder="Ask anything"
                       value={prompt}
                       onChange={(e) => setPrompt(e.target.value)}
                       onKeyDown={(e) => {
                           if (e.key === "Enter") getReply();
                       }}
                    >
                    </input>
                    <button id="submit" type="button" onClick={getReply} disabled={loading || !prompt.trim()} aria-label="Send message">
                        <i className="fa-solid fa-paper-plane"></i>
                    </button>
                </div>
                <p className="info">
                    SigmaGPT can make mistakes. Check important info. see Cookie Preferences.
                </p>

            </div>
            
        </div>
    )
}

export default ChatWindow;