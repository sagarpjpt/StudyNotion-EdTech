import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import logo from "../assets/Logo/Logo-Full-Light.png";
import CTAButton from "../components/core/HomePage/CTAButton.jsx";
import HighlightText from "../components/core/HomePage/HighlightText.jsx";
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
    <div className="lesson-demo min-h-screen bg-richblack-900 font-inter text-richblack-5">
      <header className="border-b-2 border-richblack-700">
        <div className="mx-auto flex h-14 w-11/12 max-w-6xl items-center justify-between gap-4">
          <Link to="/" className="rounded-sm">
            <img src={logo} alt="StudyNotion home" width={160} height={42} className="w-32 sm:w-40" />
          </Link>
          <Link to="/" className="rounded-sm text-sm font-medium text-richblack-25 hover:text-yellow-25">Back to home</Link>
        </div>
      </header>
      <main className="mx-auto w-11/12 max-w-6xl py-8 sm:py-12">
        <header className="mb-7 space-y-3">
          <p className="text-sm font-semibold text-yellow-25">Sample lesson · API design</p>
          <h1 className="text-3xl font-semibold sm:text-4xl">
            Retry without <HighlightText text="duplicates" />
          </h1>
          <p className="text-richblack-100">Learn what happens when a request succeeds and the response never arrives.</p>
        </header>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section className="min-w-0" aria-label="Lesson video">
            <video ref={player} controls preload="metadata" playsInline poster={media + "retry-poster.webp"}
              className="block aspect-video w-full rounded-lg bg-black">
              <source src={media + "safe-retries.mp4"} type="video/mp4" />
              <track kind="captions" label="English" srcLang="en" src={media + "safe-retries.vtt"} />
              Your browser can’t play this video. Read the transcript below.
            </video>
            <span className="sr-only" role="status">{seekMessage}</span>
            <details className="mt-4 rounded-lg border border-richblack-700 bg-richblack-800 p-4">
              <summary className="cursor-pointer font-medium">Read the transcript</summary>
              <ol className="lesson-citations">
                {lesson.map(({ title, startSeconds, text }) => (
                  <li key={startSeconds}>
                    <button type="button" onClick={() => seek(startSeconds)}>{formatTimestamp(startSeconds)}</button>
                    <div><strong>{title}</strong><p className="text-richblack-100">{text}</p></div>
                  </li>
                ))}
              </ol>
            </details>
          </section>
          <section className="min-w-0 rounded-lg border border-richblack-700 bg-richblack-800 p-4 sm:p-5" aria-labelledby="demo-tutor-title">
            <h2 id="demo-tutor-title" className="text-xl font-semibold">Ask this lesson</h2>
            <p className="mt-2 text-sm text-richblack-100">Choose a sample question, then select a timestamp to jump to the source. This preview uses prepared answers.</p>
            <ul className="mt-4 space-y-2">
              {lesson.map(({ question }, index) => (
                <li key={question}>
                  <button type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}
                    className="w-full cursor-pointer rounded-md border border-richblack-500 bg-richblack-700 px-3 py-2.5 text-left text-sm font-medium hover:bg-richblack-600 aria-pressed:border-yellow-100 aria-pressed:bg-yellow-100 aria-pressed:text-black">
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
        <div className="mt-7 flex border-t border-richblack-700 pt-5">
          <CTAButton active={false} linkto="/contact">Discuss a course pilot</CTAButton>
        </div>
      </main>
    </div>
  );
}
