import { useEffect, useState } from "react";
import "./App.css";

const API = "http://localhost:8000";

// Turns the sources into short text, like "rules.pdf p.2"
function showSources(sources) {
  const names = sources.map((s) => `${s.source} p.${s.page}`);
  return [...new Set(names)].join(" · ");
}
function App() {
  // The app's memory
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pieceCount, setPieceCount] = useState(null);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`${API}/`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Could not load the notes count");
        return res.json();
      })
      .then(({ pieces }) => setPieceCount(pieces))
      .catch(() => {});

    return () => controller.abort();
  }, []);

  // Adds one message to the chat
  function addMessage(msg) {
    setMessages((old) => [...old, msg]);
  }
  // Runs when you press Ask
  async function askQuestion() {
    if (loading || uploading || !question.trim()) return;
    const myQuestion = question;
    addMessage({ role: "user", text: myQuestion });
    setQuestion("");
    setLoading(true);
 try {
      const res = await fetch(`${API}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: myQuestion }),
      });
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      addMessage({ role: "bot", text: data.answer, sources: data.sources });
    } catch {
      addMessage({ role: "bot", text: "Oops! Is the backend running?" });
    }
    setLoading(false);
  }

  // BONUS: runs when you pick a PDF file
  async function uploadPdf(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || loading || uploading) return;

    const form = new FormData();
    form.append("file", file);
    setUploading(true);

    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: form });

      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.detail || "Upload failed. Try again.");
      setPieceCount(data.pieces);
      addMessage({ role: "bot", text: data.message });
    } catch (error) {
      addMessage({ role: "bot", text: error instanceof TypeError ? "Upload failed. Is the backend running?" : error.message });
    } finally {
      setUploading(false);
    }
  }

 // What you see on the screen
  return (
    <div className={darkMode ? "app dark" : "app"}>
      <header className="app-header">
        <div>
          <h1>📚 Ask My Notes</h1>
          {pieceCount !== null && (
            <p className="notes-count">📄 {pieceCount} pieces in your notes</p>
          )}
        </div>
        <button
          type="button"
          className="theme-toggle"
          aria-pressed={darkMode}
          onClick={() => setDarkMode(!darkMode)}
        >
          Dark mode
        </button>
      </header>
      <div className="chat" role="log" aria-label="Conversation">
        {messages.length === 0 && (
          <p className="hint">Ask anything about your notes 👇</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <p>{m.text}</p>
            {m.sources && <small>📄 {showSources(m.sources)}</small>}
          </div>
        ))}
        {loading && <div className="msg bot">Thinking… 🤔</div>}
        {uploading && <div className="msg bot" role="status">Uploading and indexing PDF...</div>}
      </div>
      <div className="ask-box">
        <label className="upload">
          📎 PDF
          <input type="file" accept=".pdf" hidden disabled={loading || uploading} onChange={uploadPdf} />
        </label>
        <input
          autoFocus
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && askQuestion()}
          placeholder="Type your question…"
        />
        <button onClick={askQuestion} disabled={loading || uploading}>
          Ask
        </button>
        <button type="button" onClick={() => setMessages([])} disabled={loading || uploading} style={{ paddingInline: 12 }}>
          Clear
        </button>
      </div>
    </div>
  );
}

export default App;
