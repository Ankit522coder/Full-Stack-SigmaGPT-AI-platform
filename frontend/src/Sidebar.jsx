import "./Sidebar.css";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { MyContext } from "./MyContext.jsx";
import {v1 as uuidv1} from "uuid";
import blackLogo from "./assets/blacklogo.png";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

function Sidebar({ onToggleSidebar }) {
    const {allThreads, setAllThreads, currThreadId, setNewChat, setPrompt, setReply, setCurrThreadId, setPrevChats, authToken, user} = useContext(MyContext);
    const [openMenuThreadId, setOpenMenuThreadId] = useState(null);
    const [editingThreadId, setEditingThreadId] = useState(null);
    const [editingTitle, setEditingTitle] = useState("");
    const [renameError, setRenameError] = useState("");
    const sidebarRef = useRef(null);

    const getAllThreads = useCallback(async () => {
        try {
            const response = await fetch(`${API_URL}/api/thread`, {
                headers: { Authorization: `Bearer ${authToken}` }
            });
            if (!response.ok) throw new Error("Failed to fetch threads");
            const res = await response.json();
            const filteredData = res.map(thread => ({
                threadId: thread.threadId,
                title: thread.title,
                updatedAt: thread.updatedAt
            }));
            setAllThreads(filteredData);
        } catch(err) {
            console.log(err);
        }
    }, [authToken, setAllThreads]);

    const getHistoryGroups = (threads) => {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startOfYesterday = new Date(startOfToday);
        startOfYesterday.setDate(startOfYesterday.getDate() - 1);
        const startOfSevenDaysAgo = new Date(startOfToday);
        startOfSevenDaysAgo.setDate(startOfSevenDaysAgo.getDate() - 7);
        const startOfThirtyDaysAgo = new Date(startOfToday);
        startOfThirtyDaysAgo.setDate(startOfThirtyDaysAgo.getDate() - 30);

        const groups = {
            "Today": [],
            "Yesterday": [],
            "Previous 7 Days": [],
            "Previous 30 Days": [],
            "Older": []
        };

        threads?.forEach(thread => {
            const updatedAt = thread.updatedAt ? new Date(thread.updatedAt) : null;

            if (!updatedAt || Number.isNaN(updatedAt.getTime()) || updatedAt >= startOfToday) {
                groups["Today"].push(thread);
            } else if (updatedAt >= startOfYesterday) {
                groups["Yesterday"].push(thread);
            } else if (updatedAt >= startOfSevenDaysAgo) {
                groups["Previous 7 Days"].push(thread);
            } else if (updatedAt >= startOfThirtyDaysAgo) {
                groups["Previous 30 Days"].push(thread);
            } else {
                groups["Older"].push(thread);
            }
        });

        return Object.entries(groups).filter(([, items]) => items.length > 0);
    };

    const historyGroups = getHistoryGroups(allThreads);

    useEffect(() => {
        getAllThreads();
    }, [currThreadId, getAllThreads])

    useEffect(() => {
        if (!openMenuThreadId) return;

        const closeMenu = (event) => {
            if (!sidebarRef.current?.contains(event.target)) {
                setOpenMenuThreadId(null);
            }
        };
        const handleEscape = (event) => {
            if (event.key === "Escape") setOpenMenuThreadId(null);
        };

        document.addEventListener("mousedown", closeMenu);
        document.addEventListener("keydown", handleEscape);
        return () => {
            document.removeEventListener("mousedown", closeMenu);
            document.removeEventListener("keydown", handleEscape);
        };
    }, [openMenuThreadId]);

    const createNewChat = () => {
        setNewChat(true);
        setPrompt("");
        setReply(null);
        setCurrThreadId(uuidv1());
        setPrevChats([]);
        setOpenMenuThreadId(null);
    }

    const changeThread = async (newThreadId) => {
        setOpenMenuThreadId(null);
        setCurrThreadId(newThreadId);

        try {
            const response = await fetch(`${API_URL}/api/thread/${encodeURIComponent(newThreadId)}`, {
                headers: { Authorization: `Bearer ${authToken}` }
            });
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
                method: "DELETE",
                headers: { Authorization: `Bearer ${authToken}` }
            });
            if (!response.ok) throw new Error("Failed to delete thread");

            // update the allThreads state after deletion
            setAllThreads(prevThreads => prevThreads.filter(thread => thread.threadId !== threadId));
            setOpenMenuThreadId(null);

            if(threadId === currThreadId) {
                createNewChat(); 
            }
        } catch(err) {
            console.log(err);
        }
    }

    const startRename = (thread) => {
        setEditingThreadId(thread.threadId);
        setEditingTitle(thread.title);
        setRenameError("");
        setOpenMenuThreadId(null);
    }

    const cancelRename = () => {
        setEditingThreadId(null);
        setEditingTitle("");
        setRenameError("");
    }

    const renameThread = async (event, threadId) => {
        event.preventDefault();
        const title = editingTitle.trim();

        if (!title || title.length > 120) {
            setRenameError("Name must be between 1 and 120 characters.");
            return;
        }

        try {
            const response = await fetch(`${API_URL}/api/thread/${encodeURIComponent(threadId)}`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${authToken}`
                },
                body: JSON.stringify({ title })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Failed to rename chat");

            setAllThreads(prevThreads => prevThreads.map(thread =>
                thread.threadId === threadId ? { ...thread, title: result.title } : thread
            ));
            cancelRename();
        } catch(err) {
            setRenameError(err.message || "Failed to rename chat");
        }
    }


    return (
        <section className="sidebar" ref={sidebarRef}>
            <div className="sidebarHeader">
                <button
                    type="button"
                    className="sidebarToggleButton"
                    onClick={onToggleSidebar}
                    aria-label="Close sidebar"
                    title="Close sidebar"
                >
                    <i className="fa-solid fa-angles-left"></i>
                </button>
                <button type="button" className="newChatButton" onClick={createNewChat} aria-label="New chat" title="New chat">
                    <img src={blackLogo} alt="" className="logo"></img>
                    <span><i className="fa-solid fa-pen-to-square"></i></span>
                </button>
            </div>

            
            <div className="history">
                <h2 className="historyHeading">Recents</h2>
                {historyGroups.map(([groupName, threads]) => (
                    <section className="historyGroup" key={groupName}>
                        <h3 className="historyGroupTitle">{groupName}</h3>
                        <ul className="historyList">
                            {threads.map(thread => (
                                <li
                                    key={thread.threadId}
                                    className={`historyItem${thread.threadId === currThreadId ? " highlighted" : ""}`}
                                >
                                    {editingThreadId === thread.threadId ? (
                                        <form className="threadRenameForm" onSubmit={(event) => renameThread(event, thread.threadId)}>
                                            <input
                                                className="threadRenameInput"
                                                value={editingTitle}
                                                onChange={(event) => setEditingTitle(event.target.value)}
                                                onKeyDown={(event) => {
                                                    if (event.key === "Escape") cancelRename();
                                                }}
                                                maxLength={120}
                                                aria-label="Chat name"
                                                autoFocus
                                            />
                                            <button type="submit" className="renameActionButton" aria-label="Save chat name">
                                                <i className="fa-solid fa-check"></i>
                                            </button>
                                            <button type="button" className="renameActionButton" onClick={cancelRename} aria-label="Cancel renaming">
                                                <i className="fa-solid fa-xmark"></i>
                                            </button>
                                            {renameError && <p className="renameError">{renameError}</p>}
                                        </form>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                className="threadTitleButton"
                                                title={thread.title}
                                                onClick={() => changeThread(thread.threadId)}
                                            >
                                                {thread.title}
                                            </button>
                                            <button
                                                type="button"
                                                className="threadMenuButton"
                                                aria-label={`Actions for ${thread.title}`}
                                                aria-haspopup="menu"
                                                aria-expanded={openMenuThreadId === thread.threadId}
                                                onClick={() => setOpenMenuThreadId(
                                                    openMenuThreadId === thread.threadId ? null : thread.threadId
                                                )}
                                            >
                                                <i className="fa-solid fa-ellipsis"></i>
                                            </button>
                                            {openMenuThreadId === thread.threadId && (
                                                <div className="threadActionsMenu" role="menu">
                                                    <button type="button" role="menuitem" onClick={() => startRename(thread)}>
                                                        <i className="fa-solid fa-pen"></i> Rename
                                                    </button>
                                                    <button type="button" role="menuitem" onClick={() => deleteThread(thread.threadId)}>
                                                        <i className="fa-solid fa-trash"></i> Delete
                                                    </button>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>

            
            <div className="sign" aria-label="Signed-in account">
                <div className="accountAvatar" aria-hidden="true">
                    {(user?.email?.split("@")[0]?.charAt(0) || "U").toUpperCase()}
                </div>
                <div className="accountDetails">
                    <span className="accountUsername" title={user?.email}>
                        @{user?.email?.split("@")[0] || "user"}
                    </span>
                </div>
            </div>
        </section>
    )
}

export default Sidebar;