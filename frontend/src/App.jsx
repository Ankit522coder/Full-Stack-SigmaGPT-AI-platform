import { useEffect, useState } from 'react'

import './App.css'
import Sidebar from './Sidebar.jsx';
import ChatWindow from './ChatWindow.jsx';
import { MyContext } from './MyContext.jsx';
import { v1 as uuid } from 'uuid';
import Auth from './Auth.jsx';

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

function App() {
  const [authToken, setAuthToken] = useState(() => localStorage.getItem("sigma_auth_token"));
  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem("sigma_theme");
    if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  });
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [reply, setReply] = useState(null);
  const [currThreadId, setCurrThreadId] = useState(() => uuid());
  const [prevChats, setPrevChats] = useState( [] );//stores all chats of curr threads
  const [newChat, setNewChat] = useState(true);
  const [allThreads, setAllThreads] = useState( [] );
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("sigma_theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(currentTheme => currentTheme === "dark" ? "light" : "dark");
  };

  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      if (!authToken) {
        setUser(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        const response = await fetch(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 401) {
            localStorage.removeItem("sigma_auth_token");
            if (active) {
              setAuthToken(null);
              setUser(null);
            }
            return;
          }
          throw new Error(result.error || "Unable to validate session");
        }
        if (active) {
          setUser(result.user);
          setAuthError("");
        }
      } catch (error) {
        if (active) {
          setAuthError(error.message || "Unable to validate session");
          setUser(null);
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    restoreSession();
    return () => {
      active = false;
    };
  }, [authToken]);

  const handleAuthenticated = ({ token, user: authenticatedUser }) => {
    localStorage.setItem("sigma_auth_token", token);
    setAuthError("");
    setUser(authenticatedUser);
    setAuthToken(token);
  };

  const logout = () => {
    localStorage.removeItem("sigma_auth_token");
    setAuthToken(null);
    setUser(null);
    setAllThreads([]);
    setPrevChats([]);
    setPrompt("");
    setReply(null);
    setNewChat(true);
  };

  if (authLoading) {
    return <main className="authLoading" aria-live="polite">Loading your account...</main>;
  }

  if (!authToken || !user) {
    return (
      <Auth
        onAuthenticated={handleAuthenticated}
        sessionError={authError}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const providerValues = {
    authToken, user, logout,
    theme, toggleTheme,
    prompt, setPrompt,
    reply, setReply,
    currThreadId, setCurrThreadId,
    newChat, setNewChat,
    prevChats, setPrevChats,
    allThreads, setAllThreads
  };//passing values
  
  return (
    <div className={`app${sidebarOpen ? "" : " sidebarCollapsed"}`}>
      <MyContext.Provider value={providerValues}>
         <Sidebar onToggleSidebar={() => setSidebarOpen(isOpen => !isOpen)}></Sidebar>
         <ChatWindow
           isSidebarOpen={sidebarOpen}
           onToggleSidebar={() => setSidebarOpen(isOpen => !isOpen)}
         ></ChatWindow>
      </MyContext.Provider>
    </div>
  )
}

export default App
