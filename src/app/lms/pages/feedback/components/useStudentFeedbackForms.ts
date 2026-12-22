"use client";

// The student's open feedback forms: the rows of the sidebar's Feedback page
// and the count on its sidebar item.
//
// They come from the SAME source as the Feedback button on the student's
// course cards: the student's own course list (the My Courses query, shared
// cache), then one `getAll/feedback?courseId=` per course. With a courseId
// the server keeps only the forms of the student's own phase and batch, so
// the page lists exactly the forms the cards offer. (The page used to ask
// for every course's forms at once and filter them against the course list
// saved at login — a course the student joined later never matched, so its
// forms were missing here while its card still showed Feedback.)

import { useEffect, useMemo, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useCoursesListQuery } from "@/queries/courses";
import { isBlockedEnrollment } from "@/lib/api/courses";
import { getCurrentUserIdFromAuth } from "@/apiServices/studentcoursepage";
import { feedbackService } from "../../coursestructure/feedback/api/feedbackService";
import { feedbackKeys } from "../../coursestructure/feedback/hooks/useFeedback";
import { trainerNamesOf } from "../../coursestructure/feedback/feedbackComponts/feedbackListModel";
import type { Feedback } from "../../coursestructure/feedback/types/feedback";
import type { FeedbackRow } from "./types";
import { feedbackAttempts, feedbackIdOf, readFeedbackSubmission } from "./submissionStatus";

const FIVE_MIN = 5 * 60 * 1000;

const tokenOf = (): string =>
    (typeof window !== "undefined" &&
        (localStorage.getItem("smartcliff_token") || localStorage.getItem("token"))) ||
    "";

export function useStudentFeedbackForms({ enabled = true }: { enabled?: boolean } = {}) {
    // Read after mount, as My Courses does, so the first render matches the
    // server render and both pages share one course-list cache entry.
    // null = not read yet; "" = no signed-in user.
    const [userId, setUserId] = useState<string | null>(null);
    const [recentSubmissions, setRecentSubmissions] = useState<Set<string>>(() => new Set());
    const queryClient = useQueryClient();
    useEffect(() => {
        if (enabled) setUserId(getCurrentUserIdFromAuth() || "");
    }, [enabled]);

    useEffect(() => {
        if (!enabled || !userId) return;
        const onSubmission = (event: StorageEvent) => {
            const notice = readFeedbackSubmission(event);
            if (!notice || notice.studentId !== userId) return;
            setRecentSubmissions((previous) => new Set([...previous, `${userId}:${notice.feedbackId}`]));
            queryClient.invalidateQueries({ queryKey: feedbackKeys.list(notice.courseId) });
        };
        window.addEventListener("storage", onSubmission);
        return () => window.removeEventListener("storage", onSubmission);
    }, [enabled, userId, queryClient]);

    const coursesQuery = useCoursesListQuery(enabled && userId ? userId : null);
    const courses = useMemo(
        () => (coursesQuery.data || []).filter((c) => c?._id && !isBlockedEnrollment(c.enrollmentStatus)),
        [coursesQuery.data],
    );

    const formQueries = useQueries({
        queries: courses.map((course) => ({
            // The key useGetAllFeedback(courseId) uses: the form page the row
            // opens reads the same entry, and every feedback mutation and the
            // live `feedback:available` push refresh it (feedbackKeys.all).
            queryKey: feedbackKeys.list(course._id),
            queryFn: () => feedbackService.getAllFeedback(course._id, tokenOf()),
            enabled: !!tokenOf(),
            staleTime: FIVE_MIN,
            refetchOnMount: "always" as const,
            refetchOnWindowFocus: "always" as const,
            retry: 1,
        })),
    });
    const formsStamp = formQueries.map((q) => q.dataUpdatedAt).join(",");

    const rows: FeedbackRow[] = useMemo(() => {
        const seen = new Set<string>();
        const out: FeedbackRow[] = [];
        courses.forEach((course, i) => {
            const list = (formQueries[i]?.data || []) as Feedback[];
            for (const fb of list) {
                const id = feedbackIdOf(fb?._id);
                if (!id || seen.has(id) || !fb.isPublished || !fb.isActive) continue;
                seen.add(id);
                const attempts = feedbackAttempts(fb, userId);
                // Just submitted in another tab; the refetch brings the count.
                const used = attempts.used || (recentSubmissions.has(`${userId}:${id}`) ? 1 : 0);
                out.push({
                    id,
                    title: String(fb.feedbackTitle || "Feedback"),
                    course: course.courseName || "—",
                    courseId: feedbackIdOf(fb.courseId) || course._id,
                    trainer: trainerNamesOf(fb).join(", ") || "Course-level",
                    batch: [fb.phase, fb.batchName].filter(Boolean).join(" · ") || "—",
                    startISO: String(fb.startDate || ""),
                    endISO: String(fb.endDate || ""),
                    active: !!fb.isActive,
                    submitted: used > 0,
                    attemptsUsed: used,
                    maxAttempts: attempts.max,
                });
            }
        });
        return out;
        // formQueries is a new array every render; formsStamp tracks its data.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [courses, formsStamp, userId, recentSubmissions]);

    const formsLoading = formQueries.some((q) => q.isLoading);
    return {
        rows,
        pendingCount: rows.filter((r) => !r.submitted).length,
        isLoading: (enabled && userId === null) || coursesQuery.isLoading || formsLoading,
        // A course whose forms failed to load is left out; the page errors
        // only when nothing could be loaded at all.
        isError:
            coursesQuery.isError ||
            (formQueries.length > 0 && formQueries.every((q) => q.isError)),
    };
}
