import { useEffect, useId, useState } from "react";
import { apiConnector } from "../../../../../services/apiConnector";

export default function LessonTranscriptEditor({ courseId, sectionId, lessonId, reviewedVideoUrl }) {
  const fieldId = useId();
  const endpoint = `${import.meta.env.VITE_BACKEND_URL}/api/v1/instructor-transcripts/${courseId}/sections/${sectionId}/lessons/${lessonId}`;
  const [draft, setDraft] = useState("");
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiConnector("GET", endpoint).then(({ data }) => {
      if (!active) return;
      setSaved(data.passages.length > 0);
      setDraft(data.passages.length ? JSON.stringify(data.passages, null, 2) : "");
      if (data.passages.length && !data.approvedForCurrentVideo) {
        setNotice("This transcript belongs to an earlier recording. Review and approve it for the current video.");
      }
      setLoaded(true);
    }).catch((err) => {
      if (active) setError(err.response?.data?.message || "Could not load the transcript.");
    });
    return () => { active = false; };
  }, [endpoint]);

  const approve = async () => {
    let passages;
    try {
      passages = JSON.parse(draft);
    } catch {
      setError("Enter a valid JSON transcript.");
      setNotice("");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await apiConnector("PUT", endpoint, { passages, reviewedVideoUrl });
      setDraft(JSON.stringify(data.passages, null, 2));
      setSaved(true);
      setNotice("Transcript approved for the lesson tutor.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not approve the transcript.");
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiConnector("DELETE", endpoint);
      setSaved(false);
      setNotice("Transcript withdrawn. You can still edit or copy the text below.");
    } catch (err) {
      setError(err.response?.data?.message || "Could not withdraw the transcript.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 border-t border-richblack-600 px-8 py-5">
      <label htmlFor={fieldId} className="block font-medium text-richblack-5">Tutor transcript</label>
      <p id={`${fieldId}-help`} className="text-sm text-richblack-100">
        Paste a JSON array with a whole-second <code>startSeconds</code> and <code>text</code> for each passage.
        Review the text and timestamps against the saved recording before approving. Save any replacement video first.
      </p>
      {loaded && (
        <>
          <textarea
            id={fieldId}
            aria-describedby={`${fieldId}-help`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={'[{"startSeconds": 0, "text": "Introduction to the lesson"}]'}
            spellCheck={false}
            rows={7}
            disabled={busy}
            className="block w-full rounded-md border border-richblack-500 bg-richblack-700 p-3 font-mono text-sm text-richblack-5"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={approve} disabled={busy || !reviewedVideoUrl || !draft.trim()}
              className="rounded-md bg-yellow-50 px-4 py-2 font-medium text-richblack-900 disabled:opacity-50">
              Approve for tutor
            </button>
            {saved && (
              <button type="button" onClick={withdraw} disabled={busy}
                className="rounded-md border border-richblack-500 px-4 py-2 text-richblack-5 disabled:opacity-50">
                Withdraw transcript
              </button>
            )}
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-pink-200">{error}</p>}
      {notice && <p role="status" className="text-sm text-richblack-5">{notice}</p>}
      {!loaded && !error && <p role="status" className="text-sm text-richblack-100">Loading transcript…</p>}
    </section>
  );
}
