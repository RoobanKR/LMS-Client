"use client"

// Mail the participants ticked in the roster: their login details, a message
// written here, or both (as two mails). Login details go through the same
// endpoint as User Management's Send Credentials, so its rules hold: a NEW
// temporary password each, set by the user at next sign-in.

import { useEffect, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { api } from '@/lib/apiClient'
import { Modal } from '@/app/lms/shared/ui'
import {
  bulkSendCredentials, SEND_CREDENTIALS_CHUNK,
  type SendCredentialsResult, type SendCredentialsRow,
} from '@/app/lms/pages/usermanagement/api/userService'

type Kind = 'Login details' | 'Message'
type Row = SendCredentialsRow & { kind: Kind }
type Outcome = { rows: Row[]; error?: string }

interface Props {
  open: boolean
  onClose: () => void
  courseId: string
  userIds: string[]
  token: string | null
  /** Needs "Add User" in User Management, as the server checks. */
  canSendCredentials: boolean
  /** Every ticked person was dealt with. */
  onSent: () => void
}

const FIELD = "w-full rounded-control border border-hairline-strong bg-surface px-2.5 text-sm text-body focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
const people = (n: number) => `${n} participant${n === 1 ? '' : 's'}`

export default function SendMessageModal({ open, onClose, courseId, userIds, token, canSendCredentials, onSent }: Props) {
  const [withCreds, setWithCreds] = useState(false)
  const [skipSignedIn, setSkipSignedIn] = useState(true)
  const [withMessage, setWithMessage] = useState(false)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  useEffect(() => {
    if (!open) return
    setWithCreds(false)
    setSkipSignedIn(true)
    setWithMessage(false)
    setSubject('')
    setMessage('')
    setProgress(null)
    setOutcome(null)
  }, [open])

  const messageReady = !!subject.trim() && !!message.trim()
  const canSend = !progress && userIds.length > 0 && (withCreds || withMessage) && (!withMessage || messageReady)

  const send = async () => {
    if (!canSend || !token) return
    const kinds: Kind[] = [...(withCreds ? ['Login details' as const] : []), ...(withMessage ? ['Message' as const] : [])]
    const ids = [...userIds]
    const total = ids.length * kinds.length
    const rows: Row[] = []
    let done = 0
    let error: string | undefined
    setProgress({ done, total })
    try {
      for (const kind of kinds) {
        for (let i = 0; i < ids.length; i += SEND_CREDENTIALS_CHUNK) {
          const chunk = ids.slice(i, i + SEND_CREDENTIALS_CHUNK)
          const r = kind === 'Login details'
            ? await bulkSendCredentials(chunk, skipSignedIn, token)
            : await api.post<SendCredentialsResult>(
                `/courses/${courseId}/participants/message`,
                { userIds: chunk, subject: subject.trim(), message: message.trim() },
                { timeout: 120000 },
              )
          rows.push(...r.results.map(x => ({ ...x, kind })))
          done += chunk.length
          setProgress({ done, total })
        }
      }
    } catch (e) {
      const body = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message
      error = (Array.isArray(body) ? body[0]?.value : undefined) || (e as Error)?.message || 'Sending stopped'
    }
    setProgress(null)
    setOutcome({ rows, error })
  }

  const close = () => {
    if (progress) return
    if (outcome && !outcome.error) onSent()
    onClose()
  }

  const count = (s: Row['status']) => outcome?.rows.filter(r => r.status === s).length ?? 0
  const notSent = outcome?.rows.filter(r => r.status !== 'sent') ?? []

  return (
    <Modal
      open={open}
      onClose={close}
      size="md"
      title={outcome ? 'Sending result' : `Send message to ${people(userIds.length)}`}
      footer={outcome ? (
        <button type="button" onClick={close}
          className="h-9 px-3.5 rounded-control bg-brand-strong text-white text-sm font-semibold shadow-xs hover:bg-brand-800 transition-colors duration-150">
          Done
        </button>
      ) : (
        <>
          <button data-modal-dismiss type="button" onClick={close} disabled={!!progress}
            className="h-9 px-3.5 rounded-control border border-hairline-strong bg-surface text-sm font-medium text-body hover:bg-row-hover hover:text-heading disabled:opacity-50 transition-colors duration-150">
            Cancel
          </button>
          <button type="button" onClick={send} disabled={!canSend}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-control bg-brand-strong text-white text-sm font-semibold shadow-xs hover:bg-brand-800 disabled:opacity-60 transition-colors duration-150">
            {progress ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {progress ? 'Sending…' : 'Send'}
          </button>
        </>
      )}
    >
      {outcome ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-xs font-semibold tabular-nums">
            <span className="rounded-full bg-success-50 px-2.5 py-1 text-success-700">Sent {count('sent')}</span>
            <span className="rounded-full bg-danger-50 px-2.5 py-1 text-danger-700">Failed {count('failed')}</span>
            <span className="rounded-full bg-ink-100 px-2.5 py-1 text-body">Skipped {count('skipped')}</span>
          </div>
          {outcome.error && (
            <p role="alert" className="rounded-control bg-danger-50 px-3 py-2 text-xs text-danger-700">
              Stopped: {outcome.error}. Not everyone was reached; the selection is kept.
            </p>
          )}
          {notSent.length > 0 ? (
            <div className="max-h-64 overflow-y-auto rounded-control border border-hairline">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-canvas text-left text-subtle">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">User</th>
                    <th className="px-3 py-1.5 font-medium">Mail</th>
                    <th className="px-3 py-1.5 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {notSent.map(r => (
                    <tr key={`${r.kind}-${r._id}`} className="border-t border-hairline align-top">
                      <td className="px-3 py-1.5">
                        <div className="font-medium text-heading">{r.name || '—'}</div>
                        <div className="text-subtle">{r.email}</div>
                      </td>
                      <td className="px-3 py-1.5 text-body">{r.kind}</td>
                      <td className={`px-3 py-1.5 ${r.status === 'failed' ? 'text-danger-700' : 'text-subtle'}`}>
                        {r.status === 'failed' ? 'Failed' : 'Skipped'}: {r.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !outcome.error && (
            <p className="text-sm text-subtle">Everyone selected was sent their mail.</p>
          )}
        </div>
      ) : (
        <fieldset disabled={!!progress} className="space-y-3">
          <div className="rounded-control border border-hairline px-3 py-2.5">
            <label className={`flex items-start gap-2 text-sm ${canSendCredentials ? 'cursor-pointer' : 'opacity-60'}`}>
              <input type="checkbox" checked={withCreds} disabled={!canSendCredentials}
                onChange={e => setWithCreds(e.target.checked)} className="mt-0.5 size-[14px] accent-brand" />
              <span>
                <span className="font-semibold text-heading">Send login credentials</span>
                <span className="block text-xs text-subtle">
                  {canSendCredentials
                    ? 'Login email and a new temporary password. Their current password stops working.'
                    : 'You need the Add User permission to send login details.'}
                </span>
              </span>
            </label>
            {withCreds && (
              <label className="ml-6 mt-2 flex cursor-pointer items-start gap-2 text-xs text-body">
                <input type="checkbox" checked={skipSignedIn} onChange={e => setSkipSignedIn(e.target.checked)}
                  className="mt-0.5 size-[13px] accent-brand" />
                Skip people who have already signed in
              </label>
            )}
          </div>

          <div className="rounded-control border border-hairline px-3 py-2.5">
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="checkbox" checked={withMessage} onChange={e => setWithMessage(e.target.checked)}
                className="mt-0.5 size-[14px] accent-brand" />
              <span>
                <span className="font-semibold text-heading">Write subject and message</span>
                <span className="block text-xs text-subtle">Sent by email to each person.</span>
              </span>
            </label>
            {withMessage && (
              <div className="ml-6 mt-2.5 space-y-2.5">
                <label className="block text-xs font-medium text-body">
                  Subject
                  <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={200} className={`mt-1 h-9 ${FIELD}`} />
                </label>
                <label className="block text-xs font-medium text-body">
                  Message
                  <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={5000} rows={6} className={`mt-1 resize-y py-2 ${FIELD}`} />
                </label>
              </div>
            )}
          </div>

          {withCreds && withMessage && (
            <p className="text-xs text-subtle">Each person gets two mails: the login details and your message.</p>
          )}
          {progress && (
            <div role="status">
              <div className="mb-1 flex justify-between text-xs text-subtle">
                <span>Sending… keep this page open</span>
                <span className="tabular-nums">{progress.done} / {progress.total}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                <div className="h-full bg-brand transition-all duration-300" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
            </div>
          )}
        </fieldset>
      )}
    </Modal>
  )
}
