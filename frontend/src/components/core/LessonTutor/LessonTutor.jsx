import { useEffect, useId, useRef, useState } from "react";
import { axiosInstance } from "../../../services/apiConnector.js";
import LessonAnswer from "./LessonAnswer.jsx";
import "./lesson-tutor.css";

export default function LessonTutor({ courseId, sectionId, lessonId, onSeek }) {
  const [ready, setReady] = useState(false);
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(null);
  const titleId = useId();
  const inputId = useId();
  const path = `${import.meta.env.VITE_BACKEND_URL || ""}/api/v1/lesson-tutor/${courseId}/sections/${sectionId}/lessons/${lessonId}`;

  useEffect(() => {
    const check = new AbortController();
    axiosInstance.get(path, { signal: check.signal, timeout: 5000 })
      .then(({ data }) => {
        if (!check.signal.aborted) setReady(data.ready === true);
      })
      .catch(() => {});
    return () => {
      check.abort();
      request.current?.abort();
    };
  }, [path]);

  if (!ready) return null;

  async function ask(event) {
    event.preventDefault();
    const value = question.trim();
    if (!value || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setResponse(null);
    setError("");
    try {
      const { data } = await axiosInstance.post(path, { question: value }, {
        timeout: 16_000, signal: controller.signal,
      });
      if (!controller.signal.aborted) setResponse(data);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.response?.data?.message || "The lesson tutor is unavailable. Try again.");
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <section className="lesson-tutor lesson-tutor--enrolled" aria-labelledby={titleId}>
      <h2 id={titleId}>Ask this lesson</h2>
      <p>The AI tutor uses this lesson’s transcript. Check its answers against the cited clips.</p>
      <form onSubmit={ask}>
        <label htmlFor={inputId}>Your question</label>
        <textarea id={inputId} rows={2} maxLength={500} value={question}
          onChange={(event) => setQuestion(event.target.value)} required />
        <button className="lesson-action" type="submit" disabled={!question.trim() || pending}>
          {pending ? "Reading transcript…" : "Ask the tutor"}
        </button>
      </form>
      <div aria-live="polite" aria-busy={pending}>
        {error && <p>{error}</p>}
        <LessonAnswer response={response} onSeek={onSeek} />
      </div>
    </section>
  );
}
