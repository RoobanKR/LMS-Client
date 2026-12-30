"use client";

// ⋮ › Download files, for exercises of type Other: every student's uploaded
// files in one ZIP, with one ZIP per student inside. The server builds it
// (LMS-Server controllers/courses/moduleStructure/studentFiles.js); this
// dialog shows what there is to download, takes the file name, and saves it.

import * as React from "react";
import { AlertTriangle, Download, Inbox, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Modal } from "@/app/lms/shared/ui/Modal";
import { Button } from "@/components/ui/button";
import { API_ORIGIN } from "@/lib/apiBase";
import { getToken } from "@/lib/session";

interface QuestionLike { questionType?: string; othersQuestionType?: string }
interface ExerciseLike {
  _id?: string;
  id?: string;
  exerciseType?: string;
  exerciseInformation?: { exerciseName?: string };
  questions?: QuestionLike[];
  availabilityPeriod?: { endDate?: string };
}

/** True when the menu should offer Download files: type Other, completed (its
 *  end date & time has passed, the assessment card's "Completed"), with at
 *  least one question students answer by uploading (not only written,
 *  Notion-style ones). A question saved without a kind is an upload question,
 *  as on the server. */
export const canDownloadFiles = (exercise: unknown): boolean => {
  const ex = exercise as ExerciseLike | null | undefined;
  const end = ex?.availabilityPeriod?.endDate;
  if (ex?.exerciseType !== "Other" || !end || !(new Date(end).getTime() < Date.now())) return false;
  return (ex.questions ?? []).some(
    (q) => q?.questionType === "others" && (q.othersQuestionType || "file-upload") !== "notion",
  );
};

interface Summary {
  totalStudents: number;
  /** Students who uploaded, and how many of them have a file that can be read. */
  studentsWithFiles: number;
  studentsInZip: number;
  files: number;
  bytes: number;
  missing: { student: string; regNo: string; question: string; file: string }[];
}

export interface DownloadFilesModalProps {
  /** The row's exercise; null keeps the dialog closed. */
  exercise: unknown;
  courseId?: string;
  nodeId?: string;
  nodeType?: string;
  /** The section the list belongs to: We_Do or You_Do. */
  category: string;
  onClose: () => void;
}

// ─── File name ───────────────────────────────────────────────────────────────
const NOT_ALLOWED = /[\\/:*?"<>|\u0000-\u001f]/g;
const withoutZip = (name: string) => name.trim().replace(/(\.zip)+$/i, "").trim();
const suggestedName = (title?: string) =>
  withoutZip(String(title || "").replace(NOT_ALLOWED, "-").replace(/\s+/g, " ")).slice(0, 120) || "Student files";

function nameProblem(name: string): string | null {
  const base = withoutZip(name);
  if (!base.replace(/[. ]/g, "")) return "Enter a file name.";
  if (base.search(NOT_ALLOWED) >= 0) return 'A file name can\'t have any of these: \\ / : * ? " < > |';
  return null;
}

// ─── Requests ────────────────────────────────────────────────────────────────
const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

function sizeText(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${i === 0 || n >= 100 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}

/** The server's reply, or an Error that can be shown as it is. */
async function request(path: string, params: Record<string, string>, signal: AbortSignal): Promise<Response> {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const res = await fetch(`${API_ORIGIN}/api/assessment/student-files${path}?${query}`, {
    headers: { Authorization: `Bearer ${getToken() || ""}` },
    signal,
  }).catch((e) => {
    if (signal.aborted) throw e;
    throw new Error("Could not reach the server. Check the connection and try again.");
  });
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  const message = Array.isArray(body?.message) ? body.message[0]?.value : body?.message;
  throw new Error(message || "The files could not be loaded. Try again.");
}

const BLOB_PART_BYTES = 8 * 1024 * 1024;

/** Reads the ZIP, reporting the bytes received. The pieces are handed to the
 *  browser as Blobs on the way, which it can keep on disk, so a large class
 *  does not have to fit in the page's memory. */
async function readZip(res: Response, onProgress: (received: number) => void): Promise<Blob> {
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body!.getReader();
  const parts: Blob[] = [];
  let chunks: BlobPart[] = [];
  let pending = 0, received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) {
      chunks.push(value as BlobPart);
      pending += value.length;
      received += value.length;
      onProgress(received);
    }
    if (chunks.length && (done || pending >= BLOB_PART_BYTES)) {
      parts.push(new Blob(chunks));
      chunks = [];
      pending = 0;
    }
    if (done) break;
  }
  if (total && received !== total) throw new Error("incomplete");
  return new Blob(parts, { type: "application/zip" });
}

function saveAs(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ─── The dialog ──────────────────────────────────────────────────────────────
export default function DownloadFilesModal({ exercise, ...rest }: DownloadFilesModalProps) {
  // Hold the last exercise through the close animation.
  const [last, setLast] = React.useState<ExerciseLike | null>(null);
  const current = exercise as ExerciseLike | null;
  React.useEffect(() => { if (current) setLast(current); }, [current]);
  const shown = current ?? last;
  return shown
    ? <Dialog key={`${shown._id || shown.id}`} open={!!current} exercise={shown} {...rest} />
    : null;
}

function Dialog({ open, exercise, courseId, nodeId, nodeType, category, onClose }:
  Omit<DownloadFilesModalProps, "exercise"> & { open: boolean; exercise: ExerciseLike }) {
  const title = exercise.exerciseInformation?.exerciseName;
  const [name, setName] = React.useState("");
  const [summary, setSummary] = React.useState<Summary | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState<{ received: number; total: number } | null>(null);
  const [reload, setReload] = React.useState(0);
  const download = React.useRef<AbortController | null>(null);

  const exerciseId = String(exercise._id || exercise.id || "");
  const params = React.useMemo(() => ({
    courseId: courseId || "", exerciseId, nodeId: nodeId || "", nodeType: nodeType || "", category,
  }), [courseId, exerciseId, nodeId, nodeType, category]);

  React.useEffect(() => { if (open) setName(suggestedName(title)); }, [open, title]);

  React.useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    setSummary(null);
    setError(null);
    request("", params, ctl.signal)
      .then((res) => res.json())
      .then((data: Summary) => { if (!ctl.signal.aborted) setSummary(data); })
      .catch((e: Error) => { if (!ctl.signal.aborted) setError(e.message); });
    return () => ctl.abort();
  }, [open, params, reload]);

  // Leaving the page stops the download.
  React.useEffect(() => () => download.current?.abort(), []);

  const busy = !!progress;
  const problem = nameProblem(name);
  const ready = !!summary && summary.studentsInZip > 0;
  const missing = summary?.missing ?? [];

  const start = async () => {
    if (busy || problem || !ready) return;
    const ctl = new AbortController();
    download.current = ctl;
    setError(null);
    setProgress({ received: 0, total: 0 });
    try {
      const res = await request("/download", params, ctl.signal);
      const total = Number(res.headers.get("content-length")) || 0;
      let shownAt = 0;
      const blob = await readZip(res, (received) => {
        // A few updates a second are enough for the bar.
        if (received !== total && Date.now() - shownAt < 150) return;
        shownAt = Date.now();
        setProgress({ received, total });
      }).catch((e) => {
        if (ctl.signal.aborted) throw e;
        throw new Error("The download stopped before it finished. Try again.");
      });
      const fileName = `${withoutZip(name).replace(/[. ]+$/, "")}.zip`;
      saveAs(blob, fileName);
      const left = Number(res.headers.get("x-missing-files")) || 0;
      toast.success(left ? `Downloaded. ${plural(left, "file")} missing, listed inside the ZIP.` : `${fileName} downloaded`);
      onClose();
    } catch (e) {
      if (!ctl.signal.aborted) setError((e as Error).message);
    } finally {
      download.current = null;
      setProgress(null);
    }
  };

  const percent = progress?.total ? Math.floor((progress.received / progress.total) * 100) : 0;

  return (
    <Modal
      open={open}
      // While it downloads only "Cancel download" stops it: Escape must not.
      onClose={() => { if (!busy) onClose(); }}
      hideClose={busy}
      confirmClose={false}
      size="sm"
      title="Download files"
      description="One ZIP, with a separate ZIP for each student"
      footer={
        <>
          <Button variant="outline" onClick={busy ? () => download.current?.abort() : onClose}>
            {busy ? "Cancel download" : ready ? "Cancel" : "Close"}
          </Button>
          {ready && (
            <Button onClick={start} disabled={busy || !!problem}>
              {busy ? <Loader2 className="animate-spin" /> : <Download />}
              {busy ? "Downloading…" : "Download"}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4 text-[13px] text-body">
        {!summary && !error && (
          <p className="flex items-center gap-2 py-3 text-subtle" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Checking the uploaded files…
          </p>
        )}

        {summary && summary.studentsWithFiles === 0 && (
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <Inbox className="size-7 text-faint" aria-hidden />
            <p className="font-semibold text-heading">No files yet</p>
            <p className="text-subtle">No student has submitted a file for this exercise.</p>
          </div>
        )}

        {summary && summary.studentsWithFiles > 0 && (
          <>
            <p>
              <span className="font-semibold text-heading">
                {summary.studentsWithFiles.toLocaleString()} of {plural(summary.totalStudents, "student")}
              </span>{" "}
              uploaded files
              {summary.files > 0 && <span className="text-subtle"> · {plural(summary.files, "file")}{summary.bytes > 0 && `, ${sizeText(summary.bytes)}`}</span>}
            </p>

            {ready && (
              <form onSubmit={(e) => { e.preventDefault(); void start(); }}>
                <label htmlFor="student-files-name" className="mb-1.5 block text-xs font-medium text-heading">File name</label>
                <div className={`flex h-9 items-center rounded-control border bg-surface focus-within:ring-2 ${problem ? "border-danger-500 focus-within:ring-danger-500/20" : "border-hairline-strong focus-within:ring-brand/30"}`}>
                  <input
                    autoFocus
                    onFocus={(e) => e.currentTarget.select()}
                    id="student-files-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={busy}
                    maxLength={150}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={!!problem}
                    aria-describedby={problem ? "student-files-name-problem" : undefined}
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-[13px] text-heading outline-none disabled:opacity-60"
                  />
                  <span className="pr-3 text-subtle" aria-hidden>.zip</span>
                </div>
                {problem && <p id="student-files-name-problem" className="mt-1.5 text-xs text-danger-700">{problem}</p>}
              </form>
            )}

            {missing.length > 0 && (
              <div className="rounded-lg border border-hairline bg-surface-sunken px-3 py-2.5">
                <p className="flex items-start gap-2 font-medium text-heading">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn-700" aria-hidden />
                  {ready
                    ? `${plural(missing.length, "file")} could not be found on the server. The rest will download.`
                    : "The uploaded files could not be found on the server."}
                </p>
                <ul className="mt-1.5 max-h-28 overflow-y-auto pl-6 text-xs text-subtle">
                  {missing.map((m, i) => (
                    <li key={i} className="break-words py-0.5">{m.student}{m.regNo && ` (${m.regNo})`}: {m.file}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {progress && (
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-label="Download progress"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <div className="h-full rounded-full bg-brand transition-[width] duration-150" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-1.5 text-xs tabular-nums text-subtle">
              {progress.total ? `${percent}% · ${sizeText(progress.received)} of ${sizeText(progress.total)}` : "Preparing the ZIP…"}
            </p>
          </div>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 text-danger-700">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              {error}
              {!summary && (
                <button type="button" onClick={() => setReload((n) => n + 1)} className="ml-1.5 font-semibold underline underline-offset-2">Try again</button>
              )}
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
