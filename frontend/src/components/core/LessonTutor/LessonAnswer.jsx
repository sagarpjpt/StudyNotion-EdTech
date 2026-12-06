import { formatTimestamp } from "./formatTimestamp.js";

export default function LessonAnswer({ response, onSeek }) {
  if (!response) return null;
  if (!response.answer) return <p>This transcript doesn’t cover that question.</p>;

  return (
    <div className="lesson-answer">
      <p>{response.answer}</p>
      <ul className="lesson-citations" aria-label="Lesson citations">
        {response.citations.map(({ startSeconds, quote }) => (
          <li key={startSeconds}>
            <button type="button" onClick={() => onSeek(startSeconds)}
              aria-label={`Jump to ${formatTimestamp(startSeconds)}`}>
              {formatTimestamp(startSeconds)}
            </button>
            <q>{quote}</q>
          </li>
        ))}
      </ul>
    </div>
  );
}
