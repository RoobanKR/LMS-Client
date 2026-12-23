"use client"

// The "Create folders" window of the resource page (uploadcourseresources/page.tsx):
// new folders, with files in them, next to what is there already (FileManagerWindow).
//
// Everything in the list can be picked, renamed and deleted: what was added in here
// only changes in here, what the server has changes there at once. ✕, Cancel and Esc
// ask "Discard what you added?" first when something was added. The page keeps the
// folders and files and does the saving.
import FileManagerWindow, { alsoDeleted, isFolder, type WindowFolder, type WindowItem } from "./FileManagerWindow"
import { DiscardBox, fmtSize, inside, SavingCover, workText } from "./ResourceWindow"

// ─── Types ─────────────────────────────────────────────────────────────────────
/** A folder added in this window, not saved yet. */
export type FbNewFolder = {
  id: string
  name: string
  /** When it was added, already formatted. */
  date?: string
  /** Files and folders directly in it. */
  items: number
  /** Everything in it, all levels. */
  deep: number
}
/** A file added in this window, not uploaded yet. */
export type FbNewFile = {
  id: string
  /** The name it gets, without its extension (the extension is kept). */
  name: string
  ext: string
  size: number
  date?: string
}
/** Something the server already has in the open folder. */
export type FbExistingItem = {
  key: string
  kind: "group" | "folder" | "file" | "page"
  /** A file's with its extension. */
  name: string
  /** Already formatted. */
  date?: string
  size?: number
  ext?: string
  /** A link, not a file. */
  link?: boolean
  /** What is directly in it, and everything in it, all levels (folders, groups). */
  items?: number
  deep?: number
  onOpen?: () => void
}
export type FbProgress = { key: string; label: string; pct: number }
/** One folder of the window's tree: its top level, a group, a folder the server has, or one added here. */
export type FbTreeNode = WindowFolder

export interface FolderBuilderDialogProps {
  /** Where the window's top level is on the page: course › module › … › tab › element › the page's folder. */
  place: string[]
  /** Folders opened inside the window, from its top level down. */
  path: string[]
  /** 0 = the top level, 1 = the first folder in `path`, … */
  onGoTo: (level: number) => void
  /** Every folder there is, from the window's top level down. */
  tree: FbTreeNode
  /** The open folder's node in `tree`. */
  currentId: string
  /** The file input's `accept`. */
  accept: string
  /** The file types this course takes, each with its size limit (MB). Empty: none. */
  types: { label: string; limit?: number }[]
  onAddFolder: (name: string) => void
  onAddFiles: (files: File[]) => void
  /** Added in the open folder. */
  folders: FbNewFolder[]
  files: FbNewFile[]
  onOpenFolder: (id: string) => void
  onRenameFolder: (id: string, name: string) => void
  /** `name` without the extension. */
  onRenameFile: (id: string, name: string) => void
  onRemove: (folderIds: string[], fileIds: string[]) => void
  /** What the server has in the open folder. */
  existing: FbExistingItem[]
  /** Saves a new name for one of them (a file's with its extension). Resolves to why it couldn't, or "". */
  onRenameSaved: (key: string, name: string) => Promise<string>
  /** Deletes them for good, one after the other; `onStep` after each. Resolves to what couldn't be, or "". */
  onDeleteSaved: (keys: string[], onStep: (done: number) => void) => Promise<string>
  /** Everything added, all levels. */
  totals: { folders: number; files: number }
  saving: boolean
  progress: FbProgress[]
  /** ✕, Cancel, Esc. The page asks first (`confirm`) when something was added. */
  onClose: () => void
  onCreate: () => void
  /** "Discard what you added?" is open. */
  confirm: boolean
  onKeepEditing: () => void
  onDiscard: () => void
  onCreateFromConfirm: () => void
}

/** What a delete takes along, and whether it can be undone. */
const deleteText = (xs: WindowItem[]) => alsoDeleted(xs)
  + (xs.some(x => !x.mine) ? "This can’t be undone." : `${xs.length === 1 ? "It isn’t" : "They aren’t"} saved yet.`)

export default function FolderBuilderDialog({
  place, path, onGoTo, tree, currentId, accept, types, onAddFolder, onAddFiles, folders, files,
  onOpenFolder, onRenameFolder, onRenameFile, onRemove, existing, onRenameSaved, onDeleteSaved, totals, saving, progress,
  onClose, onCreate, confirm, onKeepEditing, onDiscard, onCreateFromConfirm,
}: FolderBuilderDialogProps) {
  const added = totals.folders + totals.files

  // Folders first, then files; in both, what was added comes before what is there.
  const items: WindowItem[] = [
    ...folders.map((f): WindowItem => ({ key: f.id, mine: true, tag: "New", kind: "folder", name: f.name, tail: "", date: f.date, size: inside(f.items), deep: f.deep, open: () => onOpenFolder(f.id) })),
    ...existing.filter(isFolder).map((x): WindowItem => ({ key: x.key, mine: false, kind: x.kind, name: x.name, tail: "", date: x.date, size: inside(x.items), deep: x.deep ?? 0, open: x.onOpen })),
    ...files.map((f): WindowItem => ({ key: f.id, mine: true, tag: "New", kind: "file", name: f.name, tail: f.ext && `.${f.ext}`, ext: f.ext, date: f.date, size: fmtSize(f.size), deep: 0 })),
    ...existing.filter(x => !isFolder(x)).map((x): WindowItem => {
      const cut = x.ext && x.name.toLowerCase().endsWith(`.${x.ext}`) ? x.name.length - x.ext.length - 1 : x.name.length
      return { key: x.key, mine: false, kind: x.kind, name: x.name.slice(0, cut), tail: x.name.slice(cut), ext: x.ext, link: x.link, date: x.date, size: x.size ? fmtSize(x.size) : "", deep: 0 }
    }),
  ]

  return (
    <FileManagerWindow
      title="Create folders"
      items={items}
      folder={currentId}
      crumbs={[{ name: tree.name || place[place.length - 1] || "Top level", title: place.join(" › ") }, ...path.map(name => ({ name }))]}
      onGoTo={onGoTo}
      tree={tree}
      viewKey="lms_create_folders_view"
      first="folder"
      accept={accept}
      types={types}
      onAddFiles={onAddFiles}
      onAddFolder={onAddFolder}
      onRename={(x, name) => {
        if (!x.mine) return onRenameSaved(x.key, name + x.tail)
        if (x.kind === "folder") onRenameFolder(x.key, name)
        else onRenameFile(x.key, name)
        return ""
      }}
      onDelete={(xs, onStep) => {
        const mine = xs.filter(x => x.mine), saved = xs.filter(x => !x.mine)
        if (mine.length) onRemove(mine.filter(isFolder).map(x => x.key), mine.filter(x => !isFolder(x)).map(x => x.key))
        return saved.length ? onDeleteSaved(saved.map(x => x.key), onStep) : ""
      }}
      deleteText={deleteText}
      saving={saving}
      over={saving && <SavingCover title={`Saving ${workText(totals)}…`} steps={progress} />}
      box={confirm && (
        <DiscardBox text={`${workText(totals)} ${added === 1 ? "isn’t" : "aren’t"} saved yet.`} save="Save" onDiscard={onDiscard} onKeep={onKeepEditing} onSave={onCreateFromConfirm} />
      )}
      onEsc={confirm ? onKeepEditing : onClose}
      onClose={onClose}
      foot={
        <>
          {added > 0 && <span className="rw-note"><i className="rw-dot" /> {workText(totals)} not saved yet</span>}
          <button data-modal-dismiss type="button" className="rw-btn" onClick={onClose} disabled={saving}>{added ? "Cancel" : "Close"}</button>
          <button type="button" className="rw-btn rw-primary" onClick={onCreate} disabled={!added || saving}>Save</button>
        </>
      }
    />
  )
}
