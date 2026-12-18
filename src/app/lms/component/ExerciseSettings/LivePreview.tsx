'use client';
// The right-hand card of the practice / assignment settings screen: what students will
// see, updated as the trainer types. The You Do assessment form has its own SettingsPreview.
import React, { useEffect, useRef, useState } from 'react';
import { Award, ChevronRight, CircleAlert, Clock, Eye, FileQuestion, Maximize2, Minimize2 } from 'lucide-react';
import DOMPurify from 'dompurify';
import ui from './SettingsScreen.module.css';
import { LEVELS, LEVEL_LABEL, marksText, questionsText, tidy } from './LevelTable';

const SOURCE_LABEL: Record<string, string> = { scratch: 'Manual', ai: 'AI automation', thirdParty: 'Other platform' };
const CHANNEL_LABEL: Record<string, string> = { gmail: 'Email', whatsapp: 'WhatsApp' };
// "Self-work 08 – Theory of Machines" → the short name in the banner, the subject under it.
const NUMBERED_TITLE = /^(.{2,28}?\d+[A-Za-z]?)(?:\s*:|\s+[–—-])\s+(.{3,})$/;

const hasText = (html: unknown): html is string => typeof html === 'string' && !!html.replace(/<[^>]*>|&nbsp;/g, '').trim();
const hasDate = (value: any) => !!(value?.day && value?.month && value?.year);
const showDate = (value: any) => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
}).format(new Date(value.year, value.month - 1, value.day, value.hour || 0, value.minute || 0));

interface Part { key: string; label: string; count: number; marks: number }

/** The exercise's questions in parts: difficulty levels, or MCQ / programming, or all of them. */
function partsOf(data: any): Part[] {
  const combined = data.exerciseType === 'Combined';
  const parts: Part[] = [];
  if (data.exerciseType === 'MCQ' || combined) {
    const count = Number(data.mcqConfig?.generalQuestionCount || 0);
    parts.push({ key: 'mcq', label: combined ? 'MCQ' : 'Multiple choice', count, marks: Number((combined ? data.totalMarksMCQ : data.totalMarks) || 0) });
    if (!combined) return parts;
  }
  const config = data.exerciseType === 'Other' ? data.othersConfig : data.programmingConfig;
  const strategy = config?.questionConfigType;
  if (strategy === 'levelBased' || strategy === 'selectionLevel') {
    const counts = strategy === 'selectionLevel' ? config.selectionLevelCounts : config.levelBasedCounts;
    const scoring = config.scoreSettings?.levelScoringConfiguration || {};
    LEVELS.forEach(level => {
      const count = Number(counts?.[level] || 0);
      const rule = scoring[level] || {};
      parts.push({
        key: level, label: LEVEL_LABEL[level], count,
        marks: rule.type === 'question_specific' ? Number(rule.totalMarks || 0) : count * Number(rule.marksPerQuestion || 0),
      });
    });
  } else if (strategy === 'general') {
    parts.push({ key: 'all', label: combined ? 'Programming' : 'All questions', count: Number(config.generalQuestionCount || 0), marks: Number((combined ? data.totalMarksProgramming : data.totalMarks) || 0) });
  }
  return parts;
}

function Rich({ html }: { html: string }) {
  return <div className={ui.rich} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
}

export function LivePreview({ noun, formData: data, questionSource, customSources, questionCount, location, issues, allocatedMarks, onIssueClick }: {
  noun: 'assignment' | 'practice';
  formData: any;
  questionSource: string;
  customSources: string[];
  questionCount: number;
  /** The topic, module or course this belongs to. */
  location: string;
  /** What still has to be filled in before it can be saved. */
  issues: string[];
  allocatedMarks: number;
  onIssueClick: (issue: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const todoRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setExpanded(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [expanded]);

  const graded = data.isGraded !== false;
  const combined = data.exerciseType === 'Combined';
  const name = (data.exerciseName || '').trim();
  const split = NUMBERED_TITLE.exec(name);
  const title = split ? split[1] : name;
  const subject = split ? split[2] : location;
  const longTitle = title.length > 52 ? '2' : title.length > 26 ? '1' : undefined;
  // The banner shrinks the title until its longest word (or a short title whole) fits on a line.
  const heading: string = title || `Untitled ${noun}`;
  const longest = heading.length <= 14 ? heading.length : Math.max(...heading.split(/\s+/).map(word => word.length));

  const marks = combined ? Number(data.totalMarksMCQ || 0) + Number(data.totalMarksProgramming || 0) : Number(data.totalMarks || 0);
  const minutes = Number(data.totalDuration || 0);
  const timed = !!data.isTimeBased;
  // "60 minutes · 5 questions · 50 marks" reads as units; "Not set / Duration" as a heading.
  const units = timed || graded;

  const parts = partsOf(data);
  const filled = parts.filter(part => part.count > 0);
  const weight = (part: Part) => (graded && filled.some(p => p.marks > 0) ? part.marks : part.count);
  const whole = filled.reduce((sum, part) => sum + weight(part), 0);
  const share = (part: Part) => (whole > 0 ? Math.round((weight(part) / whole) * 100) : 0);
  const gap = Math.round((marks - allocatedMarks) * 100) / 100;

  const config = data.exerciseType === 'MCQ' ? data.mcqConfig : data.exerciseType === 'Other' ? data.othersConfig : data.programmingConfig;
  const pass = combined ? data.grades?.combinedGradeToPass : data.exerciseType === 'MCQ' ? data.grades?.mcqGradeToPass : data.grades?.programmingGradeToPass;
  const channels = Object.entries(data.notifications?.notifyStudentChannels || {}).filter(([, on]) => on).map(([key]) => CHANNEL_LABEL[key] || 'Dashboard');
  const schedule = data.schedule || {};
  const dates: [string, any][] = [
    ['Start date', schedule.startDate],
    ['End date', schedule.endDate],
    ['Cut off date', schedule.cutOffEnabled && schedule.cutOffDate],
    ['Grade by date', schedule.remindGradeByEnabled && schedule.remindGradeBy],
  ];
  const availability: [string, string][] = dates.filter(([, value]) => hasDate(value)).map(([label, value]) => [label, showDate(value)]);
  const sources = (questionSource === 'custom' ? customSources : [questionSource]).map(key => SOURCE_LABEL[key]).filter(Boolean);
  const configuration: [string, React.ReactNode][] = [];
  if (split && location) configuration.push(['Belongs to', location]);
  if (sources.length) configuration.push(['Questions from', sources.join(', ')]);
  if (config?.attemptLimitEnabled) configuration.push(['Attempts', config.submissionAttempts]);
  if (config?.questionFlow) configuration.push(['Question flow', config.questionFlow === 'controlled' ? 'Controlled flow' : 'Free flow']);
  if (graded && pass != null) configuration.push(['Pass mark', `${tidy(Number(pass))} / ${tidy(marks)}`]);
  if (data.notifications?.notifyStudent && channels.length) configuration.push(['Student alerts', channels.join(', ')]);
  if (graded && data.notifications?.notifyGradersSubmissions) configuration.push(['Grader alerts', 'On']);
  if (schedule.requiresAdminApproval) configuration.push(['Approval', 'Required']);

  return <>
    {expanded && <button type="button" className={ui.scrim} aria-label="Close the large preview" tabIndex={-1} onClick={() => setExpanded(false)} />}
    <aside className={`${ui.card} ${ui.preview}`} data-expanded={expanded || undefined} aria-label={`Live preview of this ${noun}`}>
      <div className={ui.previewHead}>
        <Eye size={27} strokeWidth={1.9} aria-hidden="true" />
        <h2>Live preview</h2>
        {issues.length > 0 && <button type="button" className={ui.todo}
          onClick={() => todoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}>
          <CircleAlert size={15} aria-hidden="true" />{issues.length} to finish
        </button>}
        <button type="button" className={ui.expand} aria-pressed={expanded} onClick={() => setExpanded(open => !open)}
          aria-label={expanded ? 'Make the preview small again' : 'Open the preview large'} title={expanded ? 'Make small (Esc)' : 'Open large'}>
          {expanded ? <Minimize2 size={21} aria-hidden="true" /> : <Maximize2 size={21} aria-hidden="true" />}
        </button>
      </div>
      <div className={ui.previewBody}><div className={ui.previewInner}>
        <div className={ui.banner}>
          <img src="/images/practice-gears.svg" alt="" />
          <div className={ui.bannerText}>
            <p className={ui.eyebrow}>{noun}{data.exerciseId && ` · ${data.exerciseId}`}</p>
            <h3 data-long={longTitle} data-empty={!title || undefined} title={name || undefined} style={{ '--longest': longest } as React.CSSProperties}>{heading}</h3>
          </div>
        </div>
        <div className={ui.previewMain}>
          {subject && <p className={ui.subject}>{subject}</p>}
          <div className={ui.tags}>
            {data.exerciseType && <span>{data.exerciseType}</span>}
            {data.exerciseLevel && <span style={{ textTransform: 'capitalize' }}>{data.exerciseLevel}</span>}
            <span>{graded ? 'Graded' : 'Non-Graded'}</span>
          </div>
          <div className={ui.stats}>
            <div>
              <Clock size={26} strokeWidth={1.7} aria-hidden="true" />
              <strong data-missing={(timed && !minutes) || undefined}>{timed && minutes ? tidy(minutes) : 'Not set'}</strong>
              <span>{timed && minutes ? (minutes === 1 ? 'minute' : 'minutes') : 'Duration'}</span>
            </div>
            <div>
              <FileQuestion size={26} strokeWidth={1.7} aria-hidden="true" />
              <strong data-missing={!questionCount || undefined}>{questionCount || 0}</strong>
              <span>{units ? (questionCount === 1 ? 'question' : 'questions') : (questionCount === 1 ? 'Question' : 'Questions')}</span>
            </div>
            <div>
              <Award size={26} strokeWidth={1.7} aria-hidden="true" />
              <strong data-missing={(graded && !marks) || undefined}>{graded ? tidy(marks) : 'Ungraded'}</strong>
              <span>{graded ? (marks === 1 ? 'mark' : 'marks') : 'Grading'}</span>
            </div>
          </div>

          <section className={ui.breakdown}>
            <h3>{graded ? 'Marks breakdown' : 'Question breakdown'}</h3>
            <div className={ui.bar} aria-hidden="true">
              {filled.map(part => <i key={part.key} data-level={part.key} style={{ flex: `${weight(part)} 1 0` }} title={`${part.label}: ${share(part)}%`} />)}
            </div>
            {filled.length > 0
              ? <ul>{filled.map(part => <li key={part.key} title={`${share(part)}%`}>
                  <b><i className={ui.dot} data-level={part.key} aria-hidden="true" />{part.label}</b>
                  {graded && <span>{questionsText(part.count)}</span>}
                  <span>{graded ? marksText(part.marks) : questionsText(part.count)}</span>
                </li>)}</ul>
              : <p className={ui.breakdownNote} data-tone="empty">Add the question counts to see how they are split.</p>}
            {graded && filled.length > 0 && marks > 0 && gap !== 0 && <p className={ui.breakdownNote} data-tone={gap < 0 ? 'over' : undefined}>
              <CircleAlert size={16} aria-hidden="true" />
              {tidy(allocatedMarks)} of {tidy(marks)} marks allocated, {tidy(Math.abs(gap))} {gap > 0 ? 'left' : 'over'}.
            </p>}
          </section>

          {issues.length > 0 && <section className={ui.todoList} ref={todoRef} aria-live="polite">
            <h3>Finish these to save the {noun}</h3>
            <ul>{issues.map(issue => <li key={issue}>
              <button type="button" onClick={() => { setExpanded(false); onIssueClick(issue); }}>
                {issue}<ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>)}</ul>
          </section>}

          {hasText(data.description) && <section className={ui.details}><h3>Description</h3><Rich html={data.description} /></section>}
          {hasText(data.instructions) && <section className={ui.details}><h3>Instructions</h3><Rich html={data.instructions} /></section>}
          {([['Availability', availability], ['Configuration', configuration]] as [string, [string, React.ReactNode][]][]).map(([heading, rows]) =>
            rows.length > 0 && <section key={heading} className={ui.details}>
              <h3>{heading}</h3>
              <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            </section>)}
        </div>
      </div></div>
    </aside>
  </>;
}
