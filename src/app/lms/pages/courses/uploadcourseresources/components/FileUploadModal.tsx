"use client";

// The "Upload files" window of the resource page (uploadcourseresources/page.tsx).
// The same window edits a folder or a group; one file or one link is edited in a
// short form.
//
//   Upload files                                                              ✕
//   ISSD TRACK › Web Fundamentals › Project › I Do › Learning Resources
//   ┌──────────────────────────────────────────────┬────────────────────────┐
//   │ [Add files] [New folder]         [grid|list] │                        │
//   ├──────────────────────────────────────────────┤ How should students    │
//   │ ☐ Name                    Size      Type     │ see them?              │
//   │ ☐ [PDF] notes.pdf         2.3 MB    PDF    ⋮ │ [One group][Separately]│
//   │ ☐ [PPT] lab.pptx          793 KB    PPT    ⋮ │ + Add a description    │
//   │                                              │ Show to students   (●) │
//   │                                              │ Allow download     ( ) │
//   └──────────────────────────────────────────────┴────────────────────────┘
//   • 2 files not uploaded yet                     [Cancel] [Upload 2 files]
//
// With nothing added yet there is only the drop zone; the details come with the first
// file. Several files (or any folder) don't turn into a group by themselves: the window
// asks, and Upload waits for the answer. The list is drawn by FileManagerWindow.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileUp, X } from "lucide-react";
import type { HierarchyInfo } from "./Pagecreationmodal";
import { getUploadErrorMessage } from "./uploadError";
import {
  buildAllowedRules, getFileExt, partitionFiles, leaveOutCutShort,
  LEGACY_ALLOWED_TYPES, type MaxSizeByType,
} from "./resourceFileFormats";
import FileManagerWindow, { alsoDeleted, type WindowItem } from "./FileManagerWindow";
import {
  badName, Description, DiscardBox, extIn, fmtSize, inside, plainText, plural, SavingCover, SmallWindow,
  Switch, TextField, useDescription, useNotice, withoutExt, workText,
} from "./ResourceWindow";
import { FileGlyph, FolderGlyph, kindOf, LinkGlyph } from "./ResourcePictures";

/* ─── Types ───────────────────────────────────────────────────────────────── */
// `isExisting` flags folders that were seeded from the server (edit mode).
// These must NOT be recreated on submit — the server already has them and
// would return 400 "already exists".
interface SessionFolder { name: string; children: SessionFolder[]; isExisting?: boolean }

interface AssignedFile {
  id: string;
  file: File;
  targetPath: string[];
  /** With its extension. */
  displayName: string;
  isExisting?: boolean;
  /** A saved link. */
  link?: boolean;
}

/** How several new things are added: together as one group, or each on its own. */
type Arrange = "group" | "separate";

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
/** The real extension with its dot and case (".PDF"), or "". */
function realExt(name: string) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i) : "";
}

/** A saved file's type at the end of its name (".pdf"). "Notes v1.2" has none. */
function typeTail(name: string) {
  const ext = extIn(name);
  return kindOf(ext.slice(1).toLowerCase()) ? ext : "";
}

/** A description as it is saved: an emptied editor ("<p></p>") is none. */
const said = (html: string) => (plainText(html) || /<img/i.test(html) ? html.trim() : "");

function collectAllFolderPaths(folders: SessionFolder[], prefix: string[]): string[][] {
  const r: string[][] = [];
  for (const f of folders) {
    const p = [...prefix, f.name];
    // Skip server-existing folders — they don't need to be created. We still
    // recurse so a newly-created subfolder inside an existing folder is
    // captured with its full path.
    if (!f.isExisting) r.push(p);
    if (f.children.length) r.push(...collectAllFolderPaths(f.children, p));
  }
  return r;
}

function getFoldersAtPath(folders: SessionFolder[], path: string[]): SessionFolder[] {
  if (!path.length) return folders;
  const node = folders.find(f => f.name === path[0]);
  if (!node) return [];
  return getFoldersAtPath(node.children, path.slice(1));
}

/* ─── Look ────────────────────────────────────────────────────────────────── */
// Only what this window has of its own: the rest is ResourceWindow's.
const CSS = `
  /* The kinds of files the course takes, fanned out over the empty drop zone. */
  .fum-fan { display: flex; justify-content: center; margin-bottom: 20px; }
  .fum-fan > span { margin: 0 -1px; transform: rotate(calc(var(--i) * 8deg)) translateY(calc(var(--i) * var(--i) * 2.5px)); transition: transform .22s cubic-bezier(.2,.8,.2,1); }
  .fum-fan .rp-paper { stroke: #fff; stroke-width: 1.4; }
  button:hover > .fum-fan > span { transform: rotate(calc(var(--i) * 11deg)) translate(calc(var(--i) * 7px), calc(var(--i) * var(--i) * 2.5px - 3px)); }

  /* One group, or each on its own. */
  .fum-choice { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .fum-choice button { display: flex; flex-direction: column; align-items: center; min-width: 0; padding: 14px 6px 11px; border: 1px solid #e0ded8; border-radius: 11px; background: #fff; font: inherit; text-align: center; color: #1b1c1f; cursor: pointer; transition: border-color .12s, box-shadow .12s, background .12s; }
  .fum-choice button:hover:not(:disabled) { border-color: #c9c5bc; }
  .fum-choice button:focus-visible { outline: 2px solid #e8640c; outline-offset: 2px; }
  .fum-choice.fum-ask button { border-color: #e08a7d; }
  .fum-choice button[aria-checked="true"] { border-color: #e8640c; background: #fffaf6; box-shadow: 0 0 0 1px #e8640c; }
  .fum-choice b { margin-top: 10px; font-size: 13px; line-height: 18px; font-weight: 600; }
  .fum-choice small { margin-top: 2px; font-size: 12px; line-height: 16px; color: #6b6f76; }
  .fum-art { display: flex; align-items: flex-end; justify-content: center; gap: 5px; height: 38px; }

  .fum-link { display: flex; align-items: center; gap: 10px; min-width: 0; margin: 0; padding: 10px 12px; border-radius: 9px; background: #f7f6f4; font-size: 13px; line-height: 19px; color: #45484f; overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: reduce) { .fum-fan > span { transition-duration: .01ms !important; } }
`;

/** A picture for each kind a course can take, in the order "Add a new resource" names them. */
const FAN: Record<string, string> = { ppt: "ppt", pdf: "pdf", video: "mp4", word: "doc", document: "doc", image: "png", zip: "zip", audio: "mp3" };
function Fan({ types }: { types: string[] }) {
  const exts = Object.keys(FAN).filter(k => types.includes(k)).map(k => FAN[k]).slice(0, 5);
  return (
    <span className="fum-fan" aria-hidden="true">
      {exts.map((ext, i) => (
        <span key={ext} style={{ "--i": i - (exts.length - 1) / 2 } as React.CSSProperties}><FileGlyph ext={ext} width={44} /></span>
      ))}
    </span>
  );
}

/* ─── Props ───────────────────────────────────────────────────────────────── */
export interface UploadOptions {
  showToStudent: boolean;
  allowDownload: boolean;
  createdAt: string;
  parentGroupId?: string;
  groupName?: string;
  groupDescription?: string;
  outerGroupId?: string;
}

export interface FileUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (files: File[], groupName: string, description: string, targetPath: string[], onProgress: (pct: number) => void, options?: UploadOptions) => Promise<void>;
  onCreateFolder: (name: string, parentPath: string[], options?: { createdAt: string; parentGroupId?: string; groupName?: string; groupDescription?: string }) => Promise<void>;
  currentFolderPath?: string[];
  parentGroupId?: string;
  onSuccess?: () => void;

  // When the modal is opened via "Add files to this group", parentGroupName
  // carries the existing group's display name so the path line can show the
  // group, and so newly-uploaded files can be stamped with the SAME groupName
  // as the rest of the group.
  parentGroupName?: string;
  isLoading?: boolean;
  hierarchyInfo?: HierarchyInfo;
  onNavigateTo?: (nodeId: string) => void;
  editMode?: boolean;
  initialFileName?: string;
  initialDescription?: string;
  initialShowToStudent?: boolean;
  initialAllowDownload?: boolean;
  // ── Existing-content seeding for edit mode ───────────────────────────────
  // initialFiles: flat list of files that already exist on the server.
  //   `path` is the parent folder path (relative to the modal root); omit for root.
  // initialFolders: flat list of folders that already exist on the server,
  //   reconstructed into a nested tree on open.
  // onDeleteFile: fired when the user removes an existing file row.
  initialFiles?: Array<{ name: string; size?: string | number; path?: string[]; link?: boolean }>;
  initialFolders?: Array<{ name: string; path: string[] }>;
  onDeleteFile?: (name: string, path: string[]) => void;
  // Mirrors onDeleteFile but for existing folders. The parent queues the
  // deletion and processes it on Save — the server-side deleteFolder call
  // cascades to all files/subfolders inside it.
  onDeleteFolder?: (name: string, path: string[]) => void;
  /**
   * Course Setup config keys this course enabled — e.g. `["ppt", "pdf"]`.
   * Drives the accepted types, the browse dialog's filter and the drag & drop
   * validation, so a type the course didn't enable cannot be added by any
   * route. Omitted (legacy course with no saved config) → LEGACY_ALLOWED_TYPES.
   */
  allowedTypes?: string[];
  /**
   * Per-type "Max file size" from Course Setup, in MB — e.g. `{ ppt: 2, pdf: 3 }`.
   * A file over its own type's ceiling is rejected before it can be queued, so
   * the limit holds for drag & drop the same as for browsing. Types absent from
   * the map are unlimited.
   */
  maxSizeByType?: MaxSizeByType;
  /**
   * Where the window saves, before any folder: course › module › … › tab ›
   * element. A target group and the page's folders (currentFolderPath) follow
   * it in the line under the title.
   */
  placeTrail?: string[];
  /** What an edit is of: sets the window's title and the name's label. */
  editKind?: "file" | "link" | "folder" | "group";
  /** The address of the link being edited. It can't be changed here. */
  linkUrl?: string;
}

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════════════ */
export const FileUploadModal: React.FC<FileUploadModalProps> = ({
  isOpen, onClose, onSubmit, onCreateFolder,
  currentFolderPath = [], parentGroupId, parentGroupName,
  isLoading = false,
  editMode = false,
  initialFileName, initialDescription,
  initialShowToStudent, initialAllowDownload,
  initialFiles, initialFolders, onDeleteFile, onDeleteFolder, onSuccess,
  allowedTypes, maxSizeByType,
  placeTrail, editKind, linkUrl,
}) => {

  // The single gate every entry route checks: the <input accept>, the browse
  // dialog and the drop handler all read from this, so there's no way in for a
  // type the course didn't enable.
  // Presence, not length: an empty array means "this course enabled no file
  // types", which must accept nothing. Only an omitted prop is a legacy caller
  // with no config to go on.
  const allowedRules = useMemo(
    () => buildAllowedRules(allowedTypes ?? LEGACY_ALLOWED_TYPES, maxSizeByType),
    [allowedTypes, maxSizeByType]
  );

  const [fileName, setFileName] = useState("");
  const [fileDescription, setFileDescription] = useState("");
  const [nameError, setNameError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [sessionFolders, setSessionFolders] = useState<SessionFolder[]>([]);
  const [selectedFolderPath, setSelectedFolderPath] = useState<string[]>([]);
  const [assignedFiles, setAssignedFiles] = useState<AssignedFile[]>([]);
  const [showCloseWarning, setShowCloseWarning] = useState(false);
  const [showToStudent, setShowToStudent] = useState(true);
  const [allowDownload, setAllowDownload] = useState(false);
  const [progressStep, setProgressStep] = useState("");
  const [creationDone, setCreationDone] = useState(false);
  // Several new things at once: together as one group, or each on its own.
  // Nothing is picked for the trainer — Upload waits until they answer.
  const [arrange, setArrange] = useState<Arrange | null>(null);
  const [arrangeError, setArrangeError] = useState(false);
  // Saved items removed in this edit (deleted on Save).
  const [removedSaved, setRemovedSaved] = useState(0);

  const versionRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const arrangeRef = useRef<HTMLDivElement>(null);
  // The name the window filled in from the first file; it follows the first
  // file until the trainer types a name of their own.
  const autoNameRef = useRef("");

  const description = useDescription(fileDescription, setFileDescription);
  const { notice, say } = useNotice();

  const hasFolders = sessionFolders.length > 0;
  const hasWork = editMode || assignedFiles.length > 0 || hasFolders;
  const busy = isSubmitting || isLoading;
  const newFileCount = assignedFiles.filter(af => !af.isExisting).length;
  const newFolderCount = collectAllFolderPaths(sessionFolders, []).length;

  // What an edit can really save. A folder or a group keeps only its name (the
  // server stores no description for them); their description and settings
  // used to be shown and then quietly dropped. In both, the student settings
  // go with the files added now. Editing one file, a file added is its new
  // version.
  const isLink = editKind === "link";
  const singleFileEdit = editMode && (editKind === "file" || isLink);
  const holderEdit = editMode && (editKind === "folder" || editKind === "group");
  // Several new things at once → the trainer says how they show.
  const several = !editMode && (hasFolders || assignedFiles.length > 1);
  const separate = several && arrange === "separate";

  // One new file: its name is the one in its row, wherever it is typed.
  const oneNew = !editMode && !several ? assignedFiles[0] : undefined;
  const oneNewExt = oneNew ? realExt(oneNew.file.name) : "";
  const oneNewName = oneNew ? withoutExt(oneNew.displayName, oneNewExt) : "";

  // An edited file's type isn't part of the name that is typed: it stays as it
  // is, or is the new version's.
  const editTail = singleFileEdit && !isLink ? typeTail((initialFileName ?? "").trim()) : "";
  const typedBase = singleFileEdit ? withoutExt(fileName.trim(), editTail).trim() : fileName.trim();
  const editedName = typedBase + editTail;

  /* Reset / seed */
  useEffect(() => {
    if (!isOpen) {
      setFileName(""); setFileDescription(""); setNameError("");
      setIsSubmitting(false); setUploadProgress(0);
      setSessionFolders([]); setSelectedFolderPath([]);
      setAssignedFiles([]); setShowCloseWarning(false);
      setShowToStudent(true); setAllowDownload(false);
      setProgressStep(""); setCreationDone(false);
      setArrange(null); setArrangeError(false); setRemovedSaved(0);
      description.close(); say("");
      autoNameRef.current = "";
    } else if (editMode) {
      if (initialFileName !== undefined) setFileName(withoutExt(initialFileName, editTail));
      if (initialDescription !== undefined) setFileDescription(initialDescription);
      if (initialShowToStudent !== undefined) setShowToStudent(initialShowToStudent);
      if (initialAllowDownload !== undefined) setAllowDownload(initialAllowDownload);

      // ── Always pre-populate the explorer with existing data ─────────────────
      // The explorer mirrors what the user would see after a fresh upload —
      // folder rows for every existing folder, file rows for every existing file,
      // regardless of whether the resource is a single file or a group.

      // Rebuild SessionFolder tree from the flat [{name,path}] list.
      // Sort by path depth ascending so each parent exists before its child.
      // Every seeded folder is flagged `isExisting:true` so the submit loop
      // doesn't try to recreate it on the server.
      if (initialFolders && initialFolders.length) {
        const sorted = [...initialFolders].sort((a, b) => a.path.length - b.path.length);
        const insert = (nodes: SessionFolder[], pl: string[], name: string): SessionFolder[] => {
          if (!pl.length) {
            if (nodes.find(n => n.name === name)) return nodes;
            return [...nodes, { name, children: [], isExisting: true }];
          }
          return nodes.map(n =>
            n.name === pl[0] ? { ...n, children: insert(n.children, pl.slice(1), name) } : n
          );
        };
        let tree: SessionFolder[] = [];
        for (const f of sorted) tree = insert(tree, f.path, f.name);
        setSessionFolders(tree);
      }

      // Seed assignedFiles from initialFiles with isExisting=true.
      // We construct a placeholder File (no bytes) and override `size` so the
      // row's size display still works.
      if (initialFiles && initialFiles.length) {
        const seeded: AssignedFile[] = initialFiles.map((f, i) => {
          const placeholder = new File([], f.name);
          const numericSize =
            f.size === undefined
              ? 0
              : typeof f.size === "string"
                ? parseInt(f.size, 10) || 0
                : f.size;
          if (numericSize > 0) {
            try { Object.defineProperty(placeholder, "size", { value: numericSize, configurable: true }); } catch { }
          }
          return {
            id: `existing-${i}-${Date.now()}-${Math.random()}`,
            file: placeholder,
            targetPath: f.path ?? [],
            displayName: f.name,
            isExisting: true,
            link: f.link,
          };
        });
        setAssignedFiles(seeded);
      }
    }
  }, [isOpen]);

  /* A group's name, filled in from its first file until the trainer types one of
     their own, so removing that file does not leave its name behind. An edit keeps
     its own name (and takes the first file's only when it has none). */
  const firstName = assignedFiles[0] ? withoutExt(assignedFiles[0].displayName, realExt(assignedFiles[0].file.name)) : "";
  useEffect(() => {
    if (editMode) {
      if (assignedFiles.length >= 1 && !hasFolders && !fileName) setFileName(firstName);
      return;
    }
    if (hasFolders) return;
    if (fileName === "" || fileName === autoNameRef.current) {
      autoNameRef.current = firstName;
      if (fileName !== firstName) setFileName(firstName);
    }
  }, [assignedFiles, hasFolders, editMode]);

  /* Folder management */
  const addFolderToSession = useCallback((name: string, atPath: string[]) => {
    setSessionFolders(prev => {
      const insert = (nodes: SessionFolder[], pl: string[]): SessionFolder[] => {
        if (!pl.length) {
          if (nodes.find(n => n.name === name)) return nodes;
          return [...nodes, { name, children: [] }];
        }
        return nodes.map(n => n.name === pl[0] ? { ...n, children: insert(n.children, pl.slice(1)) } : n);
      };
      return insert(prev, atPath);
    });
  }, []);

  const renameFolderAtPath = useCallback((atPath: string[], oldName: string, newName: string) => {
    setSessionFolders(prev => {
      const rename = (nodes: SessionFolder[], pl: string[]): SessionFolder[] => {
        if (!pl.length) return nodes.map(n => n.name === oldName ? { ...n, name: newName } : n);
        return nodes.map(n => n.name === pl[0] ? { ...n, children: rename(n.children, pl.slice(1)) } : n);
      };
      return rename(prev, atPath);
    });
    // The files inside move with their folder. (They used to keep the old
    // name in their path, dropped out of sight, and their upload failed with
    // "Folder not found".)
    const from = [...atPath, oldName].join("/");
    setAssignedFiles(prev => prev.map(af => {
      const p = af.targetPath.join("/");
      if (p !== from && !p.startsWith(from + "/")) return af;
      const tp = [...af.targetPath];
      tp[atPath.length] = newName;
      return { ...af, targetPath: tp };
    }));
  }, []);

  const deleteFolderAtPath = useCallback((atPath: string[], name: string) => {
    setSessionFolders(prev => {
      const del = (nodes: SessionFolder[], pl: string[]): SessionFolder[] => {
        if (!pl.length) return nodes.filter(n => n.name !== name);
        return nodes.map(n => n.name === pl[0] ? { ...n, children: del(n.children, pl.slice(1)) } : n);
      };
      return del(prev, atPath);
    });
    const fp = [...atPath, name].join("/");
    setAssignedFiles(prev => prev.filter(af => {
      const p = af.targetPath.join("/");
      return p !== fp && !p.startsWith(fp + "/");
    }));
  }, []);

  const addFiles = useCallback(async (incoming: File[]) => {
    const snap = [...selectedFolderPath];
    const { allowed: rightKind, blockedMessage } = partitionFiles(incoming, allowedRules);
    const { whole: allowed, message: cutShort } = await leaveOutCutShort(rightKind);
    const left = [blockedMessage, cutShort].filter(Boolean).join(" · ");
    if (left) say(left);
    if (!allowed.length) return;
    // Editing one file: only one new version — a second pick takes the place of
    // the first. (The page used only the first of several and dropped the rest.)
    if (singleFileEdit) {
      const f = allowed[0];
      setAssignedFiles(prev => [...prev.filter(af => af.isExisting), {
        id: `af-${Date.now()}-${Math.random()}`,
        file: f, targetPath: snap, displayName: f.name,
      }]);
      if (allowed.length > 1) say("Only one file can be the new version, so the first one was kept.");
      return;
    }
    setAssignedFiles(prev => {
      const existing = new Set(prev.map(af => af.targetPath.join("/") + "::" + af.file.name + af.file.size));
      return [...prev, ...allowed
        .filter(f => !existing.has(snap.join("/") + "::" + f.name + f.size))
        .map(f => ({
          id: `af-${Date.now()}-${Math.random()}`,
          file: f, targetPath: snap, displayName: f.name,
        }))];
    });
  }, [selectedFolderPath, allowedRules, singleFileEdit]);

  /* What the list deletes. A new one is gone at once; a saved one is told to the
     page, which deletes it when Save is pressed. */
  const removeItems = (xs: WindowItem[]) => {
    for (const x of xs) {
      if (x.kind === "folder") {
        deleteFolderAtPath(selectedFolderPath, x.name);
        if (!x.mine) onDeleteFolder?.(x.name, selectedFolderPath);
      } else {
        setAssignedFiles(prev => prev.filter(af => af.id !== x.key));
        if (!x.mine) onDeleteFile?.(x.name + x.tail, selectedFolderPath);
      }
    }
    setRemovedSaved(n => n + xs.filter(x => !x.mine).length);
  };

  const pickArrange = (value: Arrange) => {
    setArrange(value);
    setArrangeError(false);
    // A group needs a name: put the cursor there, ready to type over.
    if (value === "group") setTimeout(() => { nameInputRef.current?.focus(); nameInputRef.current?.select(); }, 30);
  };

  // An edit asks before closing only when something changed.
  const nameChanged = editedName !== (initialFileName ?? "").trim();
  const editChanged = editMode && (
    newFileCount > 0 || newFolderCount > 0 || removedSaved > 0 || nameChanged
    || (!holderEdit && (
      said(fileDescription) !== said(initialDescription ?? "")
      || showToStudent !== (initialShowToStudent ?? true)
      || allowDownload !== (initialAllowDownload ?? false)
    ))
  );

  const handleClose = () => {
    if (isSubmitting) return;
    const hasPending = editMode ? editChanged : (assignedFiles.length > 0 || hasFolders);
    hasPending ? setShowCloseWarning(true) : onClose();
  };

  const handleSubmit = async () => {
    if (busy) return;
    if (!editMode && !assignedFiles.length && !hasFolders) return;

    // Several new things: Upload waits until the trainer says how they show.
    if (several && !arrange) {
      setArrangeError(true);
      arrangeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }

    // Separate files keep their own names; everything else needs one.
    const nameNow = oneNew ? withoutExt(oneNewName.trim(), oneNewExt).trim() : typedBase;
    const bad = separate ? ""
      : !nameNow ? (several ? "Give the group a name." : "Give it a name.")
        : oneNew || editKind === "file" || editKind === "folder" ? badName(nameNow) : "";
    if (bad) {
      setNameError(bad);
      // The name may be scrolled away: bring it back and put the cursor in it.
      nameInputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      nameInputRef.current?.focus({ preventScroll: true });
      return;
    }

    setNameError("");
    setArrangeError(false);
    say("");
    setIsSubmitting(true);
    setUploadProgress(0);
    setProgressStep("Starting…");
    setCreationDone(false);

    try {
    // Metadata-only / pure-deletion / pure-rename path for edit mode.
    // Trigger when there's nothing NEW to upload (seeded existing entries don't
    // count). This still calls onSubmit so the parent can process pending
    // deletions and persist metadata changes (name/description/visibility).
    const hasNewFiles = assignedFiles.some(af => !af.isExisting);
    const hasNewFolders = collectAllFolderPaths(sessionFolders, []).length > 0;
    if (editMode && !hasNewFiles && !hasNewFolders) {
      setProgressStep("Saving…");
      const metaOpts: UploadOptions = { showToStudent, allowDownload, createdAt: new Date().toISOString() };
      await onSubmit([], editedName, said(fileDescription), [...currentFolderPath], () => { }, metaOpts);
      setUploadProgress(100); setProgressStep("All done!"); setCreationDone(true);
      setTimeout(() => { setIsSubmitting(false); if (onSuccess) onSuccess(); else onClose(); }, 500);
      return;
    }

    // "Separately": no group name goes out, so the page neither groups nor
    // renames the files — each keeps the name shown in its row.
    const capturedGroupName = separate ? "" : nameNow;
    // A folder or group edit shows no description, so none goes with its new files.
    const capturedDescription = holderEdit ? "" : said(fileDescription);
    const capturedBasePath = [...currentFolderPath];
    const capturedFolderPaths = collectAllFolderPaths(sessionFolders, []);

    const pathGroupMap = new Map<string, { path: string[]; files: File[] }>();
    // Only NEW files are uploaded. Existing (seeded) rows are placeholder File
    // objects with no real bytes — they represent server-side files that are
    // already saved and must not be re-uploaded.
    assignedFiles.filter(af => !af.isExisting).forEach(af => {
      const key = af.targetPath.join("/") || "__root__";
      if (!pathGroupMap.has(key)) pathGroupMap.set(key, { path: af.targetPath, files: [] });
      const rawName = af.displayName.trim() || af.file.name;
      const origExt = af.file.name.includes(".") ? "." + af.file.name.split(".").pop() : "";
      // A dot inside the name ("1.ModifiedBinarySearch") is not an extension —
      // only skip appending when the name already ends with the real one.
      const finalName = origExt && !rawName.toLowerCase().endsWith(origExt.toLowerCase()) ? rawName + origExt : rawName;
      const outFile = finalName !== af.file.name ? new window.File([af.file], finalName, { type: af.file.type }) : af.file;
      pathGroupMap.get(key)!.files.push(outFile);
    });
    const capturedFileGroups = Array.from(pathGroupMap.values());

    const validParentGroupId = typeof parentGroupId === "string" && parentGroupId.length > 0 ? parentGroupId : undefined;
    const isAddingToExisting = !!validParentGroupId;
    // Grouped only when the trainer chose "As one group". An edit adds its new files
    // where it is — into the folder being edited, or straight into the group
    // being edited — never into a new group. (It used to wrap them in a new
    // group named after the folder or group, because the saved files counted.)
    const isGroupScenario = !editMode && !separate && (hasFolders || assignedFiles.length > 1);
    // When multiple files/folders are added to an existing group as a group, they
    // become a NEW sub-group instead of going straight into the parent group.
    const isSubGroupScenario = isAddingToExisting && isGroupScenario && !!capturedGroupName;
    const effectiveGroupId = isSubGroupScenario
      ? crypto.randomUUID()
      : (validParentGroupId ?? (isGroupScenario && capturedGroupName ? crypto.randomUUID() : undefined));

    // groupName resolution:
    //   - isSubGroupScenario: the user-typed name becomes the sub-group name.
    //   - isAddingToExisting (one file, or "Separately"): stamp the EXISTING
    //     group's name so the new files share the group's groupName.
    //   - new group scenario: use the user-typed name as the new group's name.
    //   - standalone (one file, or "Separately"): no groupName.
    const uploadOptions: UploadOptions = {
      showToStudent, allowDownload,
      createdAt: new Date().toISOString(),
      parentGroupId: effectiveGroupId,
      groupName: isSubGroupScenario
        ? capturedGroupName
        : (isAddingToExisting
          ? (parentGroupName || undefined)
          : (isGroupScenario ? (capturedGroupName || undefined) : undefined)),
      groupDescription: isSubGroupScenario
        ? (capturedDescription || undefined)
        : (isAddingToExisting || !isGroupScenario ? undefined : capturedDescription || undefined),
      outerGroupId: isSubGroupScenario ? validParentGroupId : undefined,
    };

    // The name the page gets with each upload. A folder edit sends the folder's
    // OLD name while things go up — the page renames the folder with this name,
    // and renaming first left the uploads aiming at a folder that was gone — and
    // the new name follows in one last call below. Other edits send their name.
    // A new version of another type takes the name without the old type:
    // "notes.pdf" replaced by a .pptx becomes "notes.pptx", not "notes.pdf.pptx".
    const newVersion = singleFileEdit ? capturedFileGroups[0]?.files[0] : undefined;
    const fileEditName = newVersion && extIn(newVersion.name).toLowerCase() !== editTail.toLowerCase() ? typedBase : editedName;
    const editName = singleFileEdit ? fileEditName : editKind ? editedName : (hasFolders ? "" : capturedGroupName);
    const uploadNameArg = editMode
      ? (editKind === "folder" ? (initialFileName ?? fileName).trim() : editName)
      : (hasFolders ? "" : capturedGroupName);

    const totalTasks = capturedFolderPaths.length + capturedFileGroups.length;
    let completedTasks = 0;
    const finishTask = (label: string) => {
      completedTasks++;
      setUploadProgress(totalTasks > 0 ? Math.min(Math.round((completedTasks / totalTasks) * 100), 99) : 99);
      setProgressStep(label);
    };

    for (const relPath of capturedFolderPaths) {
      const fn = relPath[relPath.length - 1];
      setProgressStep(`Creating "${fn}"…`);
      const isTop = relPath.length === 1;
      await onCreateFolder(fn, [...capturedBasePath, ...relPath.slice(0, -1)], {
        createdAt: uploadOptions.createdAt,
        parentGroupId: isTop ? effectiveGroupId : undefined,
        groupName: isTop ? uploadOptions.groupName : undefined,
        groupDescription: isTop ? uploadOptions.groupDescription : undefined,
      });
      finishTask(`"${fn}" created`);
    }

    for (const { path, files } of capturedFileGroups) {
      const label = files.length === 1 ? `Uploading "${files[0].name}"…` : `Uploading ${files.length} files…`;
      setProgressStep(label);
      const filesAtRoot = path.length === 0;
      const perFileOpts: UploadOptions = {
        ...uploadOptions,
        parentGroupId: filesAtRoot ? uploadOptions.parentGroupId : undefined,
        groupName: filesAtRoot ? uploadOptions.groupName : undefined,
        groupDescription: filesAtRoot ? uploadOptions.groupDescription : undefined,
      };
      // The bar moves while the bytes go up, not only after each request.
      const before = completedTasks;
      const onRequestProgress = (pct: number) => setUploadProgress(
        Math.min(99, Math.round(((before + Math.max(0, Math.min(100, pct)) / 100) / Math.max(1, totalTasks)) * 100))
      );
      await onSubmit(files, uploadNameArg, capturedDescription,
        [...capturedBasePath, ...path], onRequestProgress, perFileOpts);
      finishTask(files.length === 1 ? `"${files[0].name}" uploaded` : `${files.length} files uploaded`);
    }

    // ── EDIT MODE: flush pending deletions even with no new files ────────────
    // The file-group loop above invokes the parent's onSubmit per uploaded
    // group, and the parent processes its pending-deletion queue on the FIRST
    // such call. When the user only adds new folders + deletes existing items
    // (no new files), capturedFileGroups is empty, so onSubmit would never run
    // and the deletion queue would be silently dropped on Save.
    //
    // The metadata-only branch above doesn't catch this case either — it only
    // fires when BOTH new files and new folders are absent. Adding a new
    // folder makes hasNewFolders=true and skips that branch.
    //
    // So: in edit mode, if we reached this point without ever calling
    // onSubmit, fire it once with an empty file array. The parent's deletion
    // queue gets flushed; nothing new is uploaded.
    // A renamed folder or group gets its new name here too, after its uploads.
    if (editMode && (capturedFileGroups.length === 0 || (holderEdit && nameChanged))) {
      setProgressStep("Saving changes…");
      await onSubmit(
        [],
        editName,
        capturedDescription,
        [...capturedBasePath],
        () => { },
        uploadOptions,
      );
    }

    setUploadProgress(100); setProgressStep("All done!"); setCreationDone(true);
    setTimeout(() => { setIsSubmitting(false); if (onSuccess) onSuccess(); else onClose(); }, 500);
    } catch (error) {
      setIsSubmitting(false);
      setCreationDone(false);
      setUploadProgress(0);
      say(`Not ${editMode ? "saved" : "uploaded"}: ${getUploadErrorMessage(error)}`);
    }
  };

  if (!isOpen) return null;

  /* ── Where it is saved ─────────────────────────────────────────────────── */
  // Course › … › element, then the target group, then the page's folders.
  // The last part is the window's own top level.
  const inGroup = typeof parentGroupId === "string" && parentGroupId.length > 0;
  const groupLabel = parentGroupName || "this group";
  const place = [
    ...(placeTrail ?? []),
    ...(parentGroupName || inGroup ? [groupLabel] : []),
    ...currentFolderPath,
  ].filter(Boolean);
  if (!place.length) place.push("Top level");

  const work = workText({ folders: newFolderCount, files: newFileCount });
  const title = editMode
    ? (isLink ? "Edit URL" : editKind === "file" ? "Edit file" : editKind === "folder" ? "Edit folder" : editKind === "group" ? "Edit group" : "Edit")
    : inGroup ? `Add files to ${groupLabel}` : "Upload files";
  const action = editMode ? "Save"
    : !newFileCount && newFolderCount ? `Create ${plural(newFolderCount, "folder")}`
      : newFolderCount ? "Upload all"
        : newFileCount > 1 ? `Upload ${newFileCount} files` : "Upload";

  const going = editMode ? "Saving…" : `Uploading ${work}…`;
  const cover = (
    <>
      {notice}
      {isSubmitting && (
        <SavingCover
          title={creationDone ? "Done" : going}
          text={creationDone ? "Closing…" : undefined}
          done={creationDone}
          steps={creationDone ? [] : [{ key: "all", label: progressStep === going ? "" : progressStep, pct: uploadProgress }]}
        />
      )}
    </>
  );
  const question = showCloseWarning && (
    <DiscardBox
      title={editMode ? "Close without saving?" : undefined}
      text={editMode ? "Your changes aren’t saved yet." : `${work} ${newFolderCount + newFileCount === 1 ? "isn’t" : "aren’t"} uploaded yet.`}
      discard={editMode ? "Don’t save" : undefined}
      save={action}
      onDiscard={() => { setShowCloseWarning(false); onClose(); }}
      onKeep={() => setShowCloseWarning(false)}
      onSave={() => { setShowCloseWarning(false); void handleSubmit(); }}
    />
  );
  const onEsc = () => {
    if (description.box) description.close();
    else if (showCloseWarning) setShowCloseWarning(false);
    else handleClose();
  };

  const settings = (
    <div>
      <Switch label="Show to students" checked={showToStudent} onChange={setShowToStudent} disabled={busy} />
      {!isLink && <Switch label="Allow download" checked={allowDownload} onChange={setAllowDownload} disabled={busy} />}
    </div>
  );
  const onName = (v: string) => {
    if (nameError) setNameError("");
    if (oneNew) setAssignedFiles(prev => prev.map(af => (af.id === oneNew.id ? { ...af, displayName: v + oneNewExt } : af)));
    else setFileName(v);
  };

  /* ── One file, or one link ─────────────────────────────────────────────── */
  if (singleFileEdit) {
    const saved = assignedFiles.find(af => af.isExisting);
    const newer = assignedFiles.find(af => !af.isExisting);
    const extOf = (af: AssignedFile) => (af.isExisting ? typeTail(af.displayName).slice(1).toLowerCase() : getFileExt(af.file.name));
    const about = (af: AssignedFile) =>
      [kindOf(extOf(af))?.type ?? (extOf(af).toUpperCase() || "File"), af.file.size ? fmtSize(af.file.size) : ""].filter(Boolean).join(" · ");
    return (
      <>
        <style>{CSS}</style>
        <SmallWindow
          title={title}
          place={place}
          kind={isLink ? "url" : "file"}
          picture={isLink ? <LinkGlyph width={27} /> : <FileGlyph ext={saved && extOf(saved)} width={21} />}
          busy={busy}
          box={description.box || question}
          onFiles={isLink ? undefined : addFiles}
          onEsc={onEsc}
          onClose={handleClose}
          onSubmit={() => { if (editChanged) void handleSubmit(); }}
          over={cover}
          foot={
            <>
              <button data-modal-dismiss type="button" className="rw-btn" disabled={busy} onClick={handleClose}>Cancel</button>
              <button type="submit" className="rw-btn rw-primary" disabled={!editChanged || busy}>Save</button>
            </>
          }
        >
          {isLink ? linkUrl && <p className="fum-link"><LinkGlyph width={18} /> {linkUrl}</p> : (
            <ul className="rw-files">
              {saved && (
                <li className={newer ? "rw-old" : undefined}>
                  <span className="rw-pic"><FileGlyph ext={extOf(saved)} width={24} /></span>
                  <span className="rw-what"><b title={saved.displayName}>{saved.displayName}</b><small>{newer ? "Replaced when you save" : about(saved)}</small></span>
                  {!newer && allowedRules.chips.length > 0 && (
                    <button type="button" className="rw-tool" disabled={busy} onClick={() => versionRef.current?.click()}><FileUp size={16} /> New version</button>
                  )}
                </li>
              )}
              {newer && (
                <li>
                  <span className="rw-pic"><FileGlyph ext={extOf(newer)} width={24} /></span>
                  <span className="rw-what"><b title={newer.file.name}>{newer.file.name}</b><small>{about(newer)}</small></span>
                  <span className="rw-new">New version</span>
                  <button type="button" className="rw-x" aria-label="Keep the saved file" title="Keep the saved file" disabled={busy} onClick={() => setAssignedFiles(prev => prev.filter(af => af.isExisting))}><X size={16} /></button>
                </li>
              )}
            </ul>
          )}
          <input
            ref={versionRef}
            type="file"
            hidden
            accept={allowedRules.accept}
            onChange={e => { void addFiles(Array.from(e.target.files || [])); e.target.value = ""; }}
          />
          <TextField
            label="Name"
            inputRef={nameInputRef}
            value={fileName}
            tail={newer ? realExt(newer.file.name) : editTail}
            error={nameError}
            disabled={busy}
            onChange={onName}
          />
          <Description value={fileDescription} onWrite={description.write} disabled={busy} />
          {settings}
        </SmallWindow>
      </>
    );
  }

  /* ── The list ──────────────────────────────────────────────────────────── */
  // Folders first, then files; in both, what was added comes before what is saved.
  const holds = (path: string[]): { direct: number; deep: number } => {
    const folders = getFoldersAtPath(sessionFolders, path);
    const at = path.join("/");
    const direct = folders.length + assignedFiles.filter(af => af.targetPath.join("/") === at).length;
    return { direct, deep: folders.reduce((n, f) => n + holds([...path, f.name]).deep, direct) };
  };
  const newFirst = (a: { isExisting?: boolean }, b: { isExisting?: boolean }) => Number(!!a.isExisting) - Number(!!b.isExisting);
  const here = selectedFolderPath.join("/");
  const items: WindowItem[] = [
    ...[...getFoldersAtPath(sessionFolders, selectedFolderPath)].sort(newFirst).map((f): WindowItem => {
      const { direct, deep } = holds([...selectedFolderPath, f.name]);
      return {
        key: `folder:${[...selectedFolderPath, f.name].join("/")}`, kind: "folder", name: f.name, tail: "",
        size: inside(direct), deep, open: () => setSelectedFolderPath(prev => [...prev, f.name]),
        // A saved one is renamed on the page; here only new ones.
        mine: !f.isExisting, fixed: f.isExisting, tag: editMode && !f.isExisting ? "New" : undefined,
      };
    }),
    ...assignedFiles.filter(af => af.targetPath.join("/") === here).sort(newFirst).map((af): WindowItem => {
      const name = withoutExt(af.displayName, af.isExisting ? typeTail(af.displayName) : realExt(af.file.name));
      const tail = af.displayName.slice(name.length);
      return {
        key: af.id, kind: "file", name, tail, ext: tail.slice(1).toLowerCase(), link: af.link,
        size: af.file.size ? fmtSize(af.file.size) : "", deep: 0,
        mine: !af.isExisting, fixed: af.isExisting, tag: editMode && !af.isExisting ? "New" : undefined,
      };
    }),
  ];

  /* ── The details ───────────────────────────────────────────────────────── */
  const choice = (value: Arrange, label: string, text: string, picture: React.ReactNode) => (
    <button type="button" role="radio" aria-checked={arrange === value} disabled={busy} onClick={() => pickArrange(value)}>
      <span className="fum-art" aria-hidden="true">{picture}</span>
      <b>{label}</b>
      <small>{text}</small>
    </button>
  );
  // The first two things added, next to each other as students would see them.
  const sideBySide = [
    ...sessionFolders.slice(0, 2).map(f => <FolderGlyph key={`folder:${f.name}`} full width={40} />),
    ...assignedFiles.slice(0, 2).map(af => <FileGlyph key={af.id} ext={getFileExt(af.file.name)} width={28} />),
  ].slice(0, 2);

  const details = hasWork && (
    <>
      {several && (
        <div ref={arrangeRef}>
          <span className="rw-label" id="fum-arrange">How should students see them?</span>
          <div className={`fum-choice${arrangeError ? " fum-ask" : ""}`} role="radiogroup" aria-labelledby="fum-arrange">
            {choice("group", inGroup ? "As a new group" : "As one group", "Kept together", <FolderGlyph group full width={46} />)}
            {choice("separate", "Separately", "Each on its own", sideBySide)}
          </div>
          {arrangeError && <p className="rw-why" role="alert">Choose one of these to upload.</p>}
        </div>
      )}
      {(editMode || oneNew || arrange === "group") && (
        <TextField
          label={editKind === "folder" ? "Folder name" : editKind === "group" || several ? "Group name" : "Name"}
          inputRef={nameInputRef}
          value={oneNew ? oneNewName : fileName}
          tail={oneNewExt}
          error={nameError}
          disabled={busy}
          onChange={onName}
          onEnter={() => { void handleSubmit(); }}
        />
      )}
      {!holderEdit && (!several || arrange) && (
        <div>
          <Description value={fileDescription} onWrite={description.write} disabled={busy} />
          {separate && said(fileDescription) && <p className="rw-hint">It goes with each file.</p>}
        </div>
      )}
      {(!holderEdit || newFileCount > 0) && (
        <>
          <hr className="rw-rule" />
          <div>
            {holderEdit && <span className="rw-label">For the new files</span>}
            {settings}
          </div>
        </>
      )}
    </>
  );

  const toDelete = removedSaved ? `${plural(removedSaved, "item")} to delete` : "";
  const note = editMode
    ? (editChanged ? [work && `${work} to add`, toDelete].filter(Boolean).join(", ") || "Not saved yet" : "")
    : work && `${work} not uploaded yet`;

  return (
    <>
      <style>{CSS}</style>
      <FileManagerWindow
        title={title}
        place={place}
        items={items}
        folder={here || "top"}
        crumbs={[{ name: place[place.length - 1], title: place.join(" › ") }, ...selectedFolderPath.map(name => ({ name }))]}
        onGoTo={level => setSelectedFolderPath(prev => prev.slice(0, level))}
        viewKey="lms_upload_files_view"
        first="files"
        accept={allowedRules.accept}
        types={allowedRules.chips}
        onAddFiles={addFiles}
        onAddFolder={name => addFolderToSession(name, selectedFolderPath)}
        onRename={(x, name) => {
          if (x.kind === "folder") renameFolderAtPath(selectedFolderPath, x.name, name);
          else setAssignedFiles(prev => prev.map(af => (af.id === x.key ? { ...af, displayName: name + x.tail } : af)));
          return "";
        }}
        onDelete={xs => { removeItems(xs); return ""; }}
        deleteText={xs => alsoDeleted(xs) + (xs.some(x => !x.mine)
          ? "This happens when you press Save."
          : `${xs.length === 1 ? "It isn’t" : "They aren’t"} uploaded yet.`)}
        emptyPicture={<Fan types={allowedTypes ?? LEGACY_ALLOWED_TYPES} />}
        details={details}
        saving={busy}
        over={cover}
        box={description.box || question}
        onEsc={onEsc}
        onClose={handleClose}
        foot={
          <>
            {note && <span className="rw-note"><i className="rw-dot" /> {note}</span>}
            <button data-modal-dismiss type="button" className="rw-btn" onClick={handleClose} disabled={busy}>{note ? "Cancel" : "Close"}</button>
            <button type="button" className="rw-btn rw-primary" onClick={() => { void handleSubmit(); }} disabled={busy || (editMode ? !editChanged : !hasWork)}>{action}</button>
          </>
        }
      />
    </>
  );
};
