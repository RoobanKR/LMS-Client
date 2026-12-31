// Babel's and React's messages in plain words, for people learning React.

type Words = { title: string; help?: string; detail?: string };

const clean = (message: string) => message
  .replace(/^\/[^:]*:\s*/, '')          // "/src/App.jsx: …"
  .replace(/\s*\(\d+:\d+\)[\s\S]*$/, '') // "(5:10)" and the code after it
  .trim();

const VOID_TAGS = ['img', 'input', 'br', 'hr', 'meta', 'link', 'source', 'area', 'col', 'wbr'];

/** The first tag that is left open. Babel only says where it noticed, which is often the end of the file. */
export function openTag(code: string): { tag: string; line: number } | null {
  const open: { tag: string; line: number }[] = [];
  let line = 1;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '\n') { line++; continue; }
    // "i<n" is a comparison, not a tag.
    if (c !== '<' || (open.length === 0 && /[\w)\]]/.test(code[i - 1] || ''))) continue;
    const name = /^<(\/?)([A-Za-z][\w.]*|(?=>))/.exec(code.slice(i, i + 80));
    if (!name) continue;
    const at = line;
    let depth = 0, quote = '', j = i + name[0].length;
    for (; j < code.length; j++) {
      const d = code[j];
      if (d === '\n') line++;
      if (quote) { if (d === quote) quote = ''; } else if (d === '"' || d === "'" || d === '`') quote = d;
      else if (d === '{') depth++;
      else if (d === '}') depth--;
      else if (d === '>' && depth === 0) break;
    }
    if (j >= code.length) return null;
    if (name[1]) {
      const last = open.pop();
      if (!last) return null;
      if (last.tag !== name[2]) return last;
    } else if (code[j - 1] !== '/') {
      if (VOID_TAGS.includes(name[2])) return { tag: name[2], line: at };
      open.push({ tag: name[2], line: at });
    }
    i = j;
  }
  return open.pop() || null;
}

/** A typing mistake: the file could not be read. */
export function explainSyntax(error: any, code = ''): Words & { line?: number } {
  const detail = clean(String(error?.message || error));
  const say = (title: string, help?: string): Words => ({ title, help, detail });
  let m: RegExpExecArray | null;
  if (/Unterminated JSX contents|JSX closing tag|closing tag for JSX fragment/i.test(detail)) {
    const left = openTag(code);
    if (left) {
      return {
        ...say(`The tag <${left.tag}> is not closed.`, VOID_TAGS.includes(left.tag) ? `Write it with a slash at the end: <${left.tag} … />` : `Add </${left.tag}> where it ends, or check that the closing name is the same.`),
        line: left.line,
      };
    }
  }
  if (/Adjacent JSX elements/i.test(detail)) return say('A component can return only one outer tag.', 'Put everything inside one tag, for example <div> … </div> or <> … </>.');
  if ((m = /Expected corresponding JSX closing tag for <([^>]*)>/i.exec(detail))) return say(`The tag <${m[1]}> is not closed properly.`, `Add </${m[1]}> in the right place, or check that the opening and closing names match.`);
  if (/Expected corresponding closing tag for JSX fragment/i.test(detail)) return say('The <> tag is not closed.', 'Add </> at the end.');
  if (/Unterminated JSX contents/i.test(detail)) return say('A tag is not closed.', 'Every opening tag needs a closing tag. Tags like <img> and <input> end with /> .');
  if (/Unterminated string/i.test(detail)) return say('A text is not closed.', 'Add the missing quote (\' or ") at the end of the text.');
  if (/Unterminated template/i.test(detail)) return say('A text with ` ` is not closed.', 'Add the missing ` at the end.');
  if (/Unterminated comment/i.test(detail)) return say('A comment is not closed.', 'Add */ at the end of the comment.');
  if ((m = /Identifier '([^']+)' has already been declared/.exec(detail))) return say(`The name "${m[1]}" is used twice.`, 'Give one of them a different name, or remove one.');
  if ((m = /`?([^`]+)`? has already been exported/i.exec(detail))) return say(`"${m[1]}" is exported twice.`, 'Keep only one export. A file can have one "export default".');
  if (/Only one default export/i.test(detail)) return say('This file has two default exports.', 'Keep only one "export default".');
  if (/'return' outside of function/i.test(detail)) return say('"return" is outside a function.', 'Check the { } brackets of your component: one may be closed too early.');
  if (/'import' and 'export' may only appear at the top level/i.test(detail)) return say('"import" or "export" is inside a function.', 'A closing } may be missing above this line.');
  if (/JSX attributes must only be assigned a non-empty expression/i.test(detail)) return say('A { } in a tag is empty.', 'Put a value inside the { }.');
  if (/JSX value should be either an expression or a quoted JSX text/i.test(detail)) return say('A value in the tag needs quotes or { }.', 'Write name="text" for text, or name={value} for JavaScript.');
  if (/await' is only allowed|'await' is only allowed/i.test(detail)) return say('"await" needs an async function.', 'Write "async" before the function.');
  if (/Missing initializer in const/i.test(detail)) return say('A const needs a value.', 'Write const name = value;');
  if (/Unexpected reserved word|Unexpected keyword/i.test(detail)) return say('A JavaScript word is used in the wrong place.', 'Check this line, and the line above it, for a missing bracket or comma.');
  if (/Missing semicolon|Unexpected token|Expected|Unexpected/i.test(detail)) return say('There is a typing mistake here.', 'Check this line and the one above it for a missing or extra bracket, quote, comma or tag.');
  return say('There is a mistake in this file.');
}

const HOOKS = /^use[A-Z]/;
const REACT_NAMES = ['Fragment', 'StrictMode', 'Suspense', 'createContext', 'memo', 'forwardRef', 'lazy', 'Component', 'Children', 'cloneElement', 'createRef', 'startTransition'];

/** A mistake that shows only when the app runs. */
export function explainRuntime(name: string, message: string, exportsOfReact: string[] = []): Words {
  const detail = message.startsWith(name) ? message : `${name}: ${message}`;
  const say = (title: string, help?: string): Words => ({ title, help, detail });
  let m: RegExpExecArray | null;
  if ((m = /LMS_LOOP:(\d+)/.exec(message))) return { title: 'This loop never ends.', help: 'It was stopped after 3 seconds. Check the condition of the loop: it must become false at some point.' };
  if (/LMS_RENDER/.test(message)) return { title: 'The app keeps drawing itself without end.', help: 'A component may be using itself inside its own return. Remove it.' };
  if ((m = /^(?:Can't find variable: )?([\w$]+)(?: is not defined)?$/.exec(message)) && /not defined|Can't find variable/.test(message)) {
    const n = m[1];
    if (HOOKS.test(n) && exportsOfReact.includes(n)) return say(`"${n}" is not imported.`, `Add at the top: import { ${n} } from 'react';`);
    if (REACT_NAMES.includes(n)) return say(`"${n}" is not imported.`, `Add at the top: import { ${n} } from 'react';`);
    if (n === 'React') return say('"React" is not imported.', "Add at the top: import React from 'react';");
    if (/^[A-Z]/.test(n)) return say(`"${n}" is not known in this file.`, `Import it at the top, for example: import ${n} from './${n}'; or check the spelling.`);
    return say(`"${n}" is not known here.`, 'Create it first (const, let or a function), pass it as a prop, or check the spelling.');
  }
  if (/Element type is invalid/i.test(message)) return say('A component used in a tag does not exist.', 'Check how it is imported and exported: "export default Card" goes with import Card, and "export function Card" goes with import { Card }.');
  if (/Too many re-renders/i.test(message)) return say('The component keeps drawing itself without end.', 'State is changed while drawing. In a button write onClick={() => setCount(count + 1)}, not onClick={setCount(count + 1)}.');
  if (/Maximum update depth exceeded/i.test(message)) return say('State keeps changing without end.', 'A useEffect changes a value that starts the same useEffect again. Check its [ ] list.');
  if (/Objects are not valid as a React child/i.test(message)) return say('An object cannot be shown as text.', 'Show one of its values, for example {user.name}, not {user}.');
  if (/Invalid hook call|Cannot read properties of null \(reading 'use[A-Z]/i.test(message)) return say('A hook is used in the wrong place.', 'Call useState and other hooks only at the top of a component, not outside it and not in a normal function.');
  if (/Rendered (more|fewer) hooks/i.test(message)) return say('Hooks must run in the same order every time.', 'Do not put useState or useEffect inside an if, a loop, or after an early return.');
  if (/Target container is not a DOM element/i.test(message)) return say('React has no place to show the app.', 'index.html needs <div id="root"></div>.');
  if (/void element tag/i.test(message)) return say('This tag cannot have anything inside it.', 'Tags like <img>, <input> and <br> end with /> .');
  if (/The `style` prop expects/i.test(message)) return say('"style" needs an object.', "Write style={{ color: 'red' }}, not style=\"color: red\".");
  if ((m = /Expected `([^`]+)` listener to be a function/i.exec(message))) return say(`"${m[1]}" needs a function.`, `Write ${m[1]}={handleClick} or ${m[1]}={() => …}.`);
  if (/Assignment to constant variable|assign to read.?only|invalid assignment to const/i.test(message)) return say('A const value cannot be changed.', 'Use let, or for state use its set function.');
  if ((m = /Cannot read properties of (undefined|null) \(reading '([^']+)'\)/.exec(message))) return say(`The value before ".${m[2]}" is empty (${m[1]}).`, m[2] === 'map' ? 'Start the list with [] : useState([]), and check the prop name.' : 'Check the prop or state name, or use ?. for a value that comes later.');
  if ((m = /^(.+?) is not a function/.exec(message))) return say(`"${m[1]}" is not a function.`, m[1].endsWith('.map') ? '.map works only on a list [ ].' : 'Check the name, and that it is passed or imported correctly.');
  if ((m = /^(.+?) is not iterable/.exec(message))) return say(`"${m[1]}" is not a list.`, 'useState gives a list of two: const [value, setValue] = useState(…).');
  if (/Maximum call stack|too much recursion/i.test(message)) return say('A function keeps calling itself without end.', 'Give it a condition to stop.');
  if ((m = /Cannot access '([^']+)' before initialization/.exec(message))) return say(`"${m[1]}" is used before it is created.`, 'Move the line that creates it higher up.');
  return say('The app stopped with an error.');
}
