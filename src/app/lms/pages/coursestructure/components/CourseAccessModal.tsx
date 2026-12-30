"use client"

// Course access for every student of the course: a switch that closes it at
// once, and optional dates it opens from / closes at. The server enforces it
// (LMS-Server/utils/courseAccess.js). One student alone is the Status switch
// in the participants table.

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Lock, LockOpen } from 'lucide-react'
import { toast } from 'sonner'
import { api, type ApiError } from '@/lib/apiClient'
import { Modal } from '@/app/lms/shared/ui'
import { Switch } from '@/components/ui/switch'
import { courseClosedReason, formatAccessTime, type CourseAccess } from '@/lib/courseAccess'

const accessKey = (courseId: string) => ['courseAccess', courseId] as const

export const useCourseAccess = (courseId: string) =>
  useQuery<CourseAccess, ApiError>({
    queryKey: accessKey(courseId),
    queryFn: async () => (await api.get<{ data: CourseAccess }>(`/courses/${courseId}/access`)).data,
    enabled: !!courseId,
    staleTime: 60 * 1000,
  })

// <input type="datetime-local"> speaks local time without a zone; the server
// stores the instant.
const toInput = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const toIso = (value: string) => (value ? new Date(value).toISOString() : null)

const describe = (access: CourseAccess): string => {
  switch (courseClosedReason(access)) {
    case 'disabled': return 'Students cannot open this course.'
    case 'not_started': return `Closed now. Opens on ${formatAccessTime(access.startAt as string)}.`
    case 'ended': return `Closed. Access ended on ${formatAccessTime(access.endAt as string)}.`
    default:
      return access.endAt
        ? `Open now. Closes on ${formatAccessTime(access.endAt)}.`
        : 'Open now, with no end date.'
  }
}

const FIELD = "h-9 w-full rounded-control border border-hairline-strong bg-surface px-2.5 text-sm text-body focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-50"

export default function CourseAccessModal({ open, onClose, courseId }: { open: boolean; onClose: () => void; courseId: string }) {
  const queryClient = useQueryClient()
  const { data, isLoading, error } = useCourseAccess(courseId)
  const [allowed, setAllowed] = useState(true)
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')

  useEffect(() => {
    if (!open || !data) return
    setAllowed(!data.disabled)
    setStartAt(toInput(data.startAt))
    setEndAt(toInput(data.endAt))
  }, [open, data])

  const draft: CourseAccess = { disabled: !allowed, startAt: toIso(startAt), endAt: toIso(endAt) }
  const wrongOrder = !!startAt && !!endAt && endAt <= startAt
  const closed = !!courseClosedReason(draft)

  const save = useMutation({
    mutationFn: () => api.put<{ data: CourseAccess }>(`/courses/${courseId}/access`, draft),
    onSuccess: (res) => {
      queryClient.setQueryData(accessKey(courseId), res.data)
      queryClient.invalidateQueries({ queryKey: ['courses'] })
      toast.success('Course access saved')
      onClose()
    },
    onError: (e: Error) => toast.error(e.message || 'Could not save course access'),
  })

  const ready = !!data && !isLoading
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Course access"
      description="Applies to every student in this course. Trainers and admins can always open it."
      footer={
        <>
          <button data-modal-dismiss type="button" onClick={onClose} disabled={save.isPending}
            className="h-9 px-3.5 rounded-control border border-hairline-strong bg-surface text-sm font-medium text-body hover:bg-row-hover hover:text-heading disabled:opacity-50 transition-colors duration-150">
            Cancel
          </button>
          <button type="button" onClick={() => save.mutate()} disabled={!ready || wrongOrder || save.isPending}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-control bg-brand-strong text-white text-sm font-semibold shadow-xs hover:bg-brand-800 disabled:opacity-60 transition-colors duration-150">
            {save.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save
          </button>
        </>
      }
    >
      {error ? (
        <p className="rounded-control bg-danger-50 px-3 py-2 text-sm text-danger-700">{error.message || 'Could not load course access'}</p>
      ) : !ready ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-subtle" /></div>
      ) : (
        <div className="space-y-4">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-control border border-hairline px-3 py-2.5">
            <span>
              <span className="block text-sm font-semibold text-heading">Students can open this course</span>
              <span className="block text-xs text-subtle">Turn off to close it for all students now.</span>
            </span>
            <Switch checked={allowed} onCheckedChange={setAllowed} aria-label="Students can open this course" />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-body">
              Opens on (optional)
              <input type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)} disabled={!allowed} className={`mt-1 ${FIELD}`} />
            </label>
            <label className="block text-xs font-medium text-body">
              Closes on (optional)
              <input type="datetime-local" value={endAt} onChange={e => setEndAt(e.target.value)} disabled={!allowed} className={`mt-1 ${FIELD}`} />
            </label>
          </div>

          {wrongOrder ? (
            <p role="alert" className="rounded-control bg-danger-50 px-3 py-2 text-sm text-danger-700">The closing time must be after the opening time.</p>
          ) : (
            <p role="status" className={`flex items-center gap-2 rounded-control px-3 py-2 text-sm ${closed ? 'bg-warn-50 text-warn-700' : 'bg-success-50 text-success-700'}`}>
              {closed ? <Lock className="h-4 w-4 shrink-0" /> : <LockOpen className="h-4 w-4 shrink-0" />}
              {describe(draft)}
            </p>
          )}
          <p className="text-xs text-subtle">
            To stop only one student, use the Status switch in their row.
          </p>
        </div>
      )}
    </Modal>
  )
}
