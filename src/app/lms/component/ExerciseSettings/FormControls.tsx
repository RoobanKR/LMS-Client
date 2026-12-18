'use client';
// Building blocks of the practice / assignment settings screen (ExerciseSettings):
// label-on-top fields, native selects, number boxes, − / + steppers, switches and
// "label left, control right" setting rows. Styles: SettingsScreen.module.css.
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleAlert, Info, Lock, Minus, Plus, TriangleAlert } from 'lucide-react';
import ui from './SettingsScreen.module.css';
import { SettingsHelp } from './SettingsHelp';

export interface Choice { value: string; label: string; /** Stands for "nothing picked yet", shown greyed. */ empty?: boolean }

/** The "?" shows up while the pointer or focus is on its field, so the labels stay quiet. */
const Help = ({ content }: { content?: string }) => (content ? <span className={ui.help}><SettingsHelp content={content} /></span> : null);
const Star = () => <span className={ui.star} aria-label="required">*</span>;

// ── Field — label, control, then one line under it (the error wins over the note) ──
export function Field({ label, htmlFor, help, required, note, error, span = 12, children }: {
  label: React.ReactNode; htmlFor?: string; help?: string; required?: boolean;
  note?: React.ReactNode; error?: string; span?: 3 | 4 | 6 | 8 | 9 | 12; children: React.ReactNode;
}) {
  return <div className={ui.field} data-span={span}>
    <div className={ui.fieldHead}>
      <label htmlFor={htmlFor}>{label}{required && <Star />}</label>
      <Help content={help} />
    </div>
    {children}
    {error ? <p className={ui.error} role="alert">{error}</p> : note ? <p className={ui.note}>{note}</p> : null}
  </div>;
}

// ── SelectBox — a native select with our own chevron ──
export function SelectBox({ id, value, options, onChange, onBlur, disabled, invalid, placeholder, ariaLabel }: {
  id?: string; value: string; options: Choice[]; onChange: (value: string) => void; onBlur?: () => void;
  disabled?: boolean; invalid?: boolean; placeholder?: string; ariaLabel?: string;
}) {
  const current = options.find(option => option.value === value);
  return <span className={ui.select}>
    <select id={id} value={value} disabled={disabled} aria-label={ariaLabel} aria-invalid={invalid || undefined}
      data-empty={!current || current.empty || undefined}
      onChange={event => onChange(event.target.value)} onBlur={onBlur}>
      {!current && <option value={value} disabled hidden>{placeholder || 'Select…'}</option>}
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    {disabled ? <Lock size={14} aria-hidden="true" /> : <ChevronDown size={17} aria-hidden="true" />}
  </span>;
}

/** SelectBox with the prop shape EvaluationMethodConfig asks its host for. */
export const MenuSelect: React.FC<{
  value: string; options: Choice[]; onChange: (value: string) => void;
  placeholder?: string; disabled?: boolean; error?: string; touched?: boolean; className?: string;
}> = ({ value, options, onChange, placeholder, disabled, error, touched }) => <>
  <SelectBox value={value} options={options} onChange={onChange} placeholder={placeholder}
    disabled={disabled} invalid={!!error && !!touched} />
  {error && touched && <p className={ui.error} role="alert">{error}</p>}
</>;

// ── Typed numbers ──
// Text stays as typed while the field has focus; a valid number is reported on every
// keystroke, and blur / Enter clamps it to min–max. 0 reads as an empty field.
const shown = (n: number) => (!n ? '' : String(Math.round(n * 100) / 100));

function useNumberField({ value, onChange, onBlur, min, max, integer, zero = '', waitForBlur }: {
  value: number; onChange: (value: number) => void; onBlur?: () => void;
  min: number; max: number; integer?: boolean; zero?: string;
  /** An emptied field keeps its last number until focus leaves it. */
  waitForBlur?: boolean;
}) {
  const [raw, setRaw] = useState(shown(value) || zero);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setRaw(shown(value) || zero); }, [value, zero]);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const commit = () => {
    focused.current = false;
    const parsed = parseFloat(raw);
    const next = clamp(isNaN(parsed) ? 0 : parsed);
    setRaw(shown(next) || zero);
    if (next !== value) onChange(next);
    onBlur?.();
  };
  const step = (delta: number) => {
    const next = clamp((parseFloat(raw) || 0) + delta);
    setRaw(shown(next) || zero);
    if (next !== value) onChange(next);
  };
  return {
    step,
    input: {
      type: 'text' as const,
      inputMode: integer ? 'numeric' as const : 'decimal' as const,
      value: raw,
      onFocus: () => { focused.current = true; },
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        const text = event.target.value;
        if (!(integer ? /^\d*$/ : /^\d*\.?\d*$/).test(text)) return;
        focused.current = true;
        setRaw(text);
        const parsed = parseFloat(text);
        if (isNaN(parsed)) { if (!waitForBlur) onChange(0); }
        else if (parsed >= min && parsed <= max) onChange(parsed);
      },
      onBlur: commit,
      onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          step(event.key === 'ArrowUp' ? 1 : -1);
        }
      },
    },
  };
}

export function NumberBox({ id, value, onChange, onBlur, min = 0, max = 10000, integer, suffix, placeholder, zero, disabled, invalid, ariaLabel }: {
  id?: string; value: number; onChange: (value: number) => void; onBlur?: () => void;
  min?: number; max?: number; integer?: boolean; suffix?: string; placeholder?: string;
  /** What 0 reads as. Left out, a 0 shows as an empty field. */
  zero?: string;
  disabled?: boolean; invalid?: boolean; ariaLabel?: string;
}) {
  const { input } = useNumberField({ value, onChange, onBlur, min, max, integer, zero });
  return <span className={ui.number} data-invalid={invalid || undefined}>
    <input {...input} id={id} placeholder={placeholder} disabled={disabled} aria-label={ariaLabel} aria-invalid={invalid || undefined} />
    {suffix && <span aria-hidden="true">{suffix}</span>}
  </span>;
}

export function Stepper({ value, onChange, onBlur, min = 0, max = 1000, label, disabled, invalid, waitForBlur }: {
  value: number; onChange: (value: number) => void; onBlur?: () => void; min?: number; max?: number;
  label: string; disabled?: boolean; invalid?: boolean; waitForBlur?: boolean;
}) {
  const { input, step } = useNumberField({ value, onChange, min, max, integer: true, zero: '0', waitForBlur });
  return <span className={ui.stepper} role="group" aria-label={label}
    data-invalid={invalid || undefined} data-disabled={disabled || undefined}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onBlur?.(); }}>
    <button type="button" aria-label={`Decrease ${label}`} disabled={disabled || value <= min} onClick={() => step(-1)}>
      <Minus size={15} aria-hidden="true" />
    </button>
    <input {...input} aria-label={label} aria-invalid={invalid || undefined} disabled={disabled} />
    <button type="button" aria-label={`Increase ${label}`} disabled={disabled || value >= max} onClick={() => step(1)}>
      <Plus size={15} aria-hidden="true" />
    </button>
  </span>;
}

/** Read-only value with a lock: ids and marks that are worked out for the trainer. */
export function LockedValue({ id, value, ariaLabel }: { id?: string; value: string; ariaLabel?: string }) {
  return <span className={ui.locked}>
    <Lock size={16} aria-hidden="true" />
    <input id={id} value={value} readOnly aria-label={ariaLabel} />
  </span>;
}

export function Switch({ id, checked, onChange, label, disabled }: {
  id?: string; checked: boolean; onChange: (checked: boolean) => void; label?: string; disabled?: boolean;
}) {
  return <button id={id} type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
    className={ui.switch} onClick={() => onChange(!checked)}><span aria-hidden="true" /></button>;
}

export function Segmented({ value, options, onChange, label }: {
  value: string; options: { value: string; label: string; icon?: React.ReactNode }[];
  onChange: (value: string) => void; label: string;
}) {
  return <div className={ui.segmented} role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value}
      onClick={() => onChange(option.value)}>{option.icon}{option.label}</button>)}
  </div>;
}

// ── Setting rows — what it is on the left, the control on the right ──
export function SettingList({ children }: { children: React.ReactNode }) {
  return <div className={ui.settingList}>{children}</div>;
}

export function SettingRow({ label, help, required, note, off, tall, children }: {
  label: string; help?: string; required?: boolean; note?: React.ReactNode;
  /** Greyed out until something above it is fixed. */
  off?: boolean;
  /** The control is several lines high: keep the label at its top. */
  tall?: boolean; children: React.ReactNode;
}) {
  return <div className={ui.settingRow} inert={off || undefined} data-off={off || undefined} data-tall={tall || undefined}>
    <div className={ui.settingText}>
      <div className={ui.settingLabel}><span>{label}{required && <Star />}</span><Help content={help} /></div>
      {note && <p>{note}</p>}
    </div>
    <div className={ui.settingControl}>{children}</div>
  </div>;
}

/** Title of a block inside a section ("Questions & scoring"), with room on its right. */
export function BlockHead({ title, help, required, children }: { title: string; help?: string; required?: boolean; children?: React.ReactNode }) {
  return <div className={ui.blockHead}>
    <h4><span>{title}{required && <Star />}</span><Help content={help} /></h4>
    {children}
  </div>;
}

/** Quiet one-line explanation with an ⓘ. */
export function Hint({ children }: { children: React.ReactNode }) {
  return <p className={ui.hint}><Info size={16} aria-hidden="true" /><span>{children}</span></p>;
}

export function Callout({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'bad'; children: React.ReactNode }) {
  const Icon = tone === 'info' ? Info : tone === 'warn' ? TriangleAlert : CircleAlert;
  return <div className={ui.callout} data-tone={tone} role={tone === 'bad' ? 'alert' : undefined}>
    <Icon size={17} aria-hidden="true" /><div>{children}</div>
  </div>;
}
