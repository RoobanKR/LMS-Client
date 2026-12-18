import { skillLabel } from '@/lib/skillLabels';
import React, { useEffect, useState } from 'react';
import ui from '../SettingsScreen.module.css';
import { Field, LockedValue, NumberBox, SelectBox, Switch } from '../FormControls';
import TipTapEditor from '../../tiptopEditor';
import { fetchInstalledRuntimes, pistonLanguageKey, type InstalledRuntimes } from '@/lib/pistonVersions';

// The "General" section: id, name, description, type, level, time, grading, marks,
// skills, language versions and instructions.

// Static catalogue used to render the configured-languages chips. Kept
// step-local so this file is self-contained; the parent has the same data.
const moduleLanguages: Record<string, { name: string; icon: string }[]> = {
  'Core Programming': [
    { name: 'C',      icon: '/active-images/C.png' },
    { name: 'C++',    icon: '/active-images/cpp.png' },
    { name: 'Java',   icon: '/active-images/Java.png' },
    { name: 'Python', icon: '/active-images/Python.png' },
    { name: 'C#',     icon: '/active-images/csharp.png' },
  ],
  Frontend: [
    { name: 'HTML',       icon: '/active-images/html.png' },
    { name: 'CSS',        icon: '/active-images/css.png' },
    { name: 'JavaScript', icon: '/active-images/javascript.png' },
    { name: 'Bootstrap',  icon: '/active-images/bootstrap.png' },
    { name: 'TypeScript', icon: '/active-images/typescript.png' },
    { name: 'React',      icon: '/active-images/react.png' },
  ],
  Database: [
    { name: 'SQL',     icon: '/active-images/sql.png' },
    { name: 'MongoDB', icon: '/active-images/mongodb.png' },
  ],
};

// Display names for the language-version rows ("java" → "Java").
const LANGUAGE_LABEL: Record<string, string> = {
  java: 'Java', python: 'Python', c: 'C', cpp: 'C++', csharp: 'C#',
  javascript: 'JavaScript', typescript: 'TypeScript', go: 'Go',
};

interface ExerciseDetailsStepProps {
  formData: any;
  setFormData: React.Dispatch<React.SetStateAction<any>>;
  validationErrors: any;
  setValidationErrors: React.Dispatch<React.SetStateAction<any>>;
  touchedFields: Set<string>;
  markTouched: (field: string) => void;
  handleSelectExerciseType: (type: 'MCQ' | 'Programming' | 'Combined' | 'Other') => void;
  configuredLanguages?: { coreProgram?: string[]; frontend?: string[]; database?: string[] };
  isLockedForEdit: boolean;
  steps: Array<{ id: number; title: string }>;
  savedSteps: Set<string>;
  /** "assignment" (We Do) or "practice" (You Do > Practice) - drives the labels. */
  noun?: 'assignment' | 'practice';
  /** Extra rows shown before Instructions (e.g. Database exercises' "Database starts from"). */
  extraRows?: React.ReactNode;
}

export const ExerciseDetailsStep: React.FC<ExerciseDetailsStepProps> = ({
  formData,
  setFormData,
  validationErrors,
  setValidationErrors,
  touchedFields,
  markTouched,
  handleSelectExerciseType,
  configuredLanguages,
  isLockedForEdit,
  steps,
  savedSteps,
  noun = 'assignment',
  extraRows = null,
}) => {
  const isCombined = formData.exerciseType === 'Combined';
  const combinedTotal = formData.totalMarksMCQ + formData.totalMarksProgramming;
  const isGraded = formData.isGraded !== false;

  // Build the chip list for the Skills row from configuredLanguages. Preserved
  // verbatim from the previous impl — the alias table catches lowercase / short
  // forms so old data still resolves an icon.
  const buildConfiguredLangList = () => {
    if (!configuredLanguages) return [];
    const allIconEntries = [
      ...moduleLanguages['Core Programming'],
      ...moduleLanguages['Frontend'],
      ...moduleLanguages['Database'],
    ];
    const langAliases: Record<string, string> = {
      js: 'JavaScript', ts: 'TypeScript', css: 'CSS', html: 'HTML',
      react: 'React', bootstrap: 'Bootstrap', sql: 'SQL',
      mongodb: 'MongoDB', c: 'C', 'c++': 'C++', java: 'Java',
      python: 'Python', 'c#': 'C#',
    };
    const findIcon = (name: string) => {
      const searchName = langAliases[name.toLowerCase()] || name;
      return allIconEntries.find(l => l.name.toLowerCase() === searchName.toLowerCase())?.icon || '';
    };
    const result: { name: string; icon: string; category: string }[] = [];
    for (const [category, key] of [['Core Programming', 'coreProgram'], ['Frontend', 'frontend'], ['Database', 'database']] as [string, string][]) {
      const names: string[] = (configuredLanguages as any)[key] || [];
      for (const name of names) result.push({ name, icon: findIcon(name), category });
    }
    return result;
  };
  const allLangs = buildConfiguredLangList();

  // Version picker per skill that runs as code (Java, Python, C, C++, C#,
  // JavaScript, TypeScript, Go). Lists the versions installed in Piston;
  // Default ('') keeps the language on its standard version. Stored in
  // formData.languageVersions → programmingSettings.languageVersions.
  const isCodeExercise = formData.exerciseType === 'Programming' || formData.exerciseType === 'Combined';
  const [runtimes, setRuntimes] = useState<InstalledRuntimes | null>(null);
  const [runtimesFailed, setRuntimesFailed] = useState(false);
  useEffect(() => {
    if (!isCodeExercise) return;
    const ctrl = new AbortController();
    fetchInstalledRuntimes(ctrl.signal)
      .then(setRuntimes)
      .catch(err => { if (err?.name !== 'AbortError') setRuntimesFailed(true); });
    return () => ctrl.abort();
  }, [isCodeExercise]);
  const skillNames: string[] = allLangs.length ? allLangs.map(l => l.name) : (formData.selectedLanguages || []);
  const versionLangs = Array.from(new Map(
    skillNames.map(name => [pistonLanguageKey(name), name] as [string, string]).filter(([key]) => key),
  ).entries()).map(([key, name]) => ({ key, name }));
  const setLanguageVersion = (key: string, value: string) => setFormData((previous: any) => {
    const next = { ...(previous.languageVersions || {}) };
    if (value) next[key] = value; else delete next[key];
    return { ...previous, languageVersions: next };
  });

  const allStepsSaved = steps.length > 0 && steps.every(s => savedSteps.has(s.title));
  const Noun = noun === 'practice' ? 'Practice' : 'Assignment';
  const nouns = noun === 'practice' ? 'practice exercises' : 'assignments';
  const gradedLocked = allStepsSaved;

  const errorFor = (field: string) => touchedFields.has(field) ? validationErrors[field] : undefined;
  const clearError = (field: string) => setValidationErrors((previous: any) => {
    const next = { ...previous }; delete next[field]; return next;
  });

  return <div className={ui.grid}>
    <Field label={`${Noun} ID`} htmlFor="exercise-id" span={3} help={`Created automatically. It identifies this ${noun}.`}>
      <LockedValue id="exercise-id" value={formData.exerciseId || ''} />
    </Field>
    <Field label={`${Noun} name`} required htmlFor="exercise-name" span={9}
      help="The name displayed to students in their dashboard" error={errorFor('exerciseName')}>
      <input id="exercise-name" className={ui.text} value={formData.exerciseName || ''}
        placeholder="e.g. Advanced Algorithms" aria-invalid={!!errorFor('exerciseName')}
        onChange={event => {
          const value = event.target.value;
          setFormData((previous: any) => ({ ...previous, exerciseName: value }));
          if (value.trim()) clearError('exerciseName');
        }} onBlur={() => markTouched('exerciseName')} />
    </Field>
    <Field label="Description" help="Description shown to students before they start">
      <TipTapEditor compact label="Description" value={formData.description}
        onChange={(value: string) => setFormData((previous: any) => ({ ...previous, description: value }))}
        placeholder="Enter a brief description…" minHeight="150px" maxHeight="320px" />
    </Field>
    <Field label={`${Noun} type`} required htmlFor="exercise-type" span={4}
      help={`Choose multiple choice, programming, combined, or a custom ${noun}`} error={errorFor('exerciseType')}
      note={formData.exerciseType === 'Other' ? 'File upload, Notion and custom tasks.' : undefined}>
      <SelectBox id="exercise-type" value={formData.exerciseType || ''} disabled={isLockedForEdit} invalid={!!errorFor('exerciseType')}
        options={[{ value: '', label: 'Select type', empty: true }, { value: 'MCQ', label: 'Multiple choice (MCQ)' },
          { value: 'Programming', label: 'Programming' }, { value: 'Combined', label: 'Combined' }, { value: 'Other', label: 'Other' }]}
        onChange={value => { handleSelectExerciseType(value as 'MCQ' | 'Programming' | 'Combined' | 'Other'); if (value) clearError('exerciseType'); }}
        onBlur={() => markTouched('exerciseType')} />
    </Field>
    <Field label="Difficulty" required htmlFor="exercise-level" span={4}
      help={`The challenge level of this ${noun}`} error={errorFor('exerciseLevel')}>
      <SelectBox id="exercise-level" value={formData.exerciseLevel || ''} invalid={!!errorFor('exerciseLevel')}
        options={[{ value: '', label: 'Select level', empty: true }, { value: 'beginner', label: 'Beginner' }, { value: 'intermediate', label: 'Intermediate' }, { value: 'expert', label: 'Expert' }]}
        onChange={value => { setFormData((previous: any) => ({ ...previous, exerciseLevel: value })); if (value) clearError('exerciseLevel'); }}
        onBlur={() => markTouched('exerciseLevel')} />
    </Field>
    <Field label="Grading" htmlFor="exercise-grading" span={4}
      help={`Graded ${nouns} record marks; non-graded ${nouns} track completion`}
      note={gradedLocked ? `Grading type cannot be changed after the ${noun} has been fully completed.`
        : !isGraded ? `Grade settings are hidden for non-graded ${nouns}.` : undefined}>
      <SelectBox id="exercise-grading" value={isGraded ? 'graded' : 'non-graded'} disabled={gradedLocked}
        options={[{ value: 'non-graded', label: 'Non-graded' }, { value: 'graded', label: 'Graded' }]}
        onChange={value => {
          const graded = value === 'graded';
          setFormData((previous: any) => ({ ...previous, isGraded: graded,
            ...(graded ? {} : { totalMarks: 0, totalMarksMCQ: 0, totalMarksProgramming: 0 }) }));
        }} />
    </Field>
    <Field label="Time based" htmlFor="exercise-time-based" span={4} help="Turn on to give students a countdown timer">
      <div className={ui.switchField}>
        <Switch id="exercise-time-based" checked={!!formData.isTimeBased}
          onChange={checked => {
            setFormData((previous: any) => ({ ...previous, isTimeBased: checked, ...(checked ? {} : { totalDuration: 0 }) }));
            if (!checked) clearError('totalDuration');
          }} />
        <span>{formData.isTimeBased ? 'Countdown timer' : 'No time limit'}</span>
      </div>
    </Field>
    {formData.isTimeBased && <Field label="Duration" required htmlFor="exercise-duration" span={4}
      help="Total time allowed in minutes" error={errorFor('totalDuration')}>
      <NumberBox id="exercise-duration" value={Number(formData.totalDuration) || 0} suffix="minutes" invalid={!!errorFor('totalDuration')}
        onChange={value => {
          setFormData((previous: any) => ({ ...previous, totalDuration: value }));
          if (value > 0) clearError('totalDuration');
        }} onBlur={() => markTouched('totalDuration')} />
    </Field>}
    {isGraded && !isCombined && <Field label="Total marks" required htmlFor="exercise-total-marks" span={4}
      help="Maximum marks a student can score" error={errorFor('totalMarks')}>
      <NumberBox id="exercise-total-marks" value={formData.totalMarks} placeholder="100" invalid={!!errorFor('totalMarks')}
        onChange={value => { setFormData((previous: any) => ({ ...previous, totalMarks: value })); if (value > 0) clearError('totalMarks'); }}
        onBlur={() => markTouched('totalMarks')} />
    </Field>}
    {isGraded && isCombined && <>
      <Field label="MCQ marks" required htmlFor="exercise-mcq-marks" span={4}
        help="Maximum marks a student can score in the MCQ part" error={errorFor('totalMarksMCQ') || errorFor('totalMarks')}>
        <NumberBox id="exercise-mcq-marks" value={formData.totalMarksMCQ} invalid={!!errorFor('totalMarksMCQ')}
          onChange={value => { setFormData((previous: any) => ({ ...previous, totalMarksMCQ: value, totalMarks: value + previous.totalMarksProgramming })); if (value > 0) clearError('totalMarksMCQ'); }}
          onBlur={() => markTouched('totalMarksMCQ')} />
      </Field>
      <Field label="Programming marks" required htmlFor="exercise-programming-marks" span={4}
        help="Maximum marks a student can score in the programming part" error={errorFor('totalMarksProgramming')}
        note={`${combinedTotal} marks total`}>
        <NumberBox id="exercise-programming-marks" value={formData.totalMarksProgramming} invalid={!!errorFor('totalMarksProgramming')}
          onChange={value => { setFormData((previous: any) => ({ ...previous, totalMarksProgramming: value, totalMarks: previous.totalMarksMCQ + value })); if (value > 0) clearError('totalMarksProgramming'); }}
          onBlur={() => markTouched('totalMarksProgramming')} />
      </Field>
    </>}
    {isCodeExercise && versionLangs.map(({ key }) => {
      // One select per language: "Java 15.0.2 (default)", "Java 21.0.12", …
      const lang = LANGUAGE_LABEL[key] || key;
      const def = runtimes?.defaults?.[key];
      const installed = runtimes?.versions?.[key] || [];
      const stored: string = formData.languageVersions?.[key] || '';
      const picked = stored === def ? '' : stored;
      const options = [
        { value: '', label: def ? `${lang} ${def} (default)` : `${lang} (default)` },
        ...installed.filter(v => v !== def).map(v => ({ value: v, label: `${lang} ${v}` })),
        ...(picked && !installed.includes(picked) ? [{ value: picked, label: `${lang} ${picked} (not installed)` }] : []),
      ];
      return <Field key={key} label={`${lang} version`} htmlFor={`exercise-version-${key}`} span={4}
        help={`The ${lang} version students' code runs on: Run, Run tests and Submit. Default keeps the standard version.`}
        note={runtimesFailed ? "Couldn't load the installed versions. Code runs on the default version."
          : !runtimes ? 'Loading installed versions…' : undefined}>
        <SelectBox id={`exercise-version-${key}`} value={picked} options={options} onChange={value => setLanguageVersion(key, value)} />
      </Field>;
    })}
    <Field label="Skills" help="The topic's skills, or its module's when the topic has none of its own"
      error={errorFor('selectedModule') || errorFor('selectedLanguages')}>
      {allLangs.length === 0
        ? <p className={ui.plainNote}>No skills configured. Set them on the module or topic in Course Structure.</p>
        : <div className={ui.chips}>{allLangs.map(language => <span key={language.name} className={ui.chip}>
            {language.icon && <img src={language.icon} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} />}
            {skillLabel(language.name)}
          </span>)}</div>}
    </Field>
    {extraRows}
    <Field label="Instructions" help="Optional guidance shown on the student pre-start page">
      <TipTapEditor compact label="Instructions" value={formData.instructions || ''}
        onChange={(value: string) => setFormData((previous: any) => ({ ...previous, instructions: value }))}
        placeholder={`Enter ${noun} instructions…`} minHeight="120px" maxHeight="320px" />
    </Field>
  </div>;
};
