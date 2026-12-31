// A React question's project: which files it starts with, which of them are
// fixed, and how it is kept on the question.
//
// The question itself says it is a React question:
//   starterCode = { framework: 'react', html: '', css: '', javascript: '', files: [{ path, content }], folders: [path] }
// (solutionCode has the same shape). HTML / CSS / JS questions have no
// `framework`, so they keep working exactly as before. The module's languages
// cannot decide this: ticking React on a module also changes the languages of
// the web exercises already made in it.

export interface ReactFile { path: string; content: string }
export interface ReactProject { files: ReactFile[]; folders: string[] }
export interface ReactCode extends ReactProject {
  framework: 'react';
  html: string;
  css: string;
  javascript: string;
}

export const REACT_HTML = '/index.html';
export const REACT_MAIN = '/src/main.jsx';
export const REACT_APP = '/src/App.jsx';

/** React cannot start without these two, so nobody can delete, rename or move them. */
export const LOCKED_FILES: readonly string[] = [REACT_HTML, REACT_MAIN];
export const LOCKED_MESSAGE = 'This is a main file. React needs it to run, so it stays as it is.';

export const isLockedFile = (path?: string) => LOCKED_FILES.includes(cleanPath(path || ''));
/** A folder that holds a main file (src) stays too. */
export const isLockedFolder = (path?: string) => {
  const p = cleanPath(path || '');
  return LOCKED_FILES.some((f) => f.startsWith(p === '/' ? '/' : `${p}/`));
};

const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>My React App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`;

const MAIN_JSX = `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
`;

const APP_JSX = `import { useState } from 'react';
import './App.css';

function App() {
  const [count, setCount] = useState(0);

  return (
    <div className="app">
      <h1>Hello React</h1>
      <button onClick={() => setCount(count + 1)}>Count is {count}</button>
    </div>
  );
}

export default App;
`;

const APP_CSS = `.app {
  padding: 24px;
  text-align: center;
}

button {
  padding: 8px 16px;
  font-size: 16px;
  cursor: pointer;
}
`;

const INDEX_CSS = `body {
  margin: 0;
  font-family: system-ui, Arial, sans-serif;
}
`;

export const defaultReactFiles = (): ReactFile[] => [
  { path: REACT_HTML, content: INDEX_HTML },
  { path: REACT_APP, content: APP_JSX },
  { path: '/src/App.css', content: APP_CSS },
  { path: REACT_MAIN, content: MAIN_JSX },
  { path: '/src/index.css', content: INDEX_CSS },
];

/** "src//components/Card.jsx" → "/src/components/Card.jsx" */
export const cleanPath = (path: string): string =>
  `/${String(path || '').replace(/\\/g, '/').split('/').filter((s) => s && s !== '.').join('/')}`;
export const fileName = (path: string) => path.split('/').pop() || '';
export const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';

/** The folders of a project: the ones its files are in, and the empty ones. */
export const foldersOf = (project: ReactProject): string[] => {
  const all = new Set<string>();
  const add = (folder: string) => {
    let p = folder;
    while (p && p !== '/') { all.add(p); p = folderOf(p); }
  };
  project.files.forEach((f) => add(folderOf(f.path)));
  project.folders.forEach((f) => add(cleanPath(f)));
  return [...all].sort();
};

/** Files from anywhere (question, submission) as a complete project: the main files are always there. */
export const normalizeReactProject = (value: any): ReactProject => {
  const list: any[] = Array.isArray(value?.files) ? value.files : [];
  const files = new Map<string, ReactFile>();
  list.forEach((f) => {
    const path = cleanPath(f?.path || f?.filename || '');
    if (path !== '/') files.set(path, { path, content: typeof f?.content === 'string' ? f.content : '' });
  });
  if (files.size === 0) return { files: defaultReactFiles(), folders: [] };
  defaultReactFiles().forEach((f) => { if (isLockedFile(f.path) && !files.has(f.path)) files.set(f.path, f); });
  const folders = (Array.isArray(value?.folders) ? value.folders : [])
    .map((f: any) => cleanPath(typeof f === 'string' ? f : f?.path || ''))
    .filter((f: string) => f !== '/');
  return { files: [...files.values()], folders: [...new Set<string>(folders)] };
};

export const toReactCode = (project: ReactProject): ReactCode => {
  const used = new Set(foldersOf({ files: project.files, folders: [] }));
  return {
    framework: 'react', html: '', css: '', javascript: '',
    files: project.files.map((f) => ({ path: f.path, content: f.content })),
    folders: project.folders.filter((f) => !used.has(f)),
  };
};

export const isReactCode = (code: any): boolean => code?.framework === 'react';

/**
 * Is this a React question? Its own mark decides. A question without any
 * starting code in an exercise where React is the only web skill counts too:
 * there is nothing else it could be written in.
 */
export const isReactQuestion = (question: any, languages?: unknown): boolean => {
  if (!question) return false;
  const s = question.starterCode;
  if (isReactCode(s)) return true;
  if (s && (typeof s === 'string' ? s.trim() : s.html || s.css || s.javascript)) return false;
  return isReactOnly(languages);
};

const list = (languages: unknown) =>
  (Array.isArray(languages) ? languages : []).map((l) => String(l).toLowerCase().trim()).filter(Boolean);
export const hasReact = (languages: unknown) => list(languages).includes('react');
/** React is ticked and plain HTML / CSS / JavaScript is not. */
export const isReactOnly = (languages: unknown) =>
  hasReact(languages) && !list(languages).some((l) => ['html', 'css', 'javascript', 'js', 'typescript', 'ts', 'bootstrap'].includes(l));

/** Submitted files that are a React project (the review page has only the files). */
export const looksLikeReactFiles = (files: any[] | undefined): boolean =>
  !!files?.some((f) => {
    const p = cleanPath(f?.path || f?.filename || '');
    return p === REACT_MAIN || fileName(p) === 'main.jsx';
  });

/** File types a React project can hold. */
export const REACT_EXTENSIONS = ['jsx', 'js', 'css', 'json', 'html', 'svg', 'md', 'txt'];
export const checkReactFileName = (name: string): string | null => {
  const n = (name || '').trim();
  if (!n) return 'Please enter a file name.';
  if (/[\\/:*?"<>|]/.test(n)) return 'A file name cannot have / \\ : * ? " < > | in it.';
  const ext = n.includes('.') ? n.split('.').pop()!.toLowerCase() : '';
  if (!ext) return 'Add an ending to the file name, for example Header.jsx or helper.js.';
  if (ext === 'ts' || ext === 'tsx') return 'TypeScript is not supported here. Use .jsx or .js.';
  if (!REACT_EXTENSIONS.includes(ext)) return `.${ext} files cannot be used here. Use .jsx, .js, .css or .json.`;
  return null;
};

export type EditorLanguage = 'html' | 'css' | 'javascript' | 'json' | 'text' | 'markdown' | 'xml';
export const languageOf = (name: string): EditorLanguage => {
  switch (name.split('.').pop()?.toLowerCase()) {
    case 'html': case 'htm': return 'html';
    case 'css': return 'css';
    case 'js': case 'jsx': case 'javascript': return 'javascript';
    case 'json': return 'json';
    case 'md': case 'markdown': return 'markdown';
    case 'xml': case 'svg': return 'xml';
    default: return 'text';
  }
};

/** What a new file starts with. */
export const newReactFile = (name: string): string => {
  const base = name.replace(/\.[^.]+$/, '');
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'jsx') {
    const words = base.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
    const joined = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('');
    const component = /^[A-Za-z]/.test(joined) ? joined : 'Component';
    return `function ${component}() {\n  return (\n    <div>\n      <h2>${component}</h2>\n    </div>\n  );\n}\n\nexport default ${component};\n`;
  }
  if (ext === 'json') return '{\n}\n';
  if (ext === 'css') return `/* ${name} */\n`;
  if (ext === 'js') return `// ${name}\n`;
  return '';
};
