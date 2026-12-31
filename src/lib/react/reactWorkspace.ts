// A React project in the shape the student editors work with (files with an id
// and a language, folders with a parent), and back.

import {
  fileName, folderOf, foldersOf, languageOf, looksLikeReactFiles, normalizeReactProject, REACT_APP, REACT_HTML,
  type EditorLanguage, type ReactFile, type ReactProject,
} from './reactProject';

export interface WorkFile {
  id: string;
  filename: string;
  content: string;
  language: EditorLanguage;
  path: string;
  folderPath: string;
  isEntryPoint?: boolean;
  lastModified?: Date;
  size?: number;
  isDirty?: boolean;
}
export interface WorkFolder {
  id: string;
  name: string;
  path: string;
  parentPath: string;
  children: any[];
  folderChildren: any[];
  isOpen: boolean;
  depth: number;
}
export interface Workspace { files: WorkFile[]; folders: WorkFolder[]; activeFileId: string }

const fileId = (path: string) => `react-file-${path}`;

export const toWorkspace = (project: ReactProject): Workspace => ({
  files: project.files.map((f) => ({
    id: fileId(f.path), filename: fileName(f.path), content: f.content, language: languageOf(f.path),
    path: f.path, folderPath: folderOf(f.path), isEntryPoint: f.path === REACT_HTML, lastModified: new Date(), isDirty: false,
  })),
  folders: foldersOf(project).map((path) => ({
    id: `react-folder-${path}`, name: fileName(path), path, parentPath: folderOf(path),
    children: [], folderChildren: [], isOpen: true, depth: path.split('/').length - 2,
  })),
  activeFileId: fileId(project.files.some((f) => f.path === REACT_APP) ? REACT_APP : project.files[0].path),
});

/** What a student starts this question with. */
export const startingWorkspace = (question: any): Workspace => toWorkspace(normalizeReactProject(question?.starterCode));

/** Submitted (or saved) files as a workspace; null when they are not a React project. */
export const submittedWorkspace = (files?: any[] | null, folders?: any[] | null): Workspace | null => {
  if (!looksLikeReactFiles(files || [])) return null;
  // An emptied file is stored as one empty line.
  const list = files!.map((f) => ({ path: f.path || f.filename, content: f.content === '\n' ? '' : f.content }));
  return toWorkspace(normalizeReactProject({ files: list, folders: folders || [] }));
};

export const reactFilesOf = (files: { path?: string; filename?: string; content?: string }[]): ReactFile[] =>
  files.map((f) => ({ path: f.path || f.filename || '', content: f.content || '' }));

/** The same text for the same files: tells whether anything changed. */
export const workHash = (files: any[], folders: any[]): string => {
  const s = JSON.stringify([
    files.map((f) => [f.path || f.filename || '', f.content || '']).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    folders.map((f) => f.path || '').sort(),
  ]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}.${s.length}`;
};
