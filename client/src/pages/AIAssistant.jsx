import { useState } from "react";
import MarkdownMessage from "../components/MarkdownMessage.jsx";
import api from "../services/api.js";
import "./AIAssistant.css";

export default function AIAssistant() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ask = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setAnswer("");
    try {
      const { data } = await api.post("/ai/chat", { message: question }, { timeout: 45000 });
      setAnswer(data.data.answer);
    } catch (err) {
      setError(err.response?.data?.message || "The assistant service is unavailable. Try again when the server is reachable.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="dashboard-page">
      <header className="page-heading">
        <div>
          <span className="eyebrow">TIMETABLE-AWARE ASSISTANT</span>
          <h1>AI Assistant</h1>
          <p>Ask about current and upcoming lectures, class or teacher schedules, rooms, breaks, free periods, and workloads in the selected academic year.</p>
        </div>
      </header>
      {error && <div className="timetable-message" role="alert">{error}</div>}
      <div className="diagnostic-panel ai-question-panel">
        <strong>Ask about the selected academic year</strong>
        <form onSubmit={ask}>
          <textarea required maxLength={2000} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Which lecture is CSE-A attending now? What is the next class for Dr. Kumar?" />
          <button disabled={busy}>{busy ? "Thinking…" : "Ask assistant"}</button>
        </form>
        {answer && <div className="ai-answer" role="status"><strong>Gemini's response</strong><MarkdownMessage content={answer}/></div>}
      </div>
    </section>
  );
}
