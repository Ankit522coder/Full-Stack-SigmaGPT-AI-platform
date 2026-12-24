import "./ChatWindow.css";
import Chat from "./Chat.jsx";
import { MyContext } from "./MyContext.jsx";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ScaleLoader } from "react-spinners";
import { v1 as uuidv1 } from "uuid";

function ChatWindow({ isSidebarOpen, onToggleSidebar }) {
    const {
        prompt, setPrompt, setReply, currThreadId, setCurrThreadId, prevChats, setPrevChats, setNewChat,
        authToken, user, logout, theme, toggleTheme
    } = useContext(MyContext);
    const [loading, setLoading] = useState(false);
    const [openDropdown, setOpenDropdown] = useState(null);
    const [models, setModels] = useState([]);
    const [selectedModel, setSelectedModel] = useState(
        () => localStorage.getItem("sigma_selected_model") || ""
    );
    const [modelsError, setModelsError] = useState("");
    const [isStartingRecording, setIsStartingRecording] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [isTranscribing, setIsTranscribing] = useState(false);
    const [voiceError, setVoiceError] = useState("");
    const [transcriptPreview, setTranscriptPreview] = useState("");
    const mediaStreamRef = useRef(null);
    const audioContextRef = useRef(null);
    const audioSourceRef = useRef(null);
    const audioProcessorRef = useRef(null);
    const silentGainRef = useRef(null);
    const realtimeSocketRef = useRef(null);
    const stopRequestedRef = useRef(false);
    const flushTimeoutRef = useRef(null);
    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

    useEffect(() => {
        let active = true;

        const loadModels = async () => {
            try {
                const response = await fetch(`${API_URL}/api/models`, {
                    headers: { Authorization: `Bearer ${authToken}` }
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || "Failed to load models");
                if (!Array.isArray(result.models) || typeof result.defaultModel !== "string") {
                    throw new Error("The server returned an invalid model list");
                }

                const savedModel = localStorage.getItem("sigma_selected_model");
                const model = result.models.some(option => option.id === savedModel)
                    ? savedModel
                    : result.defaultModel;
                if (active) {
                    setModels(result.models);
                    setSelectedModel(model);
                    localStorage.setItem("sigma_selected_model", model);
                    setModelsError("");
                }
            } catch (error) {
                if (active) setModelsError(error.message || "Failed to load models");
            }
        };

        loadModels();
        return () => {
            active = false;
        };
    }, [API_URL, authToken]);

    const cleanupAudioCapture = useCallback(() => {
        if (audioProcessorRef.current) {
            audioProcessorRef.current.port.onmessage = null;
            audioProcessorRef.current.onprocessorerror = null;
            audioProcessorRef.current.disconnect();
            audioProcessorRef.current = null;
        }
        audioSourceRef.current?.disconnect();
        audioSourceRef.current = null;
        silentGainRef.current?.disconnect();
        silentGainRef.current = null;
        mediaStreamRef.current?.getTracks().forEach(track => track.stop());
        mediaStreamRef.current = null;
        if (audioContextRef.current && audioContextRef.current.state !== "closed") {
            void audioContextRef.current.close();
        }
        audioContextRef.current = null;
    }, []);

    useEffect(() => () => {
        stopRequestedRef.current = true;
        const socket = realtimeSocketRef.current;
        if (socket) {
            socket.onmessage = null;
            socket.onerror = null;
            socket.onclose = null;
            socket.close();
        }
        cleanupAudioCapture();
    }, [cleanupAudioCapture]);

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
        if (!message || loading || isStartingRecording || isRecording || isTranscribing) return;

        const requestModel = models.find(model => model.id === selectedModel)?.id;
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
                threadId: currThreadId,
                stream: true,
                ...(requestModel ? { model: requestModel } : {})
            })
        };

        try {
            const response = await fetch(`${API_URL}/api/chat`, options);
            if (!response.ok) {
                const result = await response.json();
                throw new Error(result.error || "Failed to get reply");
            }
            if (!response.body) throw new Error("The server returned no response stream");

            setPrevChats([...prevChats, { role: "user", content: message }, { role: "assistant", content: "" }]);
            setReply("");
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            let assistantReply = "";

            const processEvent = (event) => {
                const dataLine = event.split(/\r?\n/).find(line => line.startsWith("data:"));
                if (!dataLine) return;
                const data = JSON.parse(dataLine.slice(5).trim());
                if (data.error) throw new Error(data.error);
                if (typeof data.content === "string") {
                    assistantReply += data.content;
                    setReply(assistantReply);
                }
            };

            while (true) {
                const { value, done } = await reader.read();
                buffer += decoder.decode(value, { stream: !done });
                const events = buffer.split(/\r?\n\r?\n/);
                buffer = events.pop() || "";
                events.forEach(processEvent);
                if (done) break;
            }
            if (buffer) processEvent(buffer);
            if (!assistantReply) throw new Error("The server returned an empty response");

            setPrevChats(current => [
                ...current.slice(0, -1),
                { role: "assistant", content: assistantReply }
            ]);
            setReply(assistantReply);
        } catch (err) {
            console.log(err);
            setPrevChats(prevChats);
            setReply(null);
        } finally {
            setLoading(false);
            setPrompt("");
        }
    };

    const toggleDropdown = (dropdown) => {
        setOpenDropdown(current => current === dropdown ? null : dropdown);
    }

    const chooseModel = (modelId) => {
        setSelectedModel(modelId);
        localStorage.setItem("sigma_selected_model", modelId);
        setOpenDropdown(null);
    };

    const startNewChat = () => {
        setNewChat(true);
        setPrompt("");
        setReply(null);
        setCurrThreadId(uuidv1());
        setPrevChats([]);
        setOpenDropdown(null);
    }

    const finishRecording = () => {
        if (stopRequestedRef.current) return;
        stopRequestedRef.current = true;
        window.clearTimeout(flushTimeoutRef.current);
        flushTimeoutRef.current = null;
        cleanupAudioCapture();

        const socket = realtimeSocketRef.current;
        if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "stop" }));
        } else {
            setIsTranscribing(false);
            setVoiceError("Realtime transcription connection was lost.");
        }
    };

    const startRecording = async () => {
        setVoiceError("");
        setTranscriptPreview("");
        setIsStartingRecording(true);
        stopRequestedRef.current = false;

        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!navigator.mediaDevices?.getUserMedia || !AudioContextClass || !window.WebSocket) {
                throw new Error("Realtime voice recording is not supported by this browser.");
            }

            const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
            mediaStreamRef.current = stream;
            const audioContext = new AudioContextClass({ sampleRate: 16000 });
            audioContextRef.current = audioContext;
            await audioContext.resume();
            if (!audioContext.audioWorklet) {
                throw new Error("AudioWorklet is not supported by this browser.");
            }
            await audioContext.audioWorklet.addModule(
                new URL(`${import.meta.env.BASE_URL}pcm16-worklet.js`, window.location.href)
            );

            const response = await fetch(`${API_URL}/api/audio/realtime-session`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${authToken}`
                },
                body: JSON.stringify({ sampleRateHertz: audioContext.sampleRate })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Could not start realtime transcription");

            const socketUrl = new URL(`${API_URL}/api/audio/realtime`);
            socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
            socketUrl.searchParams.set("ticket", result.ticket);

            const socket = new WebSocket(socketUrl);
            realtimeSocketRef.current = socket;
            socket.binaryType = "arraybuffer";

            await new Promise((resolve, reject) => {
                let ready = false;
                const startupTimeout = window.setTimeout(() => {
                    reject(new Error("Timed out connecting to realtime transcription."));
                    socket.close();
                }, 15_000);

                socket.onmessage = event => {
                    let message;
                    try {
                        message = JSON.parse(event.data);
                    } catch {
                        const errorMessage = "Received an invalid realtime transcription response.";
                        setVoiceError(errorMessage);
                        stopRequestedRef.current = true;
                        setIsRecording(false);
                        setIsTranscribing(false);
                        cleanupAudioCapture();
                        if (socket.readyState < WebSocket.CLOSING) socket.close();
                        if (!ready) {
                            window.clearTimeout(startupTimeout);
                            reject(new Error(errorMessage));
                        }
                        return;
                    }

                    if (message.type === "ready" && !ready) {
                        try {
                            const source = audioContext.createMediaStreamSource(stream);
                            const processor = new AudioWorkletNode(audioContext, "pcm16-processor", {
                                numberOfInputs: 1,
                                numberOfOutputs: 1,
                                channelCount: 1,
                                channelCountMode: "explicit",
                                outputChannelCount: [1]
                            });
                            const silentGain = audioContext.createGain();
                            silentGain.gain.value = 0;
                            processor.port.onmessage = audioEvent => {
                                if (audioEvent.data?.type === "pcm") {
                                    if (
                                        socket.readyState === WebSocket.OPEN &&
                                        !stopRequestedRef.current
                                    ) {
                                        socket.send(audioEvent.data.buffer);
                                    }
                                } else if (audioEvent.data?.type === "flushed") {
                                    finishRecording();
                                }
                            };
                            processor.onprocessorerror = () => {
                                setVoiceError("Audio processing failed. Try recording again.");
                                stopRequestedRef.current = true;
                                setIsRecording(false);
                                setIsTranscribing(false);
                                cleanupAudioCapture();
                                if (socket.readyState < WebSocket.CLOSING) socket.close();
                            };
                            source.connect(processor);
                            processor.connect(silentGain);
                            silentGain.connect(audioContext.destination);
                            audioSourceRef.current = source;
                            audioProcessorRef.current = processor;
                            silentGainRef.current = silentGain;
                            ready = true;
                            window.clearTimeout(startupTimeout);
                            setIsRecording(true);
                            resolve();
                        } catch (error) {
                            window.clearTimeout(startupTimeout);
                            reject(error);
                            socket.close();
                        }
                        return;
                    }

                    if (message.type === "transcription" && typeof message.transcript === "string") {
                        const transcript = message.transcript.trim();
                        if (!transcript) return;
                        if (message.isFinal) {
                            setPrompt(currentPrompt => currentPrompt
                                ? `${currentPrompt} ${transcript}`
                                : transcript);
                            setTranscriptPreview("");
                        } else {
                            setTranscriptPreview(transcript);
                        }
                        return;
                    }

                    if (message.type === "error") {
                        const errorMessage = message.message || "Realtime transcription failed.";
                        setVoiceError(errorMessage);
                        stopRequestedRef.current = true;
                        setIsRecording(false);
                        setIsTranscribing(false);
                        cleanupAudioCapture();
                        if (socket.readyState === WebSocket.OPEN) socket.close();
                        if (!ready) {
                            window.clearTimeout(startupTimeout);
                            reject(new Error(errorMessage));
                        }
                    }
                };

                socket.onerror = () => {
                    const message = "Could not connect to realtime transcription.";
                    setVoiceError(message);
                    stopRequestedRef.current = true;
                    setIsRecording(false);
                    setIsTranscribing(false);
                    cleanupAudioCapture();
                    if (socket.readyState < WebSocket.CLOSING) socket.close();
                    if (!ready) {
                        window.clearTimeout(startupTimeout);
                        reject(new Error(message));
                    }
                };
                socket.onclose = () => {
                    window.clearTimeout(startupTimeout);
                    cleanupAudioCapture();
                    setIsRecording(false);
                    setIsTranscribing(false);
                    realtimeSocketRef.current = null;
                    if (!stopRequestedRef.current) {
                        setVoiceError("Realtime transcription disconnected unexpectedly.");
                    }
                    if (!ready) reject(new Error("Realtime transcription connection closed."));
                };
            });
        } catch (error) {
            stopRequestedRef.current = true;
            cleanupAudioCapture();
            const socket = realtimeSocketRef.current;
            if (socket && socket.readyState < WebSocket.CLOSING) {
                socket.close();
            }
            setVoiceError(error.name === "NotAllowedError"
                ? "Microphone access was denied. Allow microphone access and try again."
                : error.message || "Could not start recording. Check your microphone and try again.");
        } finally {
            setIsStartingRecording(false);
        }
    };

    const stopRecording = () => {
        setIsRecording(false);
        setIsTranscribing(true);
        const processor = audioProcessorRef.current;
        if (processor) {
            processor.port.postMessage({ type: "flush" });
            flushTimeoutRef.current = window.setTimeout(finishRecording, 1000);
        } else {
            finishRecording();
        }
    };

    const toggleRecording = () => {
        if (isRecording) {
            stopRecording();
            return;
        }
        void startRecording();
    };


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
                            {models.length > 0 && (
                                <span className="selectedModelName">
                                    {models.find(model => model.id === selectedModel)?.name}
                                </span>
                            )}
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
                                <div className="modelOptionsHeading">Model</div>
                                <div className="modelOptions">
                                    {models.map(model => (
                                        <button
                                            key={model.id}
                                            type="button"
                                            role="menuitemradio"
                                            aria-checked={selectedModel === model.id}
                                            className="dropDownItem modelOption"
                                            onClick={() => chooseModel(model.id)}
                                        >
                                            <span>{model.name}</span>
                                            {selectedModel === model.id && <i className="fa-solid fa-check" aria-hidden="true"></i>}
                                        </button>
                                    ))}
                                    {models.length === 0 && (
                                        <div className="modelOptionsMessage" role={modelsError ? "alert" : "status"}>
                                            {modelsError || "Loading models…"}
                                        </div>
                                    )}
                                </div>
                                <div className="brandDropdownDivider"></div>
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
                    <button
                        type="button"
                        className={`voiceButton${isRecording ? " isRecording" : ""}`}
                        onClick={toggleRecording}
                        disabled={loading || isTranscribing || isStartingRecording}
                        aria-label={isRecording ? "Stop recording" : "Start voice recording"}
                        aria-pressed={isRecording}
                        title={isRecording ? "Stop recording" : "Start voice recording"}
                    >
                        <i className={`fa-solid ${isRecording ? "fa-stop" : "fa-microphone"}`}></i>
                    </button>
                    <button
                        id="submit"
                        type="button"
                        onClick={getReply}
                        disabled={loading || isStartingRecording || isRecording || isTranscribing || !prompt.trim()}
                        aria-label="Send message"
                    >
                        <i className="fa-solid fa-paper-plane"></i>
                    </button>
                </div>
                {transcriptPreview && (
                    <p className="transcriptPreview" role="status">
                        Listening: {transcriptPreview}
                    </p>
                )}
                {(isStartingRecording || isRecording || isTranscribing || voiceError) && (
                    <p className={`voiceStatus${voiceError ? " voiceError" : ""}`} role={voiceError ? "alert" : "status"}>
                        {voiceError || (isStartingRecording
                            ? "Connecting to realtime transcription…"
                            : isRecording ? "Listening… select stop when finished." : "Finalizing transcript…")}
                    </p>
                )}
                <p className="info">
                    {modelsError
                        ? `Model list unavailable: ${modelsError}. Chat will use the configured default model.`
                        : "SigmaGPT can make mistakes. Check important info. see Cookie Preferences."}
                </p>

            </div>
            
        </div>
    )
}

export default ChatWindow;