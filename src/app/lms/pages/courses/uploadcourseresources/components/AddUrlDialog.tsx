"use client"

// "Add URL": a link to another site as a resource. The link and a name; the name
// fills itself in from the link until one is typed. The page does the saving.
import { useRef, useState } from "react"
import { Description, DiscardBox, plainText, SmallWindow, Spinner, TextField, useDescription, useNotice } from "./ResourceWindow"
import { LinkGlyph } from "./ResourcePictures"

/**
 * The address as it is saved: "w3schools.com" gets its https:// (without it the link
 * would open as a page of the LMS). "" when it isn't a web address.
 */
export function webAddress(typed: string): string {
  const raw = typed.trim()
  const hasScheme = /^https?:\/\//i.test(raw)
  const address = hasScheme ? raw : `https://${raw.replace(/^\/\//, "")}`
  try {
    const u = new URL(address)
    // Typed in full, any host is fine ("http://intranet/notes"); otherwise it has to
    // look like a site: not "hello", "mailto:me@site.com" or "ftp://…".
    const isSite = /[^.]\.[^.]+$/.test(u.hostname) || u.hostname === "localhost"
    return hasScheme || (isSite && !u.username && !/^[a-z][a-z0-9+.-]*:\D/i.test(raw)) ? address : ""
  } catch {
    return ""
  }
}

/** Last parts of an address that say nothing about the page. */
const EMPTY_WORDS = /^(index|home|default|main|watch|view|viewform|edit|embed|share|shared|playlist|open|preview|en|en us|en gb)$/i

/** A name to start with: the page's own words ("/css/css_intro.asp" → "Css intro"), else the site. */
export function nameFromLink(typed: string): string {
  const address = webAddress(typed)
  if (!address) return ""
  const u = new URL(address)
  const site = u.hostname.replace(/^www\./, "")
  let last = u.pathname.split("/").filter(Boolean).pop() ?? ""
  try { last = decodeURIComponent(last) } catch { /* as it is, then */ }
  const words = last.replace(/\.(html?|php|aspx?|jsp|pdf|docx?|pptx?|xlsx?|zip|mp4)$/i, "").replace(/[-_+\s]+/g, " ").trim()
  // "dQw4w9WgXcQ" or "1AbC2dEf3" is an id, not a name.
  const isId = !words.includes(" ") && (words.match(/[a-z](?=\d)|\d(?=[a-z])/gi) ?? []).length > 2
  if (!/\p{L}{2}/u.test(words) || isId || EMPTY_WORDS.test(words) || words.length > 80) return site
  return words[0].toUpperCase() + words.slice(1)
}

export default function AddUrlDialog({ place, onAdd, onClose }: {
  /** Course › module › … › folder: where it is saved. */
  place: string[]
  /** Resolves to why it couldn't be saved, or "". */
  onAdd: (link: { url: string; name: string; description: string }) => Promise<string>
  onClose: () => void
}) {
  const [url, setUrl] = useState("")
  const [name, setName] = useState("")
  const [text, setText] = useState("")
  const [wrong, setWrong] = useState<{ url?: string; name?: string }>({})
  const [saving, setSaving] = useState(false)
  const [leaving, setLeaving] = useState(false)
  /** The name the window filled in: it follows the link until another one is typed. */
  const autoName = useRef("")
  const urlRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const description = useDescription(text, setText)
  const { notice, say } = useNotice()

  const typeUrl = (v: string) => {
    setUrl(v)
    setWrong(w => ({ ...w, url: undefined }))
    if (name.trim() && name !== autoName.current) return
    autoName.current = nameFromLink(v)
    setName(autoName.current)
    setWrong({})
  }

  const add = async () => {
    const address = webAddress(url)
    const found = {
      url: !url.trim() ? "Paste or type the link." : address ? undefined : "This isn’t a web link. It looks like https://example.com",
      name: name.trim() ? undefined : "Give it a name.",
    }
    setWrong(found)
    if (found.url || found.name) {
      (found.url ? urlRef : nameRef).current?.focus()
      return
    }
    setUrl(address)
    say("")
    setSaving(true)
    const error = await onAdd({ url: address, name: name.trim(), description: plainText(text) || /<img/i.test(text) ? text : "" })
    // Saved: the page has closed the window.
    if (!error) return
    setSaving(false)
    say(`Not added: ${error}`)
  }

  const close = () => {
    if (saving) return
    if (url.trim() || name.trim() || plainText(text)) setLeaving(true)
    else onClose()
  }

  return (
    <SmallWindow
      title="Add URL"
      place={place}
      kind="url"
      picture={<LinkGlyph width={27} />}
      busy={saving}
      box={description.box || (leaving && (
        <DiscardBox
          text="The link isn’t added yet."
          save="Add URL"
          onDiscard={onClose}
          onKeep={() => setLeaving(false)}
          onSave={() => { setLeaving(false); void add() }}
        />
      ))}
      onEsc={() => {
        if (description.open) description.close()
        else if (leaving) setLeaving(false)
        else close()
      }}
      onClose={close}
      onSubmit={() => { void add() }}
      over={notice}
      foot={
        <>
          <button data-modal-dismiss type="button" className="rw-btn" disabled={saving} onClick={close}>Cancel</button>
          <button type="submit" className="rw-btn rw-primary" disabled={saving || !url.trim()}>{saving ? <><Spinner /> Adding…</> : "Add URL"}</button>
        </>
      }
    >
      <TextField
        label="Link"
        type="url"
        inputRef={urlRef}
        autoFocus
        placeholder="https://"
        value={url}
        error={wrong.url}
        disabled={saving}
        onChange={typeUrl}
        onBlur={() => { const address = webAddress(url); if (address && address !== url) setUrl(address) }}
      />
      <TextField
        label="Name"
        inputRef={nameRef}
        value={name}
        error={wrong.name}
        disabled={saving}
        onChange={v => { setName(v); setWrong(w => ({ ...w, name: undefined })) }}
      />
      <Description value={text} onWrite={description.write} disabled={saving} />
    </SmallWindow>
  )
}
