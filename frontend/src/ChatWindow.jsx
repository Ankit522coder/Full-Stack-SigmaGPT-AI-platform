import "./ChatWindow.css";
import Chat from "./Chat.jsx";
import { MyContext } from "./MyContext.jsx";
import { useContext, useState } from "react";
import { ScaleLoader } from "react-spinners";

function ChatWindow() {
    const {prompt, setPrompt, setReply, currThreadId, setPrevChats, setNewChat} = useContext(MyContext);
    const [loading, setLoading] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

    const getReply = async () => {
        const message = prompt.trim();
        if (!message || loading) return;

        setLoading(true);
        setNewChat(false);

        const options = {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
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

    const handleProfileClick  = () => {
        setIsOpen(!isOpen);
    }





    return (
        <div className="chatWindow">
            <div className="navbar">
                <div className="navbarBrand">
                    SigmaGPT
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-6">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                    </svg>
                </div>
                <div className="userIconDiv" onClick={handleProfileClick}>
                    <span className="userIcon"><i className="fa-solid fa-user"></i></span>
                </div>
            </div>
            {
                isOpen && 
                <div className="dropDown">
                    <div className="dropDownItem" onClick={() => setIsOpen(false)}><i className="fa-solid fa-gear"></i>Settings</div>
                    <div className="dropDownItem" onClick={() => setIsOpen(false)}><i className="fa-solid fa-cloud-arrow-up"></i>Upgrade plan</div>
                    <div className="dropDownItem" onClick={() => setIsOpen(false)}><i className="fa-solid fa-arrow-right-from-bracket"></i>Logout</div>
                </div>
            }
            <Chat></Chat>

            <ScaleLoader color="#fff" loading={loading} >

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