"use client"

// "Upload reference": extra material of any file type (the course's own types don't
// matter here). Each file can be given another name in its row. The page uploads.
import { useRef, useState } from "react"
import { ArrowDownToLine, Pencil, Plus, X } from "lucide-react"
import { badName, Description, DiscardBox, DropWords, extIn, fmtSize, plainText, plural, SavingCover, SmallWindow, useDescription, useNotice, withoutExt } from "./ResourceWindow"
import { BookGlyph, FileGlyph } from "./ResourcePictures"
import { leaveOutCutShort } from "./resourceFileFormats"

/** `name`: without the extension, which stays as it is. */
type Row = { id: number; file: File; name: string; ext: string }

const nameOf = (r: Row) => withoutExt(r.name.trim(), r.ext).trim()
const problemWith = (r: Row) => (nameOf(r) ? badName(nameOf(r)) : "Give it a name.")

export default function UploadReferenceDialog({ place, onUpload, onClose }: {
  /** Course › module › … › folder: where it is saved. */
  place: string[]
  /** `onProgress`: 0 to 100. Resolves to why it couldn't be saved, or "". */
  onUpload: (files: File[], description: string, onProgress: (pct: number) => void) => Promise<string>
  onClose: () => void
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [text, setText] = useState("")
  const [checked, setChecked] = useState(false)
  const [pct, setPct] = useState<number | null>(null)
  const [leaving, setLeaving] = useState(false)
  const pickRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const nextId = useRef(1)
  const description = useDescription(text, setText)
  const { notice, say } = useNotice()
  const saving = pct !== null

  const addFiles = async (incoming: File[]) => {
    const { whole, message } = await leaveOutCutShort(incoming)
    if (message) say(message)
    setRows(prev => [
      ...prev,
      // The same file chosen again isn't taken twice.
      ...whole.filter(f => !prev.some(r => r.file.name === f.name && r.file.size === f.size)).map(file => {
        const ext = extIn(file.name)
        return { id: nextId.current++, file, ext, name: withoutExt(file.name, ext) }
      }),
    ])
  }

  const upload = async () => {
    if (!rows.length || saving) return
    const wrong = rows.findIndex(problemWith)
    setChecked(wrong >= 0)
    if (wrong >= 0) {
      listRef.current?.querySelectorAll("input")[wrong]?.focus()
      return
    }
    say("")
    setPct(0)
    const files = rows.map(r => {
      const name = nameOf(r) + r.ext
      return name === r.file.name ? r.file : new File([r.file], name, { type: r.file.type })
    })
    const error = await onUpload(files, plainText(text) || /<img/i.test(text) ? text : "", setPct)
    // Saved: the page has closed the window.
    if (!error) return
    setPct(null)
    say(`Not uploaded: ${error}`)
  }

  const close = () => {
    if (saving) return
    if (rows.length || plainText(text)) setLeaving(true)
    else onClose()
  }

  const action = rows.length > 1 ? `Upload ${rows.length} files` : "Upload"
  const why = checked ? rows.map(problemWith).find(Boolean) : ""

  return (
    <SmallWindow
      title="Upload reference"
      place={place}
      kind="reference"
      picture={<BookGlyph width={23} />}
      busy={saving}
      box={description.box || (leaving && (
        <DiscardBox
          text={rows.length ? `${plural(rows.length, "file")} ${rows.length === 1 ? "isn’t" : "aren’t"} uploaded yet.` : "The description isn’t saved yet."}
          save={action}
          onDiscard={onClose}
          onKeep={() => setLeaving(false)}
          onSave={() => { setLeaving(false); void upload() }}
        />
      ))}
      onFiles={files => { void addFiles(files) }}
      onEsc={() => {
        if (description.open) description.close()
        else if (leaving) setLeaving(false)
        else close()
      }}
      onClose={close}
      over={
        <>
          {notice}
          {pct !== null && (
            <SavingCover
              title={`Uploading ${plural(rows.length, "file")}…`}
              steps={[{ key: "all", label: rows.length === 1 ? nameOf(rows[0]) + rows[0].ext : "", pct }]}
            />
          )}
        </>
      }
      foot={
        <>
          <button data-modal-dismiss type="button" className="rw-btn" disabled={saving} onClick={close}>Cancel</button>
          <button type="button" className="rw-btn rw-primary" disabled={saving || !rows.length} onClick={() => { void upload() }}>{action}</button>
        </>
      }
    >
      {!rows.length ? (
        <button type="button" className="rw-drop" style={{ minHeight: 196 }} autoFocus disabled={saving} onClick={() => pickRef.current?.click()}>
          <span className="rw-arrow"><ArrowDownToLine size={28} /></span>
          <DropWords />
          <small>Any file type</small>
        </button>
      ) : (
        <div>
          <ul ref={listRef} className="rw-files">
            {rows.map(r => (
              <li key={r.id}>
                <span className="rw-pic"><FileGlyph ext={r.ext.slice(1).toLowerCase()} width={24} /></span>
                <label className={`rw-rowname${checked && problemWith(r) ? " rw-wrong" : ""}`} title={`${r.name}${r.ext}`}>
                  <input
                    aria-label={`Name of ${r.file.name}`}
                    autoComplete="off"
                    maxLength={120}
                    value={r.name}
                    disabled={saving}
                    onChange={e => { const name = e.target.value; setRows(prev => prev.map(x => (x.id === r.id ? { ...x, name } : x))) }}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur() } }}
                  />
                  <span>{r.ext}</span>
                  <Pencil size={13} aria-hidden="true" />
                </label>
                <span className="rw-size">{fmtSize(r.file.size)}</span>
                <button type="button" className="rw-x" aria-label={`Take out ${r.file.name}`} title="Take out" disabled={saving} onClick={() => setRows(prev => prev.filter(x => x.id !== r.id))}><X size={16} /></button>
              </li>
            ))}
            <li className="rw-more">
              <button type="button" className="rw-add" disabled={saving} onClick={() => pickRef.current?.click()}><Plus size={15} /> Add more files</button>
            </li>
          </ul>
          {why && <p className="rw-why" role="alert">{why}</p>}
        </div>
      )}
      <input
        ref={pickRef}
        type="file"
        multiple
        hidden
        onChange={e => { void addFiles(Array.from(e.target.files || [])); e.target.value = "" }}
      />
      <Description value={text} onWrite={description.write} disabled={saving} />
    </SmallWindow>
  )
}
