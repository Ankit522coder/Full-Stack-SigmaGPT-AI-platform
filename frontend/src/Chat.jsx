import "./Chat.css";
import { useContext, useState, useEffect } from "react";
import { MyContext } from "./MyContext.jsx";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import 'highlight.js/styles/github-dark.css'; // Import the GitHub style for syntax highlighting

//react-markdown
//rehype-highlight

function Chat() {
    const {newChat, prevChats, reply} = useContext(MyContext);
    const [typingState, setTypingState] = useState({ reply: null, content: "" });


    useEffect(() => {
        if (!reply) return;

        const words = reply.split(" ");
        let idx = 0;
        const interval = setInterval(() => {
            idx++;
            setTypingState({ reply, content: words.slice(0, idx + 1).join(" ") });
            if (idx >= words.length - 1) clearInterval(interval);
        }, 40);

        return () => clearInterval(interval);
    }, [reply])

    const latestReply = typingState.reply === reply ? typingState.content : null;

    return (
        <>
            {newChat && <h1>Start a New Chat!</h1>}
            <div className="chats">
                {
                    prevChats?.map((chat, idx) => (
                        <div className={chat.role === "user"? "userDiv" : "gptDiv"} key={`${chat.role}-${idx}`}>
                            {
                                chat.role === "user"?
                                <p className="userMessage">{chat.content}</p> :
                                <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                                    {idx === prevChats.length - 1 && latestReply !== null ? latestReply : chat.content}
                                </ReactMarkdown>
                            }
                        </div>
                    ))
                }

                
                
            </div>
        </>
    )
}

export default Chat;