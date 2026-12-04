import { getToken } from "@/lib/session"

/**
 * The saved MCQs of one resource file (PPT / PDF / video), read from the
 * server. The trainer's resource list does not carry them, so the viewers
 * opened with none and every slide said "+ Add MCQ" again after a reopen,
 * even where questions were already saved and shown to students.
 * Returns null when the file can't be identified or the request fails, so
 * callers keep whatever they already show.
 */
export async function fetchFileMcqs(o: {
  apiBaseUrl: string
  entityType: string
  entityId: string
  tabType: string
  subcategory: string
  folderPath?: string[]
  fileId: string
}): Promise<any[] | null> {
  if (!o.fileId || !o.entityType || !o.entityId || !o.tabType || !o.subcategory) return null
  const query = new URLSearchParams({
    tabType: o.tabType,
    subcategory: o.subcategory,
    folderPath: JSON.stringify(Array.isArray(o.folderPath) ? o.folderPath : []),
    fileId: o.fileId,
  })
  const token = typeof window !== "undefined" ? getToken() : null
  try {
    const res = await fetch(`${o.apiBaseUrl}/file-mcq-list/${o.entityType}/${o.entityId}?${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) return null
    const body = await res.json()
    return Array.isArray(body?.data?.questions) ? body.data.questions.map(flattenFileMcq) : null
  } catch {
    return null
  }
}

/**
 * Saved questions keep their content under `mcqQuestion`; the viewers' lists
 * read the flat fields a just-added question has (questionTitle /
 * questionText / options / timestamp). Give both, keeping `_id` and
 * `mcqQuestion` for the Edit dialog.
 */
export function flattenFileMcq(q: any): any {
  const inner = q?.mcqQuestion || {}
  const title = q?.questionTitle ?? inner.questionTitle ?? q?.mcqQuestionTitle ?? ""
  return {
    ...q,
    id: q?.id ?? (q?._id != null ? String(q._id) : undefined),
    questionTitle: title,
    questionText: q?.questionText ?? title,
    options: q?.options ?? inner.options ?? q?.mcqQuestionOptions ?? [],
    explanation: q?.explanation ?? inner.explanation ?? "",
    timestamp: q?.timestamp ?? q?.videoTimestamp ?? q?.pageNumber ?? 0,
  }
}
