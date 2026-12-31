// Turns a React project into one page for the preview's iframe: Babel changes
// the JSX in the student's own browser, imports are checked and explained in
// plain words, and React itself comes from public/react-runtime. Nothing runs
// on the server.

import { cleanPath, fileName, folderOf, REACT_HTML, REACT_MAIN, type ReactFile } from './reactProject';
import { explainSyntax } from './reactErrors';
import { runtimeSource } from './reactRuntime';

export interface ReactProblem {
  title: string;        // what is wrong, in plain words
  help?: string;        // what to do about it
  detail?: string;      // the original message
  file?: string;
  line?: number;
  column?: number;
}
export type CompileResult = { ok: true; srcDoc: string } | { ok: false; problem: ReactProblem };

// ── The two ready-made files, loaded once and only for React ────────────────
interface Runtime { babel: any; reactCode: string; packages: Record<string, string[]>; reactVersion: string }
let loading: Promise<Runtime> | null = null;

const readText = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
};
const addScript = (url: string) => new Promise<void>((done, fail) => {
  const s = document.createElement('script');
  s.src = url;
  s.onload = () => done();
  s.onerror = () => { s.remove(); fail(new Error(`${url} did not load`)); };
  document.head.appendChild(s);
});

export function loadReactRuntime(): Promise<Runtime> {
  if (!loading) {
    loading = (async () => {
      const w = window as any;
      const [reactCode] = await Promise.all([
        readText('/react-runtime/react.js'),
        w.__lmsBabel ? null : addScript('/react-runtime/babel.js'),
      ]);
      const info = JSON.parse(/\/\*lms-react (.*?)\*\/\n/.exec(reactCode)?.[1] || '{}');
      if (!w.__lmsBabel || !info.packages) throw new Error('React files are incomplete');
      return { babel: w.__lmsBabel, reactCode, packages: info.packages, reactVersion: info.react };
    })();
    // A failed download (network) is tried again next time.
    loading.catch(() => { loading = null; });
  }
  return loading;
}

// ── One file ────────────────────────────────────────────────────────────────
interface ImportUse { source: string; names: string[]; line: number; column: number }
interface Compiled { code: string; imports: ImportUse[]; exports: Set<string>; reexports: string[] }

class ProblemError extends Error {
  constructor(public problem: ReactProblem) { super(problem.title); }
}

// Collects imports and exports, so that a wrong one is reported on its own line.
const collect = (out: { imports: ImportUse[]; exports: Set<string>; reexports: string[] }) => ({ types: t }: any) => {
  const at = (node: any) => ({ line: node.loc?.start.line || 1, column: (node.loc?.start.column || 0) + 1 });
  const nameOf = (n: any) => (t.isIdentifier(n) ? n.name : n.value);
  return {
    visitor: {
      // Before the other plugins rewrite the file.
      Program: {
        enter(program: any) {
          program.traverse({
            ImportDeclaration(p: any) {
              out.imports.push({
                source: p.node.source.value, ...at(p.node),
                names: p.node.specifiers.map((s: any) =>
                  t.isImportDefaultSpecifier(s) ? 'default' : t.isImportSpecifier(s) ? nameOf(s.imported) : '*'),
              });
            },
            ExportNamedDeclaration(p: any) {
              const { declaration, specifiers, source } = p.node;
              if (declaration) Object.keys(t.getBindingIdentifiers(declaration, false, true)).forEach((n) => out.exports.add(n));
              specifiers.forEach((s: any) => out.exports.add(nameOf(s.exported)));
              if (source) out.imports.push({ source: source.value, ...at(p.node), names: specifiers.filter((s: any) => s.local).map((s: any) => nameOf(s.local)) });
            },
            ExportDefaultDeclaration() { out.exports.add('default'); },
            ExportAllDeclaration(p: any) {
              out.imports.push({ source: p.node.source.value, ...at(p.node), names: [] });
              out.reexports.push(p.node.source.value);
            },
            CallExpression(p: any) {
              const arg = p.node.arguments[0];
              if (t.isImport(p.node.callee) && t.isStringLiteral(arg)) out.imports.push({ source: arg.value, ...at(p.node), names: [] });
            },
            // import.meta exists only in modules; the preview runs plain scripts.
            MetaProperty(p: any) {
              if (p.node.meta.name === 'import') p.replaceWith(t.identifier('__importMeta'));
            },
          });
        },
      },
    },
  };
};

// Stops a loop that never ends, which would freeze the page. Loops that wait
// (await / yield) let the page breathe and are left alone.
const loopGuard = ({ types: t, template }: any) => {
  const check = template.statement(`if ((++N & 255) === 0 && Date.now() - T > 3000) __loopStop(LINE);`);
  const waits = (path: any) => {
    let found = false;
    path.traverse({
      Function(p: any) { p.skip(); },
      AwaitExpression(p: any) { found = true; p.stop(); },
      YieldExpression(p: any) { found = true; p.stop(); },
    });
    return found;
  };
  return {
    visitor: {
      'WhileStatement|DoWhileStatement|ForStatement'(path: any) {
        if (path.node.__guarded || !path.node.loc || waits(path)) return;
        path.node.__guarded = true;
        const N = path.scope.generateUidIdentifier('n');
        const T = path.scope.generateUidIdentifier('t');
        path.ensureBlock();
        path.get('body').unshiftContainer('body', check({ N, T, LINE: t.numericLiteral(path.node.loc.start.line) }));
        const holder = path.parentPath.isLabeledStatement() ? path.parentPath : path;
        holder.insertBefore(t.variableDeclaration('let', [
          t.variableDeclarator(N, t.numericLiteral(0)),
          t.variableDeclarator(T, t.callExpression(t.memberExpression(t.identifier('Date'), t.identifier('now')), [])),
        ]));
      },
    },
  };
};

const cache = new Map<string, { content: string; result: Compiled }>();
function compileFile(babel: any, file: ReactFile): Compiled {
  const kept = cache.get(file.path);
  if (kept && kept.content === file.content) return kept.result;
  const found = { imports: [] as ImportUse[], exports: new Set<string>(), reexports: [] as string[] };
  let code: string;
  try {
    code = babel.transform(file.content, {
      filename: file.path,
      babelrc: false, configFile: false, sourceType: 'module', comments: false, compact: false,
      // Same line numbers as the student's file, for error messages.
      retainLines: true,
      presets: [['react', { runtime: 'automatic', development: true }]],
      plugins: [collect(found), loopGuard, 'transform-dynamic-import', ['transform-modules-commonjs', { strictMode: true }]],
    }).code || '';
  } catch (e: any) {
    if (!e?.loc) throw new ProblemError({ title: 'This file could not be read.', detail: String(e?.message || e), file: file.path });
    throw new ProblemError({ line: e.loc.line, column: e.loc.column + 1, ...explainSyntax(e, file.content), file: file.path });
  }
  const result = { code, ...found };
  if (cache.size > 300) cache.clear();
  cache.set(file.path, { content: file.content, result });
  return result;
}

// ── CSS modules: Card.module.css → { title: '_title_x1y2z' } ────────────────
const shortHash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36).slice(0, 5);
};
export function cssModule(path: string, css: string): { css: string; names: Record<string, string> } {
  const names: Record<string, string> = {};
  const end = shortHash(path);
  const rename = (part: string) => (/^\s*@(?!media|supports|container|layer|scope)/.test(part) ? part
    : part.replace(/\.(-?[A-Za-z_][\w-]*)/g, (_, n: string) => `.${(names[n] = `_${n}_${end}`)}`));
  let out = '', part = '', i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const stop = css.indexOf('*/', i + 2);
      i = stop < 0 ? css.length : stop + 2;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === '\\' ? 2 : 1;
      part += css.slice(i, j + 1);
      i = j + 1;
    } else {
      // Only the text before "{" names classes; "0.5s" or "a.png" in a value does not.
      if (c === '{') { out += rename(part) + c; part = ''; }
      else if (c === ';' || c === '}') { out += part + c; part = ''; }
      else part += c;
      i++;
    }
  }
  return { css: out + part, names };
}

// ── The whole project ───────────────────────────────────────────────────────
type Module =
  | { type: 'js'; code: string; deps: Record<string, string> }
  | { type: 'css'; css: string; names?: Record<string, string> }
  | { type: 'json' | 'text'; value: string };

const TRY = ['', '.js', '.jsx', '.json', '/index.js', '/index.jsx'];

function resolvePath(from: string, source: string): string {
  const parts = source.startsWith('/') ? [] : folderOf(from).split('/').filter(Boolean);
  source.split('/').forEach((s) => { if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s); });
  return `/${parts.join('/')}`;
}
/** How `from` would import `to`: "./components/Header" */
function relative(from: string, to: string): string {
  const a = folderOf(from).split('/').filter(Boolean);
  const b = to.replace(/\.jsx?$/, '').split('/').filter(Boolean);
  while (a.length && b.length && a[0] === b[0]) { a.shift(); b.shift(); }
  return (a.length ? '../'.repeat(a.length) : './') + b.join('/');
}

export function compileReactProject(
  runtime: Runtime,
  allFiles: ReactFile[],
  options: { run: number; storage?: unknown; pageDialogs?: boolean },
): CompileResult {
  const files = new Map(allFiles.map((f) => { const path = cleanPath(f.path); return [path, { path, content: f.content || '' }]; }));
  const packages = Object.keys(runtime.packages);
  const shownPackages = packages.filter((p) => !p.includes('jsx-')).join(', ');
  const modules: Record<string, Module> = {};
  const compiled = new Map<string, Compiled>();

  const notFound = (from: string, use: ImportUse): ProblemError => {
    const place = { file: from, line: use.line, column: use.column, detail: `import … from '${use.source}'` };
    if (!/^[./]/.test(use.source)) {
      const own = [...files.keys()].find((p) => [fileName(p), fileName(p).replace(/\.[^.]+$/, '')].includes(use.source.split('/').pop()!));
      return new ProblemError(own
        ? { ...place, title: `"${use.source}" was not found.`, help: `To use your own file, write the path with ./ : '${relative(from, own)}'` }
        : { ...place, title: `The package "${use.source}" is not available here.`, help: `You can use: ${shownPackages}. For your own files, start the path with ./` });
    }
    const wanted = resolvePath(from, use.source);
    const paths = [...files.keys()];
    const sameLetters = paths.find((p) => TRY.some((t) => (wanted + t).toLowerCase() === p.toLowerCase()));
    if (sameLetters) {
      return new ProblemError({ ...place, title: `"${use.source}" was not found.`, help: `The file is named ${fileName(sameLetters)}. Capital and small letters must match.` });
    }
    const bare = fileName(wanted).replace(/\.[^.]+$/, '').toLowerCase();
    const elsewhere = paths.find((p) => fileName(p).replace(/\.[^.]+$/, '').toLowerCase() === bare);
    return new ProblemError({
      ...place, title: `"${use.source}" was not found.`,
      help: elsewhere ? `${fileName(elsewhere)} is in ${folderOf(elsewhere)}. Write '${relative(from, elsewhere)}'` : 'Create this file, or correct the path.',
    });
  };

  const exportsOf = (path: string, seen = new Set<string>()): Set<string> | null => {
    if (seen.has(path)) return new Set();
    seen.add(path);
    const c = compiled.get(path);
    if (!c) return null;
    const all = new Set(c.exports);
    for (const s of c.reexports) {
      const to = (modules[path] as any)?.deps?.[s];
      if (!to || !to.startsWith('/')) return null;
      const inner = exportsOf(to, seen);
      if (!inner) return null;
      inner.forEach((n) => { if (n !== 'default') all.add(n); });
    }
    return all;
  };

  const add = (path: string) => {
    if (modules[path]) return;
    const file = files.get(path)!;
    const ext = path.split('.').pop()!.toLowerCase();
    if (ext === 'css') {
      modules[path] = path.endsWith('.module.css') ? { type: 'css', ...cssModule(path, file.content) } : { type: 'css', css: file.content };
      return;
    }
    if (ext === 'json') {
      try { JSON.parse(file.content); } catch (e: any) {
        throw new ProblemError({ file: path, title: `${fileName(path)} is not correct JSON.`, help: 'Names and text need double quotes, and there is no comma after the last item.', detail: e.message });
      }
      modules[path] = { type: 'json', value: file.content };
      return;
    }
    if (ext === 'svg') { modules[path] = { type: 'text', value: `data:image/svg+xml;utf8,${encodeURIComponent(file.content)}` }; return; }
    if (ext !== 'js' && ext !== 'jsx') { modules[path] = { type: 'text', value: file.content }; return; }

    const c = compileFile(runtime.babel, file);
    compiled.set(path, c);
    const deps: Record<string, string> = {};
    modules[path] = { type: 'js', code: c.code, deps };
    for (const use of c.imports) {
      if (runtime.packages[use.source]) { deps[use.source] = use.source; continue; }
      const wanted = resolvePath(path, use.source);
      const hit = /^[./]/.test(use.source) ? TRY.map((t) => wanted + t).find((p) => files.has(p)) : undefined;
      if (!hit) throw notFound(path, use);
      deps[use.source] = hit;
      add(hit);
    }
  };

  const checkNames = () => {
    for (const [path, c] of compiled) {
      for (const use of c.imports) {
        const to = (modules[path] as any).deps[use.source] as string;
        const own = to.startsWith('/');
        const has = own ? exportsOf(to) : new Set(['default', ...runtime.packages[to]]);
        if (!has) continue;
        for (const name of use.names) {
          if (name === '*' || has.has(name)) continue;
          const place = { file: path, line: use.line, column: use.column, detail: `import … from '${use.source}'` };
          const from = own ? fileName(to) : `"${use.source}"`;
          if (name === 'default') {
            const other = [...has][0];
            throw new ProblemError({ ...place, title: `${from} has no default export.`, help: other ? `Add "export default ${other};" at the end of ${from}, or write import { ${other} } from '${use.source}'` : `Add "export default …;" at the end of ${from}.` });
          }
          throw new ProblemError({ ...place, title: `${from} does not export "${name}".`, help: has.has('default') && own ? `It has a default export. Write it without the brackets: import ${name} from '${use.source}'` : `Check the spelling${own ? `, or write "export" before ${name} in ${from}` : ''}.` });
        }
      }
    }
  };

  try {
    const html = files.get(REACT_HTML)?.content || '';
    const page = new DOMParser().parseFromString(html, 'text/html');
    const entries: string[] = [];
    page.querySelectorAll('script[src]').forEach((s) => {
      const src = s.getAttribute('src') || '';
      if (/^(https?:)?\/\//.test(src)) return;
      const path = resolvePath(REACT_HTML, src);
      if (!files.has(path)) {
        throw new ProblemError({ file: REACT_HTML, line: lineOf(html, src), title: `index.html loads "${src}", but there is no such file.`, help: `Use <script type="module" src="${REACT_MAIN}"></script>` });
      }
      entries.push(path);
      s.remove();
    });
    if (!entries.length) {
      throw new ProblemError({ file: REACT_HTML, title: 'index.html does not start the React app.', help: `Add this line before </body>: <script type="module" src="${REACT_MAIN}"></script>` });
    }
    page.querySelectorAll('link[href]').forEach((l) => {
      const href = l.getAttribute('href') || '';
      if (/^((https?:)?\/\/|data:)/.test(href)) return;
      const css = files.get(resolvePath(REACT_HTML, href));
      if (css && /stylesheet/i.test(l.getAttribute('rel') || '')) {
        const style = page.createElement('style');
        style.textContent = css.content;
        l.replaceWith(style);
      } else l.remove();
    });
    entries.forEach(add);
    checkNames();

    const head = page.createElement('script');
    head.textContent = '/*lms-runtime*/';
    page.head.prepend(head);
    const data = JSON.stringify({ run: options.run, modules, entries, storage: options.storage || {}, pageDialogs: !!options.pageDialogs })
      .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    const start = page.createElement('script');
    start.textContent = '/*lms-start*/';
    page.body.append(start);
    const srcDoc = `<!DOCTYPE html>\n${page.documentElement.outerHTML}`
      .replace('/*lms-runtime*/', () => `${runtime.reactCode}\n;(${runtimeSource})(${data});`)
      .replace('/*lms-start*/', () => '__lmsStart();');
    return { ok: true, srcDoc };
  } catch (e: any) {
    if (e instanceof ProblemError) return { ok: false, problem: e.problem };
    return { ok: false, problem: { title: 'The app could not be prepared.', detail: String(e?.message || e) } };
  }
}

const lineOf = (text: string, find: string) => {
  const at = text.indexOf(find);
  return at < 0 ? undefined : text.slice(0, at).split('\n').length;
};
