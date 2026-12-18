import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import ui from '../SettingsScreen.module.css';
import { BlockHead, Field, Hint, LockedValue, NumberBox, SettingList, SettingRow, Switch } from '../FormControls';
import { LEVEL_LABEL, LEVELS, tidy, type Level } from '../LevelTable';

// The "Grade" section: the marks needed to pass (for the whole exercise, for each part
// of a Combined one, or per difficulty level), the grade bands, and who sees whose name.

// Recommended performance scale shown by default (percentage of Total Mark).
// Always rendered; teachers can edit labels/percentages, add rows, or remove them.
const DEFAULT_GRADE_BANDS = [
  { id: 'band_poor', label: 'Poor', fromPercent: 0, toPercent: 40 },
  { id: 'band_average', label: 'Average', fromPercent: 40, toPercent: 60 },
  { id: 'band_good', label: 'Good', fromPercent: 60, toPercent: 80 },
  { id: 'band_excellent', label: 'Excellent', fromPercent: 80, toPercent: 100 },
];

interface PassRow {
  level: Level;
  total: number;
  value: number;
  onChange: (marks: number) => void;
  onBlur?: () => void;
  error?: string;
}

/** Easy / Medium / Hard: the marks each one holds and the marks needed to pass it. */
function PassTable({ title, rows }: { title?: string; rows: PassRow[] }) {
  return <table className={ui.split}>
    <thead><tr>
      <th scope="col">{title || 'Difficulty'}</th>
      <th scope="col">Total marks</th>
      <th scope="col">Marks to pass</th>
    </tr></thead>
    <tbody>
      {rows.map(({ level, total, value, onChange, onBlur, error }) => {
        const message = total > 0 && value > total ? `Cannot exceed ${tidy(total)}` : error;
        return <tr key={level}>
          <th scope="row"><span><i className={ui.dot} data-level={level} aria-hidden="true" />{LEVEL_LABEL[level]}</span></th>
          <td>{tidy(total)}</td>
          <td>
            <NumberBox value={value} max={total || 1000} onChange={onChange} onBlur={onBlur} placeholder="0" invalid={!!message}
              ariaLabel={`${title ? `${title}, ` : ''}${LEVEL_LABEL[level]} marks to pass`} />
            {message && <p className={ui.error} role="alert">{message}</p>}
          </td>
        </tr>;
      })}
    </tbody>
  </table>;
}

interface GradeSettingsStepProps {
  formData: any;
  setFormData: React.Dispatch<React.SetStateAction<any>>;
  validationErrors: any;
  setValidationErrors: React.Dispatch<React.SetStateAction<any>>;
  touchedFields: Set<string>;
  markTouched: (field: string) => void;
  levelTotalsFromConfig: { easy?: number; medium?: number; hard?: number } | null | undefined;
}

export const GradeSettingsStep: React.FC<GradeSettingsStepProps> = ({
  formData,
  setFormData,
  validationErrors,
  setValidationErrors,
  touchedFields,
  markTouched,
  levelTotalsFromConfig,
}) => {
  const g = formData.grades;
  const isCombined = formData.exerciseType === 'Combined';
  const separate = isCombined && !!g.separateMarks;
  const perLevel = !!g.difficultyPassEnabled;
  const mcqMarks = formData.totalMarksMCQ || 0;
  const programmingMarks = formData.totalMarksProgramming || 0;
  const setGrades = (changes: Record<string, unknown>) =>
    setFormData((prev: any) => ({ ...prev, grades: { ...prev.grades, ...changes } }));
  const errorFor = (key: string): string | undefined => (touchedFields.has(key) ? validationErrors[key] : undefined);

  // The marks worked out from the questions, and next to them the marks needed to pass.
  const marksFields = (total: number, key: 'mcqGradeToPass' | 'programmingGradeToPass' | 'combinedGradeToPass', part = '', withPass = true) => (
    <React.Fragment key={key}>
      <Field span={4} label={part ? `${part} marks` : 'Total marks'} htmlFor={`grade-${key}-total`}
        help={isCombined && !part ? 'MCQ marks plus programming marks.' : 'Worked out from the marks in General.'}>
        <LockedValue id={`grade-${key}-total`} value={total > 0 ? tidy(total) : '—'} />
      </Field>
      {withPass && (
        <Field span={separate ? 8 : 4} label={part ? `${part} marks to pass` : 'Marks to pass'} htmlFor={`grade-${key}`}
          help="The lowest score that passes. Leave it empty when there is no pass mark." error={errorFor(key)}>
          <NumberBox id={`grade-${key}`} value={g[key] ?? 0} max={1000} placeholder="Optional" invalid={!!errorFor(key)}
            suffix={total > 0 ? `of ${tidy(total)}` : undefined}
            onChange={marks => setGrades({ [key]: marks })} onBlur={() => markTouched(key)} />
        </Field>
      )}
    </React.Fragment>
  );

  // ── Pass marks per difficulty ──
  const levelRows: PassRow[] = LEVELS.filter(level => (levelTotalsFromConfig?.[level] ?? 0) > 0).map(level => {
    const key = `${level}PassMark`;
    return {
      level,
      total: levelTotalsFromConfig?.[level] ?? 0,
      value: g[key] ?? 0,
      onChange: marks => {
        setGrades({ [key]: marks });
        if (marks > 0) setValidationErrors((prev: any) => { const e = { ...prev }; delete e[key]; return e; });
      },
      onBlur: () => markTouched(key),
      error: errorFor(key),
    };
  });
  // An MCQ part has no levels of its own: its marks are split in three, with the rest on Easy.
  const third = Math.floor(mcqMarks / 3);
  const mcqRows: PassRow[] = LEVELS.map(level => {
    const key = `mcq${LEVEL_LABEL[level]}PassMark`;
    return {
      level,
      total: level === 'easy' ? mcqMarks - third * 2 : third,
      value: g[key] ?? 0,
      onChange: marks => setGrades({ [key]: marks }),
    };
  });
  const canPassPerLevel = formData.exerciseType !== 'MCQ' && !separate && levelRows.length > 0;

  // ── Grade bands (performance scale by % of Total Mark) ──
  const gradeBands: any[] = Array.isArray(g.gradeBands) ? g.gradeBands : DEFAULT_GRADE_BANDS;
  const updateGradeBands = (updater: (curr: any[]) => any[]) =>
    setFormData((prev: any) => ({
      ...prev,
      grades: {
        ...prev.grades,
        gradeBands: updater(Array.isArray(prev.grades.gradeBands) ? prev.grades.gradeBands : DEFAULT_GRADE_BANDS),
      },
    }));
  const updateGradeBand = (index: number, patch: any) =>
    updateGradeBands(curr => curr.map((band, i) => (i === index ? { ...band, ...patch } : band)));

  const setOption = (key: 'anonymousSubmissions' | 'hideGraderIdentity', on: boolean) =>
    setFormData((prev: any) => ({ ...prev, additionalOptions: { ...prev.additionalOptions, [key]: on } }));

  return (
    <>
      <div className={ui.grid}>
        {formData.exerciseType === 'MCQ' && marksFields(formData.totalMarks || 0, 'mcqGradeToPass')}
        {(formData.exerciseType === 'Programming' || formData.exerciseType === 'Other')
          && marksFields(formData.totalMarks || 0, 'programmingGradeToPass', '', !perLevel)}
        {isCombined && !separate && marksFields(mcqMarks + programmingMarks, 'combinedGradeToPass', '', !perLevel)}
        {separate && <>
          {marksFields(mcqMarks, 'mcqGradeToPass', 'MCQ')}
          {marksFields(programmingMarks, 'programmingGradeToPass', 'Programming')}
        </>}
      </div>

      {(isCombined || canPassPerLevel) && (
        <div className={ui.blockRule}>
          <SettingList>
            {isCombined && (
              <SettingRow label="Separate marks" note="Mark the MCQ and programming parts on their own.">
                <Switch label="Separate marks" checked={separate}
                  onChange={on => setGrades({ separateMarks: on, ...(on ? { difficultyPassEnabled: false } : {}) })} />
              </SettingRow>
            )}
            {canPassPerLevel && (
              <SettingRow label="Pass marks per difficulty"
                help="Set a pass mark for each difficulty level. The single marks to pass above is then not used."
                note={isCombined ? 'MCQ and programming each get their own pass marks.' : 'Students must reach the pass mark of every level.'}>
                <Switch label="Pass marks per difficulty" checked={perLevel} onChange={on => setGrades({ difficultyPassEnabled: on })} />
              </SettingRow>
            )}
            {canPassPerLevel && perLevel && <>
              <div className={ui.passTables}>
                {isCombined && <PassTable title="MCQ" rows={mcqRows} />}
                <PassTable title={isCombined ? 'Programming' : undefined} rows={levelRows} />
              </div>
              <SettingRow label="Overall marks to pass" note="Optional. When on, this one value replaces the pass marks per difficulty.">
                {g.overallMarkToPassEnabled && (
                  <NumberBox value={g.overallMarkToPass ?? 0} max={1000} placeholder="Marks" ariaLabel="Overall marks to pass"
                    onChange={marks => setGrades({ overallMarkToPass: marks || null })} />
                )}
                <Switch label="Overall marks to pass" checked={!!g.overallMarkToPassEnabled}
                  onChange={on => setGrades({ overallMarkToPassEnabled: on, overallMarkToPass: on ? g.overallMarkToPass : null })} />
              </SettingRow>
            </>}
          </SettingList>
        </div>
      )}

      <div className={ui.blockRule}>
        <BlockHead title="Grade bands" help="Optional. Names a score by its percentage. Change the suggested bands, add your own, or remove them.">
          <button type="button" className={ui.ghost}
            onClick={() => updateGradeBands(curr => [...curr, { id: `band_${Date.now()}`, label: '', fromPercent: 0, toPercent: 0 }])}>
            <Plus size={16} aria-hidden="true" />Add band
          </button>
        </BlockHead>
        {gradeBands.length === 0 ? <p className={ui.plainNote}>No grade bands. Add one to name the scores.</p> : (
          <div className={ui.bands} role="table" aria-label="Grade bands">
            <div role="row" className={ui.bandsHead}>
              <span role="columnheader">Grade</span>
              <span role="columnheader">From</span>
              <span role="columnheader">To</span>
              <span role="columnheader" aria-label="Remove" />
            </div>
            {gradeBands.map((band, index) => {
              const from = band.fromPercent ?? 0;
              const to = band.toPercent ?? 0;
              const name = band.label || `Band ${index + 1}`;
              const invalid = from < 0 || to > 100 || from >= to;
              return (
                <div key={band.id ?? index} role="row" className={ui.bandRow}>
                  <div role="cell">
                    <input type="text" className={ui.text} value={band.label} placeholder="Grade name" aria-label={`Name of grade band ${index + 1}`}
                      onChange={event => updateGradeBand(index, { label: event.target.value })} />
                  </div>
                  <div role="cell">
                    <NumberBox value={from} max={100} suffix="%" zero="0" invalid={invalid} ariaLabel={`${name}, from`}
                      onChange={percent => updateGradeBand(index, { fromPercent: percent })} />
                  </div>
                  <div role="cell">
                    <NumberBox value={to} max={100} suffix="%" zero="0" invalid={invalid} ariaLabel={`${name}, to`}
                      onChange={percent => updateGradeBand(index, { toPercent: percent })} />
                  </div>
                  <div role="cell">
                    <button type="button" className={ui.remove} aria-label={`Remove ${name}`} title="Remove"
                      onClick={() => updateGradeBands(curr => curr.filter((_, i) => i !== index))}>
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </div>
                  {invalid && <p className={ui.error} role="alert">From must be less than To, within 0 to 100.</p>}
                </div>
              );
            })}
          </div>
        )}
        <Hint>A score inside a band earns that grade. Percentages are of the total marks.</Hint>
      </div>

      <div className={ui.blockRule}>
        <SettingList>
          <SettingRow label="Anonymous submissions" note="Graders do not see student names, for unbiased grading.">
            <Switch label="Anonymous submissions" checked={!!formData.additionalOptions.anonymousSubmissions}
              onChange={on => setOption('anonymousSubmissions', on)} />
          </SettingRow>
          <SettingRow label="Hide grader identity" note="Students do not see who graded their work.">
            <Switch label="Hide grader identity" checked={!!formData.additionalOptions.hideGraderIdentity}
              onChange={on => setOption('hideGraderIdentity', on)} />
          </SettingRow>
        </SettingList>
      </div>
    </>
  );
};
