import "./Chat.css";
import { useContext } from "react";
import { MyContext } from "./MyContext.jsx";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import 'highlight.js/styles/github-dark.css'; // Import the GitHub style for syntax highlighting

//react-markdown
//rehype-highlight

function Chat() {
    const {newChat, prevChats, reply} = useContext(MyContext);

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
                                    {idx === prevChats.length - 1 && reply !== null ? reply : chat.content}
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