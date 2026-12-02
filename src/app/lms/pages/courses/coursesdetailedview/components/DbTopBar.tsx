"use client";

// The database editor's top bar, in Kalvi's program-window manner: on the
// left where the exercise sits (Course › Module › Topic › We Do › Practical)
// over its name and the engine it runs on; on the right the problems —
// "☰ Problems 2/18" (a drawer with every question, its status, search and
// difficulty) with Previous / Next — then the tools and the run / submit
// actions. A thin bar under it fills as questions are submitted.
import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle, Database, Download, History, Loader2, Play, RotateCcw, SplitSquareHorizontal, SplitSquareVertical } from "lucide-react";
import ProblemNavigator, { type NavProblem } from "./ProblemNavigator";
import { API_ORIGIN } from "@/lib/apiBase";
import { getToken } from "@/lib/session";

const FONT = "inherit";
const PALETTE = {
    light: {
        panel: "#FFFFFF", border: "#E7E5DF", navy: "#101B3B", text: "#344054", muted: "#667085", soft: "#F7F6F3",
        teal: "#009F9A", tealDark: "#0F766E", mint: "#E8F6F3", tealBorder: "#7FD0C4", green: "#12A765", track: "#EFEDE8",
    },
    dark: {
        panel: "#111827", border: "#374151", navy: "#F9FAFB", text: "#D1D5DB", muted: "#9CA3AF", soft: "#1F2937",
        teal: "#009F9A", tealDark: "#5EEAD4", mint: "rgba(15,157,148,0.18)", tealBorder: "#0F9D94", green: "#12A765", track: "#1F2937",
    },
};

const METHOD_LABEL: Record<string, string> = { i_do: "I Do", we_do: "We Do", you_do: "You Do" };
const words = (s: string) => s.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const titleCase = (s: string) => words(s).replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Where the exercise sits: the course page opens it with courseName and
 * hierarchy (Module, Topic …) in the URL; the method and activity come from
 * the editor's own category / subcategory.
 */
export function useDbTrail(category?: string, subcategory?: string, given?: string[]): string[] {
    const [fromUrl, setFromUrl] = useState<string[]>([]);
    useEffect(() => {
        if (given?.length) return;
        try {
            const p = new URLSearchParams(window.location.search);
            const course = p.get("courseName") || "";
            const hierarchy = (p.get("hierarchy") || "").split(",").map((s) => s.trim()).filter(Boolean);
            setFromUrl([course, ...hierarchy].filter(Boolean));
        } catch { /* no URL: no trail */ }
    }, [given?.length]);
    const base = given?.length ? given : fromUrl;
    const method = METHOD_LABEL[String(category || "").toLowerCase()] || (category ? titleCase(category) : "");
    const activity = subcategory ? titleCase(subcategory) : "";
    return [...base, method, activity].filter((x) => !!x && !!x.trim());
}

export type DbQuestionStatus = { submitted: boolean; score: number | null };

/**
 * Which questions of this exercise the student has already submitted, and
 * the score each got (the server's, from the submission store) — so the
 * Problems list and the Score line are right straight after a reload.
 */
export function useDbSubmissions(opts: { courseId?: string; exerciseId?: string; category?: string; questionIds: (string | undefined)[] }) {
    const { courseId, exerciseId, category, questionIds } = opts;
    const [status, setStatus] = useState<Record<string, DbQuestionStatus>>({});
    const key = questionIds.join(",");
    useEffect(() => {
        if (!courseId || !exerciseId || !category || !questionIds.length) return;
        const token = getToken() || (typeof localStorage !== "undefined" ? localStorage.getItem("token") : "") || "";
        if (!token) return;
        let cancelled = false;
        (async () => {
            const found = await Promise.all(questionIds.map(async (id) => {
                if (!id) return null;
                try {
                    const r = await fetch(
                        `${API_ORIGIN}/courses/answers/previous-submission?courseId=${courseId}&exerciseId=${exerciseId}&questionId=${id}&category=${category}`,
                        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } },
                    );
                    if (!r.ok) return null;
                    const data = await r.json();
                    if (!data?.success || !data?.data) return null;
                    const st = String(data.data.status || "");
                    // A real submit, not a navigation / skip autosave.
                    if (!st || ["attempted", "skipped"].includes(st)) return null;
                    const score = typeof data.data.score === "number" ? data.data.score : null;
                    return { id: String(id), status: { submitted: true, score } as DbQuestionStatus };
                } catch {
                    return null;
                }
            }));
            if (cancelled) return;
            const add: Record<string, DbQuestionStatus> = {};
            for (const f of found) if (f) add[f.id] = f.status;
            if (Object.keys(add).length) setStatus((prev) => ({ ...add, ...prev }));
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [courseId, exerciseId, category, key]);
    const mark = (questionId: string | undefined, score: number | null) => {
        if (!questionId) return;
        setStatus((prev) => ({ ...prev, [String(questionId)]: { submitted: true, score } }));
    };
    return { status, mark };
}

/** A question's marks: its own score / points, as the server grades it (default 10). */
export const maxMarksOf = (q: any) => Number(q?.score ?? q?.points ?? 10) || 10;

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** Under the question: Score x / max on a graded exercise; nothing about marks on a practice one. */
export function DbScoreLine({ graded, got, max, engineLabel, theme = "light" }: { graded: boolean; got: number | null | undefined; max: number; engineLabel: string; theme?: string }) {
    const C = theme === "dark" ? PALETTE.dark : PALETTE.light;
    return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 12.5, color: C.muted, fontFamily: FONT }}>
            {graded ? (
                <span
                    title={got == null ? "Not submitted yet" : "Your score for this question"}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 26, padding: "0 10px", borderRadius: 999, background: got == null ? C.soft : C.mint, color: got == null ? C.text : C.tealDark, fontWeight: 600 }}
                >
                    Score <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>{got == null ? "—" : fmt(got)} / {fmt(max)}</span>
                </span>
            ) : (
                <span style={{ display: "inline-flex", alignItems: "center", height: 26, padding: "0 10px", borderRadius: 999, background: C.soft, color: C.text, fontWeight: 600 }}>
                    Practice · not graded
                </span>
            )}
            <span>{engineLabel} question</span>
        </div>
    );
}

type Props = {
    trail: string[];
    title: string;
    engineLabel: string;
    theme?: string;
    onBack?: () => void;
    problems: NavProblem[];
    currentIndex: number;
    solved: Set<number>;
    onSelect: (index: number) => void;
    onPrev: () => void;
    onNext: () => void;
    // A section of a combined test steps past its first / last question.
    prevDisabled?: boolean;
    nextDisabled?: boolean;
    crossNav?: boolean;
    historyOpen: boolean;
    onToggleHistory: () => void;
    layout: "horizontal" | "vertical";
    onToggleLayout: () => void;
    onLoadPrevious: () => void;
    loadingPrevious: boolean;
    onClear: () => void;
    onRun: () => void;
    onRunAll: () => void;
    running: boolean;
    onSubmit: () => void;
    submitting: boolean;
    submitDisabled: boolean;
    submitLabel: string;
    submitTitle?: string;
    /** Extra controls before the actions (the proctor's message bell). */
    extra?: React.ReactNode;
};

export default function DbTopBar(p: Props) {
    const dark = p.theme === "dark";
    const C = dark ? PALETTE.dark : PALETTE.light;
    const total = p.problems.length;
    const done = p.problems.filter((_, i) => p.solved.has(i)).length;

    const iconBtn = (active = false): React.CSSProperties => ({
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, height: 32, minWidth: 32, padding: "0 9px",
        borderRadius: 6, border: `1px solid ${active ? C.tealBorder : C.border}`, background: active ? C.mint : C.panel,
        color: active ? C.tealDark : C.text, fontSize: 12.5, fontWeight: 600, fontFamily: FONT, cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap",
    });
    const action = (bg: string, fg: string, border: string, disabled: boolean): React.CSSProperties => ({
        display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 14px", borderRadius: 6,
        border: `1px solid ${border}`, background: bg, color: fg, fontSize: 12.5, fontWeight: 700, fontFamily: FONT,
        cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.55 : 1, flexShrink: 0, whiteSpace: "nowrap",
    });
    const divider = <span aria-hidden="true" className="max-md:hidden" style={{ width: 1, height: 24, background: C.border, margin: "0 2px", flexShrink: 0 }} />;

    return (
        <div style={{ flexShrink: 0, fontFamily: FONT }}>
            <header
                className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:px-2.5!"
                style={{ background: C.panel, borderBottom: `1px solid ${C.border}`, padding: "10px 16px", minHeight: 60 }}
            >
                {/* Where it sits, then its name and engine. */}
                <div className="flex min-w-[min(100%,300px)] flex-1 items-center gap-3">
                    {p.onBack && (
                        <button type="button" onClick={p.onBack} title="Back to the course" aria-label="Back to the course" style={iconBtn()}>
                            <ArrowLeft size={16} />
                        </button>
                    )}
                    <div className="flex min-w-0 flex-col" style={{ gap: 2 }}>
                        {p.trail.length > 0 && (
                            <p title={p.trail.join(" › ")} style={{ margin: 0, fontSize: 12.5, lineHeight: "18px", color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {p.trail.map((t, i) => (
                                    <React.Fragment key={`${t}-${i}`}>
                                        {i > 0 && <span aria-hidden="true" style={{ margin: "0 6px", opacity: 0.7 }}>›</span>}
                                        <span style={i === p.trail.length - 1 ? { color: C.text, fontWeight: 500 } : undefined}>{t}</span>
                                    </React.Fragment>
                                ))}
                            </p>
                        )}
                        <div className="flex min-w-0 items-center gap-2">
                            <h1 title={p.title} style={{ margin: 0, fontSize: 17, lineHeight: "24px", fontWeight: 650, color: C.navy, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", letterSpacing: "-0.01em" }}>
                                {p.title}
                            </h1>
                            <span
                                title={`Runs on a real ${p.engineLabel} database — a fresh one on every run`}
                                style={{ display: "inline-flex", alignItems: "center", gap: 5, height: 22, padding: "0 8px", borderRadius: 999, background: C.mint, color: C.tealDark, fontSize: 11.5, fontWeight: 700, flexShrink: 0 }}
                            >
                                <Database size={12} /> {p.engineLabel}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:ml-0 max-sm:w-full max-sm:justify-start">
                    {/* The problems: the list (drawer) and Previous / Next. */}
                    <ProblemNavigator
                        title={p.title}
                        problems={p.problems}
                        currentIndex={p.currentIndex}
                        solved={p.solved}
                        freeFlow
                        onSelect={p.onSelect}
                        onPrev={p.onPrev}
                        onNext={p.onNext}
                        prevDisabled={p.prevDisabled}
                        nextDisabled={p.nextDisabled}
                        showWhenSingle={!!p.crossNav}
                        theme={dark ? "dark" : "light"}
                    />
                    {(total > 1 || p.crossNav) && divider}

                    {/* Tools: history, layout, the last submission, clear. */}
                    <button type="button" onClick={p.onToggleHistory} aria-pressed={p.historyOpen} title={p.historyOpen ? "Hide query history" : "Query history"} aria-label="Query history" style={iconBtn(p.historyOpen)}>
                        <History size={15} />
                    </button>
                    <button type="button" onClick={p.onToggleLayout} title={p.layout === "horizontal" ? "Results beside the editor" : "Results under the editor"} aria-label="Toggle layout" className="max-lg:hidden!" style={iconBtn()}>
                        {p.layout === "horizontal" ? <SplitSquareHorizontal size={15} /> : <SplitSquareVertical size={15} />}
                    </button>
                    <button type="button" onClick={p.onLoadPrevious} disabled={p.loadingPrevious} title="Load your last submission" aria-label="Load previous submission" style={{ ...iconBtn(), opacity: p.loadingPrevious ? 0.6 : 1 }}>
                        {p.loadingPrevious ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                        <span className="max-xl:hidden">Load previous</span>
                    </button>
                    <button type="button" onClick={p.onClear} title="Clear the results" aria-label="Clear results" style={iconBtn()}>
                        <RotateCcw size={15} />
                        <span className="max-xl:hidden">Clear</span>
                    </button>
                    {divider}

                    {p.extra}
                    {/* Actions: run the open tab, run every tab, submit. */}
                    <button type="button" onClick={p.onRun} disabled={p.running} title="Run the open query tab" style={action(C.teal, "#FFFFFF", "transparent", p.running)}>
                        {p.running ? <Loader2 size={13} className="animate-spin" /> : <Play size={12} fill="currentColor" />}
                        Run
                    </button>
                    <button type="button" onClick={p.onRunAll} disabled={p.running} title="Run every query tab" style={action(C.panel, C.tealDark, C.tealBorder, p.running)}>
                        <Play size={12} />
                        Run all
                    </button>
                    <button
                        type="button"
                        onClick={p.onSubmit}
                        disabled={p.submitting || p.submitDisabled}
                        title={p.submitTitle || "Submit your answer"}
                        style={action(p.submitDisabled ? "#94A3B8" : C.green, "#FFFFFF", "transparent", p.submitting || p.submitDisabled)}
                    >
                        {p.submitting ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
                        {p.submitLabel}
                    </button>
                </div>
            </header>
            {/* How far through: submitted of all. */}
            <div aria-hidden="true" style={{ height: 3, background: C.track }}>
                <div style={{ height: "100%", width: `${total ? (done / total) * 100 : 0}%`, background: C.teal, transition: "width .3s" }} />
            </div>
        </div>
    );
}
