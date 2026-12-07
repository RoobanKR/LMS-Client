/**
 * Assessment card ⋮ "Hide from students" (trainer's You Do cards).
 *
 * The server already leaves hidden exercises out of a real student's course
 * data and refuses to open them. Staff previewing as a student ("Switch to
 * Student") still receive the full data, so student screens drop them here as
 * well — the preview then shows exactly what students see.
 */
export const isHiddenFromStudents = (ex: any): boolean =>
  ex?.hiddenFromStudents === true || ex?.hiddenFromStudents === "true";

/** One pedagogy tab (subcategory → exercise[]) without hidden exercises. */
const cleanSection = (section: any) => {
  if (!section || typeof section !== "object" || Array.isArray(section)) return section;
  let changed = false;
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(section)) {
    if (Array.isArray(value)) {
      const kept = value.filter((e) => !isHiddenFromStudents(e));
      if (kept.length !== value.length) changed = true;
      out[key] = kept;
    } else if (value && typeof value === "object" && (value as any)._id && isHiddenFromStudents(value)) {
      changed = true; // legacy shape: one exercise object instead of an array
    } else {
      out[key] = value;
    }
  }
  return changed ? out : section;
};

const cleanPedagogy = (pedagogy: any) => {
  if (!pedagogy || typeof pedagogy !== "object") return pedagogy;
  const weDo = cleanSection(pedagogy.We_Do);
  const youDo = cleanSection(pedagogy.You_Do);
  return weDo === pedagogy.We_Do && youDo === pedagogy.You_Do
    ? pedagogy
    : { ...pedagogy, We_Do: weDo, You_Do: youDo };
};

const cleanNode = (node: any): any => {
  if (!node || typeof node !== "object") return node;
  let out = node;
  const set = (key: string, value: any) => {
    if (value === node[key]) return;
    if (out === node) out = { ...node };
    out[key] = value;
  };
  set("pedagogy", cleanPedagogy(node.pedagogy));
  for (const key of ["subModules", "topics", "subTopics"]) {
    const list = node[key];
    if (!Array.isArray(list)) continue;
    const next = list.map(cleanNode);
    if (next.some((x, i) => x !== list[i])) set(key, next);
  }
  return out;
};

/** The course tree without exercises hidden from students. Returns the same
 *  object when nothing is hidden, and never mutates the input (it is the
 *  React Query cache). */
export function withoutHiddenExercises<T>(course: T): T {
  const c = course as any;
  if (!c || !Array.isArray(c.modules)) return course;
  const modules = c.modules.map(cleanNode);
  return modules.some((m: any, i: number) => m !== c.modules[i]) ? ({ ...c, modules } as T) : course;
}
