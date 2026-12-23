import "./Sidebar.css";
import { useCallback, useContext, useEffect } from "react";
import { MyContext } from "./MyContext.jsx";
import {v1 as uuidv1} from "uuid";
import blackLogo from "./assets/blacklogo.png";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

function Sidebar() {
    const {allThreads, setAllThreads, currThreadId, setNewChat, setPrompt, setReply, setCurrThreadId, setPrevChats} = useContext(MyContext);

    const getAllThreads = useCallback(async () => {
        try {
            const response = await fetch(`${API_URL}/api/thread`);
            if (!response.ok) throw new Error("Failed to fetch threads");
            const res = await response.json();
            const filteredData = res.map(thread => ({threadId: thread.threadId, title: thread.title}));
            setAllThreads(filteredData);
        } catch(err) {
            console.log(err);
        }
    }, [setAllThreads]);

    useEffect(() => {
        getAllThreads();
    }, [currThreadId, getAllThreads])

    const createNewChat = () => {
        setNewChat(true);
        setPrompt("");
        setReply(null);
        setCurrThreadId(uuidv1());
        setPrevChats([]);
    }

    const changeThread = async (newThreadId) => {
        setCurrThreadId(newThreadId);

        try {
            const response = await fetch(`${API_URL}/api/thread/${encodeURIComponent(newThreadId)}`);
            if (!response.ok) throw new Error("Failed to fetch chat");
            const res = await response.json();
            setPrevChats(res);
            setNewChat(false);
            setReply(null);
        }catch(err) {
            console.log(err);
        }
    }

    const deleteThread = async (threadId) => {
        try {
            const response = await fetch(`${API_URL}/api/thread/${encodeURIComponent(threadId)}`, {
                method: 'DELETE'
            });
            if (!response.ok) throw new Error("Failed to delete thread");

            // update the allThreads state after deletion
            setAllThreads(prevThreads => prevThreads.filter(thread => thread.threadId !== threadId));

            if(threadId === currThreadId) {
                createNewChat(); 
            }
        } catch(err) {
            console.log(err);
        }
    }


    return (
        <section className="sidebar">
            
            <button onClick={createNewChat}>
                <img src={blackLogo} alt="gpt logo" className="logo"></img>
                <span><i className="fa-solid fa-pen-to-square"></i></span>
            </button>


            
            <ul className="history">
                {
                    allThreads?.map((thread, idx) => (
                        <li key={idx}
                         onClick={() => changeThread(thread.threadId)}
                         className={thread.threadId === currThreadId ? "highlighted" : ""}
                        >{thread.title}
                        <i className="fa-solid fa-trash"
                          onClick={(e) => {
                            e.stopPropagation();
                            // Add delete functionality here
                            deleteThread(thread.threadId);
                          }}
                        ></i>
                        </li>
                    ))
                }
            </ul>

            
            <div className="sign">
                <p>By Ankit Nain &hearts; </p>
            </div>
        </section>
    )
}

export default Sidebar;