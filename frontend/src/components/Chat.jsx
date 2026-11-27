import { useState, useRef, useEffect } from "react";
import { streamChat } from "../lib/api";

export default function Chat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // 1. The Queue Refs
  const textQueue = useRef([]);
  const isTyping = useRef(false);
  const currentMessageIndex = useRef(null);

  // 2. The Render Loop
  useEffect(() => {
    let interval;
    if (isTyping.current) {
      interval = setInterval(() => {
        if (textQueue.current.length === 0) {
          isTyping.current = false;
          clearInterval(interval);
          return;
        }

        // Grab the next 2-3 characters from the queue (smoother than 1 by 1)
        const nextChars = textQueue.current.splice(0, 1).join("");

        setMessages((prev) => {
          const newMessages = [...prev];
          const idx = currentMessageIndex.current;
          if (idx !== null && newMessages[idx]) {
            newMessages[idx] = {
              ...newMessages[idx],
              content: newMessages[idx].content + nextChars,
            };
          }
          return newMessages;
        });
      }, 35); // Render every 35ms
    }

    return () => clearInterval(interval);
  }, [isTyping.current]); // Only re-run when typing starts/stops

  // Generate a unique thread ID once per browser session
  const threadId = useRef(crypto.randomUUID());

  async function sendMessage(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    setMessages((prev) => {
      const newMessages = [
        ...prev,
        { role: "user", content: text },
        { role: "assistant", content: "" },
      ];

      currentMessageIndex.current = newMessages.length - 1;
      return newMessages;
    });

    setInput("");
    setLoading(true);
    setError(null);

    // Clear old queue
    textQueue.current = [];
    isTyping.current = false;

    try {
      await streamChat(
        text,
        threadId.current,

        // onToken: append each new token to the assistant message
        (token) => {
          // Split into characters to make it smooth
          textQueue.current.push(...token.split(""));
          if (!isTyping.current) {
            isTyping.current = true;
          }
        },
        () => {
          
          // Wait for the queue to finish rendering before stopping the "typing" indicator
          const checkQueue = setInterval(() => {
            if (textQueue.current.length === 0 ) {
              setLoading(false); // Turn off loading ONLY when text finishes typing
              clearInterval(checkQueue);
            }
          }, 100);
        },
        // onError
        (err) => {
          setError(err.message);
          setLoading(false);
        },
      );
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return (
    <div style={styles.container}>
      <h2 style={styles.title}>Chat</h2>

      {/* Messages list */}
      <div style={styles.list}>
        {messages.length === 0 && (
          <p style={styles.empty}>No messages yet — say something!</p>
        )}

        {messages.map((m, i) => {
          // Check if this is the very last message in the list
          const isLastMessage = i === messages.length - 1;
          return (
            <div
              key={i}
              style={{
                ...styles.bubble,
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                background: m.role === "user" ? "#2563eb" : "#e5e7eb",
                color: m.role === "user" ? "#fff" : "#111",
              }}
            >
              <strong style={{ fontSize: 12, opacity: 0.7 }}>{m.role}</strong>
              <div>
                {m.content}
                {/* Show the cursor ONLY if this is the last message AND we are loading */}
                {isLastMessage && loading && <span className="typing-cursor" />}
              </div>
            </div>
          );
        })}

        {error && <p style={styles.error}>Error: {error}</p>}
      </div>

      {/* Input form */}
      <form onSubmit={sendMessage} style={styles.form}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message…"
          style={styles.input}
          disabled={loading}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          style={styles.button}
        >
          Send
        </button>
      </form>
    </div>
  );
}

const styles = {
  container: {
    maxWidth: 520,
    margin: "40px auto",
    fontFamily: "system-ui, sans-serif",
  },
  title: { marginBottom: 12 },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    minHeight: 260,
    maxHeight: 420,
    overflowY: "auto",
    padding: 12,
    border: "1px solid #ddd",
    borderRadius: 8,
    background: "#fafafa",
  },
  bubble: { maxWidth: "80%", padding: "8px 12px", borderRadius: 10 },
  empty: { color: "#888", textAlign: "center", margin: "auto" },
  loading: { color: "#666", fontStyle: "italic" },
  error: { color: "#b91c1c" },
  form: { display: "flex", gap: 8, marginTop: 12 },
  input: {
    flex: 1,
    padding: "10px 12px",
    borderRadius: 8,
    border: "1px solid #ccc",
  },
  button: {
    padding: "10px 16px",
    borderRadius: 8,
    border: "none",
    background: "#2563eb",
    color: "#fff",
    cursor: "pointer",
  },
};
