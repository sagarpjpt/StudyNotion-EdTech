import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import LessonAnswer from "../components/core/LessonTutor/LessonAnswer.jsx";
import { formatTimestamp } from "../components/core/LessonTutor/formatTimestamp.js";
import lesson from "../data/demo-lesson.json";
import "../components/core/LessonTutor/lesson-tutor.css";

const media = `${import.meta.env.BASE_URL}lessons/`;

export default function DemoLesson() {
  const player = useRef(null);
  const [selected, setSelected] = useState(null);
  const [seekMessage, setSeekMessage] = useState("");
  const passage = selected === null ? null : lesson[selected];

  function seek(seconds) {
    const video = player.current;
    if (!video) return;
    video.currentTime = seconds;
    setSeekMessage(`Video moved to ${formatTimestamp(seconds)}.`);
  }

  return (
    <main className="lesson-demo">
      <header className="lesson-masthead">
        <Link to="/">StudyNotion</Link>
        <span>Open lesson / API design</span>
      </header>
      <div className="lesson-shell">
        <div className="lesson-intro">
          <h1>Retry without<br /><em>duplicates.</em></h1>
          <p>Learn what happens when a request succeeds and the response never arrives.</p>
        </div>
        <div className="lesson-layout">
          <section className="lesson-video" aria-label="Lesson video">
            <video ref={player} controls preload="metadata" playsInline poster={media + "retry-poster.webp"}>
              <source src={media + "safe-retries.mp4"} type="video/mp4" />
              <track kind="captions" label="English" srcLang="en" src={media + "safe-retries.vtt"} />
              Your browser can’t play this video. Read the transcript below.
            </video>
            <span className="lesson-announcement" role="status">{seekMessage}</span>
            <details>
              <summary>Read the transcript</summary>
              <ol className="lesson-citations">
                {lesson.map(({ title, startSeconds, text }) => (
                  <li key={startSeconds}>
                    <button type="button" onClick={() => seek(startSeconds)}>{formatTimestamp(startSeconds)}</button>
                    <div><strong>{title}</strong><p>{text}</p></div>
                  </li>
                ))}
              </ol>
            </details>
          </section>
          <section className="lesson-tutor" aria-labelledby="demo-tutor-title">
            <h2 id="demo-tutor-title">Ask this lesson</h2>
            <p>Choose a sample question, then select a timestamp to jump to the source. This preview uses prepared answers.</p>
            <ul className="lesson-questions">
              {lesson.map(({ question }, index) => (
                <li key={question}>
                  <button type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}>
                    {question}
                  </button>
                </li>
              ))}
            </ul>
            <div aria-live="polite">
              <LessonAnswer onSeek={seek} response={passage && {
                answer: passage.answer,
                citations: [{ startSeconds: passage.startSeconds, quote: passage.text }],
              }} />
            </div>
          </section>
        </div>
        <footer className="lesson-footer">
          <Link to="/">Back to StudyNotion</Link>
          <Link to="/contact">Discuss a course pilot</Link>
        </footer>
      </div>
    </main>
  );
}
