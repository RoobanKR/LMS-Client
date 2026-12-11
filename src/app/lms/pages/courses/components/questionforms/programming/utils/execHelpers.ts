// Execution-setup helpers for the Programming form.
// Extracted 2026-08-30 from ProgrammingQuestionForm.tsx.
//
// The Programming form's Execution Setup lets the teacher configure:
//   1. `executionType`      — 'function' or 'fullProgram'
//   2. `functionContract`   — the signature students code against in function mode
//   3. `startingExperience` — Blank / Generated / Custom starter
//
// These helpers own the language-idiomatic pieces of that flow: the type
// catalogue per language, the signature preview, the auto-generated starter,
// the conceptual driver preview, and the real wrapper prepended to a
// submission when the teacher hits "Try Function".
//
// Contract: every helper that touches a language MUST canonicalise via
// `normalizeExecLang()` first. The DB stores language as lowercase
// ('python' / 'javascript') while the UI selector uses the capitalised label
// ('Python') — mixing them silently returned empty strings before this was
// enforced (blank signature, blank starter).

import type { FunctionContract, FunctionParam, TC } from '../types';

// Language-aware type catalogue. The label matches the language idiom (Python
// "integer[]" vs Java "int[]"). Serialized as-is; the wrapper builders below
// map it to real syntax when they emit the driver.
export const EXEC_DATA_TYPES: Record<string, string[]> = {
  Python:     ['integer', 'decimal', 'boolean', 'string', 'integer[]', 'decimal[]', 'string[]', 'custom'],
  JavaScript: ['integer', 'decimal', 'boolean', 'string', 'integer[]', 'decimal[]', 'string[]', 'custom'],
  Java:       ['int', 'double', 'boolean', 'String', 'int[]', 'double[]', 'String[]', 'custom'],
  'C++':      ['int', 'double', 'bool', 'string', 'vector<int>', 'vector<double>', 'vector<string>', 'custom'],
  C:          ['int', 'double', '_Bool', 'char*', 'int*', 'double*', 'char**', 'custom'],
};

// Case/alias-tolerant language canonicaliser. Existing exercises store their
// selected language as lowercase 'python' / 'javascript' etc., while the UI
// selector uses the capitalised label ('Python') — everywhere execution-setup
// helpers compare against a language, they MUST route through this first, or
// they silently return empty strings (blank signature, blank starter).
export const normalizeExecLang = (lang: string): string => {
  const s = (lang || '').toString().trim().toLowerCase();
  if (s === 'python' || s === 'py' || s === 'python3') return 'Python';
  if (s === 'javascript' || s === 'js' || s === 'node' || s === 'nodejs' || s === 'typescript' || s === 'ts') return 'JavaScript';
  if (s === 'java') return 'Java';
  if (s === 'c++' || s === 'cpp' || s === 'cplusplus') return 'C++';
  if (s === 'c') return 'C';
  return lang || 'Python';
};

export const execDataTypesFor = (lang: string): string[] =>
  EXEC_DATA_TYPES[normalizeExecLang(lang)] || EXEC_DATA_TYPES.Python;

export const mkFunctionContract = (): FunctionContract => ({
  functionName: '',
  returnType: 'integer',
  params: [],
});

export const mkFunctionParam = (i: number = 0): FunctionParam => ({
  id: `fp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
  name: `p${i + 1}`,
  type: 'integer',
});

// Language-aware signature (single line) shown as a preview inside the contract.
export function execSignatureFor(lang: string, contract: FunctionContract): string {
  const L = normalizeExecLang(lang);
  const fname = contract.functionName || 'solve';
  const params = contract.params.map(p => ({ name: p.name || '?', type: p.type || 'string' }));
  if (L === 'Python')     return `def ${fname}(${params.map(p => `${p.name}: ${p.type}`).join(', ')}) -> ${contract.returnType}:`;
  if (L === 'JavaScript') return `function ${fname}(${params.map(p => `/* ${p.type} */ ${p.name}`).join(', ')}) /* -> ${contract.returnType} */ {`;
  if (L === 'Java')       return `public ${jType(contract.returnType)} ${fname}(${params.map(p => `${jType(p.type)} ${p.name}`).join(', ')}) {`;
  if (L === 'C++')        return `${cppType(contract.returnType)} ${fname}(${params.map(p => `${cppType(p.type)} ${p.name}`).join(', ')}) {`;
  if (L === 'C')          return `${cType(contract.returnType)} ${fname}(${params.map(p => `${cType(p.type)} ${p.name}`).join(', ')}) {`;
  return `def ${fname}(${params.map(p => `${p.name}: ${p.type}`).join(', ')}) -> ${contract.returnType}:`;
}

export function jType(t: string): string { return ({ integer:'int', decimal:'double', boolean:'boolean', string:'String', 'integer[]':'int[]', 'decimal[]':'double[]', 'string[]':'String[]', custom:'Object' } as any)[t] || t; }
export function cppType(t: string): string { return ({ integer:'int', decimal:'double', boolean:'bool', string:'std::string', 'integer[]':'std::vector<int>', 'decimal[]':'std::vector<double>', 'string[]':'std::vector<std::string>', custom:'auto' } as any)[t] || t; }
export function cType(t: string): string { return ({ integer:'int', decimal:'double', boolean:'int', string:'char*', 'integer[]':'int*', 'decimal[]':'double*', 'string[]':'char**' } as any)[t] || t; }

// Auto-generated starter skeleton (Generated Starter mode). Always safe —
// students see this as the initial editor content; it's never used to grade.
export function execGeneratedStarter(lang: string, contract: FunctionContract): string {
  const L = normalizeExecLang(lang);
  const sig = execSignatureFor(L, contract);
  if (L === 'Python')     return `${sig}\n    # Write your code here\n    pass`;
  if (L === 'JavaScript') return `${sig}\n  // Write your code here\n}`;
  if (L === 'Java')       return `class Solution {\n    ${sig}\n        // Write your code here\n        return ${jDefault(contract.returnType)};\n    }\n}`;
  if (L === 'C++')        return `${sig}\n    // Write your code here\n    return ${cppDefault(contract.returnType)};\n}`;
  if (L === 'C')          return `${sig}\n    /* Write your code here */\n    return ${cDefault(contract.returnType)};\n}`;
  // Fallback: Python-style skeleton so the editor never renders empty.
  return `${sig}\n    # Write your code here\n    pass`;
}

// Java's own type names (the Java type list offers int / double) need a primitive default too:
// `return null;` in an int / double method does not compile.
export function jDefault(t: string): string { return ({ integer:'0', int:'0', decimal:'0.0', double:'0.0', boolean:'false', string:'""', 'integer[]':'new int[0]', 'decimal[]':'new double[0]', 'string[]':'new String[0]' } as any)[t] || 'null'; }
export function cppDefault(t: string): string { return ({ integer:'0', decimal:'0.0', boolean:'false', string:'""', 'integer[]':'{}', 'decimal[]':'{}', 'string[]':'{}' } as any)[t] || '{}'; }
export function cDefault(t: string): string { return ({ integer:'0', decimal:'0.0', boolean:'0', string:'""' } as any)[t] || '0'; }

// ── Code follows the function setup (2026-12-11) ─────────────────────────────
// When the trainer edits the Function Name, Return Type or Parameters, the method signature in a
// Custom starter and in the Solution follows; the body and everything else stay as typed:
//   1. the exact signature the form generates for the old setup → the one for the new setup;
//   2. else (signature edited by hand) a declaration of the old name → renamed only;
//   3. the untouched template's placeholder `return <default>;` follows a return-type change.
// Code that matches none of these comes back unchanged. Calls of the function inside a body
// (recursion) are not renamed.
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NOT_A_TYPE_WORD = /^(return|new|throw|else|case|yield|await|delete|typeof|void|in|of|do|goto)$/;

function renameDeclaration(L: string, code: string, oldName: string, newName: string): string {
  const o = escRe(oldName);
  if (L === 'Python') {
    return code.replace(new RegExp(`^([ \\t]*(?:async[ \\t]+)?def[ \\t]+)${o}(?=[ \\t]*\\()`, 'm'), (_m, head) => head + newName);
  }
  if (L === 'JavaScript') {
    const fn = new RegExp(`(^|[^\\w$.])(function[ \\t]*\\*?[ \\t]*)${o}(?=[ \\t]*\\()`, 'm');
    if (fn.test(code)) return code.replace(fn, (_m, pre, head) => pre + head + newName);
    return code.replace(new RegExp(`(^|[^\\w$.])((?:const|let|var)[ \\t]+)${o}(?=[ \\t]*=)`, 'm'), (_m, pre, head) => pre + head + newName);
  }
  // Java / C++ / C: `<modifiers and type> name(` at the start of a line that is not a statement.
  const decl = new RegExp(`^([ \\t]*)((?:[\\w$<>\\[\\],.?*&:]+[ \\t]+)+)${o}(?=[ \\t]*\\()`);
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(decl);
    if (!m) continue;
    if (NOT_A_TYPE_WORD.test(m[2].trim().split(/[ \t]+/)[0])) continue;   // `return name(…)`, `new name(…)`
    if (/;[ \t]*(\/\/.*)?\r?$/.test(lines[i])) continue;                    // a statement, not a declaration
    lines[i] = m[1] + m[2] + newName + lines[i].slice(m[0].length);
    return lines.join('\n');
  }
  return code;
}

function syncPlaceholderReturn(L: string, code: string, oldType: string, newType: string): string {
  const def = L === 'Java' ? jDefault : L === 'C++' ? cppDefault : L === 'C' ? cDefault : null;
  if (!def) return code;
  // Java int / double starters made before jDefault knew those names say `return null;`.
  const olds = Array.from(new Set([def(oldType), ...(L === 'Java' ? ['null'] : [])]));
  const comment = L === 'C' ? '\\/\\*[ \\t]*Write your code here[ \\t]*\\*\\/' : '\\/\\/[ \\t]*Write your code here';
  const re = new RegExp(`(${comment}[ \\t]*\\r?\\n[ \\t]*return )(?:${olds.map(escRe).join('|')});`);
  return code.replace(re, (_m, head) => `${head}${def(newType)};`);
}

export function execSyncCodeToContract(lang: string, code: string, prev: FunctionContract, next: FunctionContract): string {
  if (!code || !code.trim()) return code;
  const L = normalizeExecLang(lang);
  let out = code;
  const oldSig = execSignatureFor(L, prev), newSig = execSignatureFor(L, next);
  if (oldSig !== newSig) {
    if (out.includes(oldSig)) out = out.replace(oldSig, () => newSig);
    else if (prev.functionName && next.functionName && prev.functionName !== next.functionName) {
      out = renameDeclaration(L, out, prev.functionName, next.functionName);
    }
  }
  if (prev.returnType !== next.returnType) out = syncPlaceholderReturn(L, out, prev.returnType, next.returnType);
  return out;
}

// What the Starter / Solution editors hold after a function-setup edit in the question form.
// A Generated starter is rebuilt from the contract anyway and a Blank one has no code, so only a
// Custom starter is rewritten; the Solution follows in every function-mode question.
export function execCodeAfterContractEdit(a: {
  lang: string;
  executionType: 'function' | 'fullProgram';
  startingExperience: 'blank' | 'generated' | 'custom';
  starter: string;
  solution: string;
  prev: FunctionContract;
  next: FunctionContract;
}): { starter: string; solution: string } {
  if (a.executionType !== 'function') return { starter: a.starter, solution: a.solution };
  return {
    starter: a.startingExperience === 'custom' ? execSyncCodeToContract(a.lang, a.starter, a.prev, a.next) : a.starter,
    solution: execSyncCodeToContract(a.lang, a.solution, a.prev, a.next),
  };
}

// Conceptual driver preview shown to the teacher. String, not executed —
// mirrors the real wrapper the run flow prepends to the submission.
export function execDriverPreview(lang: string, contract: FunctionContract): string {
  const L = normalizeExecLang(lang);
  const fname = contract.functionName || 'solve';
  const argNames = contract.params.map(p => p.name || 'x');
  if (L === 'Python')
    return `# hidden driver — auto-generated at run time\nimport json, sys\n_tc = json.loads(sys.stdin.read())\n_ret = ${fname}(${argNames.map(n => `_tc[${JSON.stringify(n)}]`).join(', ')})\nprint(json.dumps(_ret))`;
  if (L === 'JavaScript')
    return `// hidden driver — auto-generated at run time\nconst _tc = JSON.parse(require('fs').readFileSync(0, 'utf8'));\nconst _ret = ${fname}(${argNames.map(n => `_tc[${JSON.stringify(n)}]`).join(', ')});\nconsole.log(JSON.stringify(_ret));`;
  if (L === 'Java')
    return `// hidden driver — auto-generated at run time\n// Reads {"p1":..,"p2":..} from stdin, calls new Solution().${fname}(...)\n// and prints the returned value.`;
  if (L === 'C++')
    return `// hidden driver — auto-generated at run time\n// Reads {"p1":..,"p2":..} from stdin, calls ${fname}(...)\n// and prints the returned value.`;
  if (L === 'C')
    return `/* hidden driver — auto-generated at run time */\n/* Reads {"p1":..,"p2":..} from stdin, calls ${fname}(...) and prints the return */`;
  return `# hidden driver — auto-generated at run time\n# Reads a JSON test case from stdin, calls ${fname}(...) and prints the return.`;
}

// The REAL wrapper prepended to the student's submission when running function
// mode. Only Python + JavaScript are fully wrapped — Java/C++/C fall back to
// a compile-warning payload because a generic wrapper requires full JSON→type
// deserialization the teacher can't customise here. The Run modal surfaces
// this limitation clearly.
export function execBuildFunctionRunPayload(lang: string, contract: FunctionContract, solution: string): { source: string; supported: boolean } {
  const L = normalizeExecLang(lang);
  const fname = contract.functionName || 'solve';
  const argNames = contract.params.map(p => p.name || 'x');
  if (L === 'Python') {
    const src = `${solution}\n\nif __name__ == "__main__":\n    import json, sys\n    _tc = json.loads(sys.stdin.read())\n    _ret = ${fname}(${argNames.map(n => `_tc[${JSON.stringify(n)}]`).join(', ')})\n    print(json.dumps(_ret))\n`;
    return { source: src, supported: true };
  }
  if (L === 'JavaScript') {
    const src = `${solution}\n\n(function(){\n  const _tc = JSON.parse(require('fs').readFileSync(0, 'utf8'));\n  const _ret = ${fname}(${argNames.map(n => `_tc[${JSON.stringify(n)}]`).join(', ')});\n  console.log(JSON.stringify(_ret));\n})();\n`;
    return { source: src, supported: true };
  }
  return { source: solution, supported: false };
}

// Best-effort coerce of a teacher-authored literal into a real JS value so it
// can be shipped to Piston as JSON. Accepts JSON, then numbers, then booleans,
// then bare arrays with number literals, else returns the trimmed string.
export function coerceTcInput(raw: string): any {
  const s = (raw ?? '').trim();
  if (s === '') return '';
  try { return JSON.parse(s); } catch {}
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d*\.\d+$/.test(s)) return parseFloat(s);
  if (s === 'true' || s === 'false') return s === 'true';
  return s;
}

// Function-based question: a test case's arguments are SAVED in `input`, one
// value per line in parameter order ([2,7,11,15] / 9 / "abc") — that is what
// the judge's hidden driver reads (the server keeps no per-parameter fields).
// Nothing typed per parameter yet → the stored input stays as it is.
export function fnTestInput(tc: { input?: string; functionInputs?: Record<string, string> }, params: FunctionParam[]): string {
  if (!params.length) return '';
  const fi = tc.functionInputs;
  if (!fi || !params.some(p => String(fi[p.name] ?? '').trim())) return String(tc.input ?? '');
  return params.map(p => String(fi[p.name] ?? '').replace(/\r?\n/g, ' ').trim()).join('\n');
}

// The reverse, for the per-parameter fields when a saved question is opened:
// line i of the stored input is parameter i's value.
export function fnValuesFromInput(input: string, params: FunctionParam[]): Record<string, string> {
  const lines = String(input ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out: Record<string, string> = {};
  params.forEach((p, i) => { out[p.name] = (lines[i] ?? '').trim(); });
  return out;
}

export function tcInputsToPayload(tc: TC, params: FunctionParam[]): Record<string, any> {
  const out: Record<string, any> = {};
  params.forEach(p => { out[p.name] = coerceTcInput((tc.functionInputs || {})[p.name] || ''); });
  return out;
}
