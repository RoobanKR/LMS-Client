import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Film,
  FileInput,
  FileText,
  Link,
  Sparkles,
  User,
  Users,
  UserCheck,
  Info,
  Image as ImageIcon,
  FileArchive,
  StickyNote,
  Bot,
  HelpCircle,
  Code2,
  PenLine,
  Hand,
  BarChart3,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { getToken } from '@/lib/session';
import { getInstitutionResourceSettings } from '@/app/lms/pages/usermanagement/api/userService';
import { ALL_POLLS, POLL_KINDS, pollKindsOn, type PollKind } from '@/app/lms/pages/courses/coursesdetailedview/components/poll/pollKinds';
import { ABOUT_POLL } from '@/app/lms/pages/courses/coursesdetailedview/components/poll/PollPicker';
import { DEFAULT_MAX_SIZE_MB } from '../utils/constants';

// ─── Types ───────────────────────────────────────────────────────────────────

interface FileResource {
  enabled: boolean;
  maxSize: number;
  allowedFormats?: string[];
  aiChat?: boolean;
  aiSummary?: boolean;
  notes?: boolean;
  // PPT only — how trainers and students see the deck (see PPT_VIEWERS)
  viewer?: PptViewer;
  // PPT / PDF — what the trainer may add by right-clicking a slide / page:
  // MCQ (a quiz pop-up; on unless turned off) and Exercise (coding questions
  // in the course's languages, tried in a small pop-up with Run; off by default)
  mcq?: boolean;
  exercise?: boolean;
  // … and the kinds of poll the trainer may create there (see PollOptions)
  pollKinds?: string[];
  // PPT / PDF / Word / Video — in class students are on the trainer's slide or
  // page, and no further in a video than the trainer has been. The trainer's viewer then
  // has the same switch, to let them on (off by default)
  strictMode?: boolean;
  // PPT / PDF — a Whiteboard button in the trainer's viewer: a board under the
  // slide / page to write on, seen live by the class (off by default)
  whiteboard?: boolean;
  // Every type — a Raise hand button for the students, and the list of raised
  // hands for the trainers only (off by default)
  privateHelp?: boolean;
}

type PptViewer = 'default' | 'libreoffice' | 'office';

// PPT › Viewer. Default keeps today's slide images; LibreOffice plays the
// deck's animations with our Prev / Next; Office Online is Microsoft's viewer.
const PPT_VIEWERS: { value: PptViewer; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 'libreoffice', label: 'LibreOffice' },
  { value: 'office', label: 'Microsoft Office Online viewer' },
];

interface SimpleResource {
  enabled: boolean;
}

interface ResourceConfigType {
  video?: FileResource;
  ppt?: FileResource;
  pdf?: FileResource;
  word?: FileResource;
  image?: FileResource;
  zip?: FileResource;
  url?: SimpleResource & { privateHelp?: boolean };
  aiChat?: SimpleResource;
  aiSummary?: SimpleResource;
  notes?: SimpleResource;
  ai?: SimpleResource;
  autoQuestionGenerate?: SimpleResource;
}

interface PedagogyResources {
  iDo: ResourceConfigType;
  weDo: ResourceConfigType;
  youDo: ResourceConfigType;
}

// A Service Mapping's Step 3 (Resources) selection. Carries the same shape as
// `resourcesType` itself (see ServiceMappingModel.resourceDefaults), but only
// the `enabled` flag is read here, and the mapping's own type declares every
// field optional — so the phases are taken as unknown and narrowed at the point
// of use rather than restated in a way the two shapes would have to keep
// agreeing on.
export type MappingResources = {
  iDo?: unknown;
  weDo?: unknown;
  youDo?: unknown;
};

// One phase of the above, reduced to the only question asked of it.
type MappingPhaseConfig = Record<string, { enabled?: boolean } | undefined>;

interface ValidationErrors {
  resourceType?: string;
}

interface ResourceTypeSectionProps {
  formData: {
    iDo: string[];
    weDo: string[];
    youDo: string[];
    resourcesType: PedagogyResources;
    aiChatGlobal: boolean;
  };
  setFormData: (updater: (prev: any) => any) => void;
  validationErrors: ValidationErrors;
  setValidationErrors: (updater: (prev: any) => any) => void;
  // Course Setup gates each tab behind "pick your pedagogy methods first" —
  // a course cannot attach resources to activities it doesn't run. The Map
  // Service wizard has no pedagogy methods at all (it's setting DEFAULTS for
  // courses created later), so it turns the guard off and shows every tab.
  requirePedagogySelection?: boolean;
  // The Step 3 (Resources) selection of the mapping this course belongs to.
  // Passed by Course Setup only: it narrows the rows below to the types that
  // mapping picked, on top of the institution's own gating. Absent (the Map
  // Service wizard itself, the legacy add-course popup) → no narrowing.
  mappingResources?: MappingResources | null;
  // Notes / AI, the "Student Used Feature" pair. Course Setup offers them; the
  // Map Service wizard does not, because the mapping is choosing which resource
  // TYPES its courses start with and these two are per-course student features
  // rather than defaults worth carrying at mapping level. Default true so every
  // existing call site is untouched.
  showStudentFeatures?: boolean;
}

type TabKey = 'iDo' | 'weDo' | 'youDo';

// ─── Enable checkbox ─────────────────────────────────────────────────────────
// Every resource is switched on by a CHECKBOX, not a slider. A row is a thing
// you either include or you don't, and a tick says that in the vocabulary the
// rest of these forms already use (the AI options beside it, the pedagogy
// pickers above it) — a switch read as a setting being "live" rather than as a
// resource being selected.

const CheckBox: React.FC<{
  checked: boolean;
  onChange: () => void;
  color?: string;
  label: string;
}> = ({ checked, onChange, color = '#c2540f', label }) => (
  <input
    type="checkbox"
    checked={checked}
    onChange={onChange}
    aria-label={label}
    style={{ width: 16, height: 16, accentColor: color, flexShrink: 0, cursor: 'pointer' }}
  />
);

// (The On/Off status pill went with the switches: a ticked box already says
// "on", and the pill beside it was the same fact twice.)

// ─── Inline option (AI Chat / AI Summary / Notes) ────────────────────────────
// Sits in the resource's own row, on a single line beneath its name, and only
// while that resource is ticked — no panel that has to be expanded to answer.

const InlineOption: React.FC<{
  label: string;
  checked: boolean;
  // Of an option that stands for several: some of them are ticked, not all
  partly?: boolean;
  onChange: () => void;
  icon?: React.ReactNode;
  color?: string;
  title?: string;
}> = ({ label, checked, partly = false, onChange, icon, color = '#c2540f', title }) => (
  <label
    title={title}
    style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      minWidth: 0, cursor: 'pointer', whiteSpace: 'nowrap',
    }}
  >
    <input
      type="checkbox"
      ref={(box) => { if (box) box.indeterminate = partly; }}
      checked={checked}
      onChange={onChange}
      style={{ width: 14, height: 14, accentColor: color, flexShrink: 0, cursor: 'pointer' }}
    />
    {icon ?? <Sparkles size={11} color={color} />}
    <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--color-text-primary)' }}>
      {label}
    </span>
  </label>
);

// Private help — the same option on every resource type
const PrivateHelpOption: React.FC<{ on?: boolean; onChange: () => void }> = ({ on, onChange }) => (
  <InlineOption label="Private help" checked={on === true} onChange={onChange} icon={<Hand size={11} color="#C2410C" />} />
);

// Poll — a tick for each kind of poll. The trainer's "Create a poll" window shows
// the ticked ones only; with none ticked there is no Create Poll. "Poll" itself
// ticks or unticks them all.
const PollOptions: React.FC<{ type: string; on: PollKind[]; onChange: (kinds: PollKind[]) => void }> = ({ type, on, onChange }) => {
  const all = on.length === ALL_POLLS.length;
  return (
    <div
      role="group"
      aria-label={`${type} polls`}
      style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexBasis: '100%', paddingLeft: 64 }}
      // Between the options: nothing, not the row's tick
      onClick={(e) => { if (!e.currentTarget.contains((e.target as HTMLElement).closest('label'))) e.preventDefault(); }}
    >
      <InlineOption
        label="Poll"
        checked={all}
        partly={on.length > 0 && !all}
        onChange={() => onChange(all ? [] : ALL_POLLS)}
        icon={<BarChart3 size={11} color="#EA580C" />}
        title={all ? 'Untick all kinds' : 'Tick all kinds'}
      />
      <div style={{ display: 'grid', flex: 1, minWidth: 0, gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', justifyItems: 'start', gap: '7px 14px', paddingLeft: 16, borderLeft: '1px solid var(--color-border-tertiary, #E5E7EB)' }}>
        {ALL_POLLS.map((kind) => {
          const { label, icon: Icon, colour } = POLL_KINDS[kind];
          return (
            <InlineOption
              key={kind}
              label={label}
              checked={on.includes(kind)}
              onChange={() => onChange(ALL_POLLS.filter((k) => (k === kind) !== on.includes(k)))}
              icon={<Icon size={12} color={colour} style={{ flexShrink: 0 }} />}
              title={ABOUT_POLL[kind].use}
            />
          );
        })}
      </div>
    </div>
  );
};

// ─── File Resource Row (Video / PPT / PDF) ────────────────────────────────────

// The server takes uploads up to 100 MB per file (server.js fileUpload limit).
const UPLOAD_LIMIT_MB = 100;

// The file types whose viewers let the trainer add MCQs and exercises
// (right-click a slide / page, or a moment of a video) — and the ones a class
// goes through step by step, so Strict mode too.
const HAS_MCQ_EXERCISE: string[] = ['ppt', 'pdf', 'video', 'word'];

const FileResourceRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  description: string;
  iconBg: string;
  resource?: FileResource;
  onToggle: () => void;
  onMaxSizeChange: (val: number) => void;
  onAiChatToggle: () => void;
  onAiSummaryToggle: () => void;
  onNotesToggle: () => void;
  // Shown when no size has been saved for this type yet.
  defaultMaxSize: number;
  // The Super Admin's size for this type — the base. A course can set more
  // or less, up to what the server takes. undefined → settings still loading.
  baseSize?: number;
  // Super Admin-granted gates for this specific type.
  allowAiChat?: boolean;
  allowAiSummary?: boolean;
  allowNotes?: boolean;
  // PPT only: shows the Viewer radios under the Max size line
  onViewerChange?: (viewer: PptViewer) => void;
  // PPT / PDF only: the slide MCQ and slide Exercise switches
  onMcqToggle?: () => void;
  onExerciseToggle?: () => void;
  // … and Word / Video: the kinds of poll, on the line under them
  onPollsChange?: (kinds: PollKind[]) => void;
  onWhiteboardToggle?: () => void;
  onPrivateHelpToggle: () => void;
  // PPT / PDF / Word / Video: the Strict mode switch, on the row's last line
  onStrictToggle?: () => void;
}> = ({
  icon, label, description, iconBg,
  resource,
  onToggle, onMaxSizeChange, onAiChatToggle, onAiSummaryToggle, onNotesToggle,
  defaultMaxSize, baseSize, allowAiChat = true, allowAiSummary = true, allowNotes = true,
  onViewerChange, onMcqToggle, onExerciseToggle, onPollsChange, onWhiteboardToggle, onPrivateHelpToggle, onStrictToggle,
}) => {
  const enabled = resource?.enabled ?? false;
  // A base above the server limit (Video's 500) stays allowed, as before.
  const ceiling = Math.max(UPLOAD_LIMIT_MB, baseSize ?? 0);
  const maxSize = resource?.maxSize && resource.maxSize > 0 ? resource.maxSize : defaultMaxSize;
  // What is typed while editing, so the box can be cleared and retyped;
  // null shows the saved size.
  const [sizeDraft, setSizeDraft] = useState<string | null>(null);

  /* ONE row per resource.
   *
   * Tick the box and the row itself grows the answers that follow from it —
   * the size cap and the AI options — instead of an expand/collapse panel
   * underneath. That panel meant a chevron, an auto-open effect, a remembered
   * expanded flag, and two clicks to see whether a ticked resource had AI on.
   * Everything is in the row now, so it can be READ rather than opened.
   *
   * The extras take one line of their own under the name; on a pane too
   * narrow for that line they wrap rather than being squeezed. */
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
        padding: '9px 14px',
        borderBottom: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
        background: enabled ? 'var(--color-background-secondary, #F9FAFB)' : 'transparent',
        cursor: 'pointer',
      }}
    >
      <CheckBox checked={enabled} onChange={onToggle} label={label} />

      <div
        style={{
          width: 28, height: 28, borderRadius: 7,
          background: iconBg,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {icon}
      </div>

      <div style={{ minWidth: 120, flex: '1 1 140px' }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text-primary)' }}>{label}</div>
        <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 1 }}>{description}</div>
      </div>

      {/* Everything past here belongs to a TICKED resource: an untouched row
          shows the question, not its settings. It sits on its own line UNDER
          the name — `flexBasis: 100%` forces the break in the wrapping row —
          indented to start where the label text does (checkbox 16 + gap 10 +
          icon 28 + gap 10), so the settings read as belonging to it. */}
      {enabled && (
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 16,
            flexWrap: 'wrap', flexBasis: '100%', paddingLeft: 64,
          }}
          // The row is a <label>, so a click anywhere in it toggles the
          // resource. These controls are their own answers — stop the click
          // before it reaches the label and unticks the row under them.
          onClick={(e) => e.stopPropagation()}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>Max size</span>
            <Input
              type="number"
              min={0.5}
              max={ceiling}
              step={0.5}
              value={sizeDraft ?? maxSize}
              aria-label={`${label} maximum file size in MB`}
              onChange={e => {
                setSizeDraft(e.target.value);
                const mb = parseFloat(e.target.value);
                if (mb > 0) onMaxSizeChange(Math.min(mb, ceiling));
              }}
              onBlur={() => setSizeDraft(null)}
              style={{ width: 64, height: 26, fontSize: 12, padding: '0 6px' }}
            />
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
              MB ({baseSize ? `base ${baseSize}, ` : ''}up to {ceiling})
            </span>
          </span>

          {allowAiChat && (
            <InlineOption label="AI Chat" checked={resource?.aiChat ?? false} onChange={onAiChatToggle} />
          )}
          {allowAiSummary && (
            <InlineOption label="AI Summary" checked={resource?.aiSummary ?? false} onChange={onAiSummaryToggle} />
          )}
          {allowNotes && (
            <InlineOption
              label="Notes"
              checked={resource?.notes ?? false}
              onChange={onNotesToggle}
              icon={<StickyNote size={11} color="#639922" />}
            />
          )}
          {onMcqToggle && (
            <InlineOption
              label="MCQ"
              checked={resource?.mcq !== false}
              onChange={onMcqToggle}
              icon={<HelpCircle size={11} color="#EA580C" />}
            />
          )}
          {onExerciseToggle && (
            <InlineOption
              label="Exercise"
              checked={resource?.exercise === true}
              onChange={onExerciseToggle}
              icon={<Code2 size={11} color="#1D4ED8" />}
            />
          )}
          <PrivateHelpOption on={resource?.privateHelp} onChange={onPrivateHelpToggle} />
          {onWhiteboardToggle && (
            <InlineOption
              label="Whiteboard"
              checked={resource?.whiteboard === true}
              onChange={onWhiteboardToggle}
              icon={<PenLine size={11} color="#0F766E" />}
            />
          )}
        </div>
      )}

      {enabled && onPollsChange && <PollOptions type={label} on={pollKindsOn(resource)} onChange={onPollsChange} />}

      {enabled && onViewerChange && (
        <div
          role="radiogroup"
          aria-label={`${label} viewer`}
          style={{
            display: 'flex', alignItems: 'center', gap: 16,
            flexWrap: 'wrap', flexBasis: '100%', paddingLeft: 64,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>Viewer</span>
          {PPT_VIEWERS.map(option => (
            <label key={option.value} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              <input
                type="radio"
                name={`${label}-viewer`}
                checked={(resource?.viewer || 'default') === option.value}
                onChange={() => onViewerChange(option.value)}
                style={{ width: 14, height: 14, accentColor: '#c2540f', cursor: 'pointer', margin: 0 }}
              />
              <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--color-text-primary)' }}>{option.label}</span>
            </label>
          ))}
          {/* Strict mode says the same on its own line */}
          {resource?.whiteboard && !resource.strictMode && resource.viewer === 'office' && (
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
              With Whiteboard, slides show as images so the drawing stays on its slide
            </span>
          )}
        </div>
      )}

      {enabled && onStrictToggle && (
        <div
          style={{ display: 'flex', flexBasis: '100%', paddingLeft: 64 }}
          // Beside the switch: nothing, not the row's tick
          onClick={(e) => { if (e.target === e.currentTarget) e.preventDefault(); }}
        >
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', cursor: 'pointer' }}>
            <Switch
              checked={resource?.strictMode === true}
              onCheckedChange={onStrictToggle}
              aria-label={`${label} strict mode`}
              className="data-[state=checked]:bg-[#c2540f] data-[state=unchecked]:bg-gray-300"
            />
            <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--color-text-primary)' }}>Strict mode</span>
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
              {/video/i.test(label) ? <>In class, students can&apos;t go ahead of the trainer</> : <>In class, students stay on the trainer&apos;s {label === 'PPT' ? 'slide' : 'page'}; after it, they can open up to where the trainer closed</>}
              {resource?.strictMode && resource.viewer === 'office' && ' · Slides show as images, Office Online can’t be held'}
            </span>
          </label>
        </div>
      )}
    </label>
  );
};

// ─── Simple Resource Row (URL / Notes / AI Chat / AI Summary) ─────────────────

const SimpleResourceRow: React.FC<{
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
  // URL / Link: its option, on the line under the name while ticked
  option?: React.ReactNode;
}> = ({ icon, iconBg, label, description, enabled, onToggle, option }) => (
  // Same row shape as the file resources — tick to include — so the list reads
  // as one list. These types carry no size or AI options of their own, so the
  // row simply ends after its name.
  <label
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      flexWrap: option ? 'wrap' : undefined,
      padding: '9px 14px',
      borderBottom: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
      background: enabled ? 'var(--color-background-secondary, #F9FAFB)' : 'transparent',
      cursor: 'pointer',
    }}
  >
    <CheckBox checked={enabled} onChange={onToggle} label={label} />
    <div
      style={{
        width: 28, height: 28, borderRadius: 7,
        background: iconBg,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {icon}
    </div>
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text-primary)' }}>{label}</div>
      <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 1 }}>{description}</div>
    </div>
    {enabled && option && (
      <div style={{ display: 'flex', flexBasis: '100%', paddingLeft: 64 }} onClick={(e) => e.stopPropagation()}>{option}</div>
    )}
  </label>
);

// ─── Student Feature Card (Notes / AI) ─────────────────────────────────────────
// Compact, individually-bordered card — mirrors the Super Admin's Resource
// Management "Student Used Feature" cards so course setup reads the same way.

const StudentFeatureCard: React.FC<{
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
  accent: string;
}> = ({ icon, iconBg, label, description, enabled, onToggle, accent }) => (
  // A card, not a row, but the same question — so the same tick. Whole card
  // clickable via the <label>, like every resource row above it.
  <label
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      padding: '12px 14px',
      border: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
      borderBottom: `2px solid ${accent}`,
      borderRadius: 10,
      background: 'var(--color-background-primary, #fff)',
      cursor: 'pointer',
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <div
        style={{
          width: 30, height: 30, borderRadius: 7,
          background: iconBg,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)' }}>{label}</div>
        <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 1 }}>{description}</div>
      </div>
    </div>
    <CheckBox checked={enabled} onChange={onToggle} label={label} />
  </label>
);

// ─── Tab Badge ────────────────────────────────────────────────────────────────

const TabBadge: React.FC<{ count: number }> = ({ count }) => (
  <span
    style={{
      fontSize: 10,
      padding: '2px 6px',
      borderRadius: 8,
      fontWeight: 500,
      background: count > 0 ? '#EEEDFE' : 'var(--color-background-secondary, #F5F5F5)',
      color: count > 0 ? '#534AB7' : '#9CA3AF',
      border: `0.5px solid ${count > 0 ? '#AFA9EC' : 'transparent'}`,
      transition: 'all 0.15s',
    }}
  >
    {count} active
  </span>
);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function countActive(cfg: ResourceConfigType): number {
  return Object.values(cfg).filter(v => v?.enabled).length;
}

// ─── Main Component ───────────────────────────────────────────────────────────

const ResourceTypeSection: React.FC<ResourceTypeSectionProps> = ({
  formData,
  setFormData,
  validationErrors,
  setValidationErrors,
  requirePedagogySelection = true,
  mappingResources = null,
  showStudentFeatures = true,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('iDo');
  // Whether this tab's "pick pedagogy methods first" empty state applies.
  const needsPedagogy = (list: string[]) => requirePedagogySelection && list.length === 0;

  const rt = formData.resourcesType;

  // This institution's Resource Management config (set by the Super Admin).
  // Every row below is derived from it — a course can only offer a resource
  // the Super Admin enabled. undefined while loading (→ show everything, so
  // the form never looks empty mid-fetch).
  const institutionId = typeof window !== 'undefined' ? localStorage.getItem('smartcliff_institution') : null;
  const { data: resourceSettings } = useQuery({
    queryKey: ['institution-resource-settings', institutionId],
    queryFn: () => getInstitutionResourceSettings(institutionId as string, getToken() || ''),
    enabled: !!institutionId,
    // Super-admin config that changes rarely. This section unmounts whenever
    // its collapsible closes, and the old staleTime 0 + refetchOnMount
    // 'always' refired the request on EVERY expand (with a flash of
    // "everything allowed" rows mid-fetch). One minute of freshness kills the
    // per-expand refires; refetchOnMount true still revalidates once stale.
    staleTime: 60_000,
    refetchOnMount: true,
  });
  const iDoTypes = resourceSettings?.iDo?.types;
  // Word came after the Super Admin catalog: an institution config saved
  // before it has no `word` entry, so there Word follows PDF.
  const adminKeyOf = (superAdminKey: string) =>
    superAdminKey === 'word' && iDoTypes && !iDoTypes.word ? 'pdf' : superAdminKey;
  // `videos` is the Super Admin's key; the course form stores it as `video`.
  const allowIDo = (superAdminKey: string) =>
    iDoTypes ? !!iDoTypes[adminKeyOf(superAdminKey)]?.enabled : true;
  // The Super Admin's per-type config (max size + which AI toggles it grants).
  // undefined while loading → rows fall back to "everything allowed".
  const adminCfgFor = (superAdminKey: string) => iDoTypes?.[adminKeyOf(superAdminKey)];

  // ─── Mapping narrowing ───
  // Two gates stack: the institution decides what MAY be offered at all, then
  // the course's mapping decides which of those this course actually gets.
  //
  // A phase whose mapping config has nothing enabled counts as "never
  // configured" and is left unnarrowed. The server normaliser writes every key
  // out as `enabled: false`, so without this every mapping saved before Step 3
  // existed — or simply skipped past it — would hand its courses an empty form
  // with no way to fill it.
  const mappingCfgFor = (phase: TabKey): MappingPhaseConfig | null => {
    const cfg = mappingResources?.[phase];
    if (!cfg || typeof cfg !== 'object') return null;
    const phaseCfg = cfg as MappingPhaseConfig;
    return Object.values(phaseCfg).some((v) => v?.enabled) ? phaseCfg : null;
  };
  // A row survives when the mapping picked it — or when this course already has
  // it switched on, so a type the mapping dropped after the course was set up
  // stays visible and can be turned off, rather than lingering enabled behind a
  // row that no longer renders.
  const enabledHere = (phase: TabKey, key: string) =>
    Boolean((rt[phase] as Record<string, { enabled?: boolean } | undefined>)?.[key]?.enabled);
  const mappingAllows = (phase: TabKey, key: string) => {
    const cfg = mappingCfgFor(phase);
    if (!cfg) return true;
    // A mapping saved before Word existed has no `word` entry: Word follows PDF there.
    const mappedKey = key === 'word' && !cfg.word ? 'pdf' : key;
    return Boolean(cfg[mappedKey]?.enabled) || enabledHere(phase, key);
  };
  // Which gate emptied the list decides where the user has to go to fix it, so
  // the empty state must not blame the institution for the mapping's choice.
  const emptyMessage = (phase: TabKey) =>
    mappingCfgFor(phase)
      ? 'No resource types are enabled for this course in its service mapping'
      : 'No resource types are enabled for this institution';

  // ─── I Do upload rows, in Super Admin catalog order ───
  // `kind: 'file'` rows get max-size + AI Chat/AI Summary sub-config, each
  // capped/gated by what the Super Admin granted for that specific type.
  // `kind: 'simple'` rows are a bare on/off toggle.
  const I_DO_ROWS = [
    { key: 'video', adminKey: 'videos', kind: 'file', label: 'Video', description: 'Upload lecture or tutorial videos', icon: <Film size={14} color="#7F77DD" />, iconBg: '#EEEDFE' },
    { key: 'ppt', adminKey: 'ppt', kind: 'file', label: 'PPT', description: 'Upload presentation slides', icon: <FileInput size={14} color="#E24B4A" />, iconBg: '#FCEBEB' },
    { key: 'pdf', adminKey: 'pdf', kind: 'file', label: 'PDF', description: 'Upload PDF documents', icon: <FileText size={14} color="#378ADD" />, iconBg: '#E6F1FB' },
    { key: 'word', adminKey: 'word', kind: 'file', label: 'Word', description: 'Upload Word documents (.doc, .docx)', icon: <FileText size={14} color="#2B579A" />, iconBg: '#E8EEF8' },
    { key: 'image', adminKey: 'image', kind: 'file', label: 'Image', description: 'Upload image files', icon: <ImageIcon size={14} color="#1D9E75" />, iconBg: '#E1F5EE' },
    { key: 'zip', adminKey: 'zip', kind: 'file', label: 'ZIP / RAR', description: 'Upload compressed files', icon: <FileArchive size={14} color="#EF9F27" />, iconBg: '#FAEEDA' },
    { key: 'url', adminKey: 'url', kind: 'simple', label: 'URL / Link', description: 'Share external web resources', icon: <Link size={14} color="#1D9E75" />, iconBg: '#E1F5EE' },
  ]
    .filter((r) => allowIDo(r.adminKey) && mappingAllows('iDo', r.key))
    .map((r) => ({ ...r, adminCfg: adminCfgFor(r.adminKey) }));

  // ─── Student Used Feature — Notes / AI ───
  // Shown as their own compact-card section, mirroring the Super Admin's
  // Resource Management "Student Used Feature" grouping, instead of sitting
  // inline with the upload types above.
  const I_DO_STUDENT_FEATURE_ROWS = [
    { key: 'notes', adminKey: 'notes', label: 'Notes', description: 'Downloadable study notes for students', icon: <StickyNote size={14} color="#c2540f" />, iconBg: '#EAF3DE', accent: '#c2540f' },
    { key: 'ai', adminKey: 'ai', label: 'AI', description: 'AI-generated content for students', icon: <Bot size={14} color="#534AB7" />, iconBg: '#EEEDFE', accent: '#7F77DD' },
  ].filter((r) => allowIDo(r.adminKey) && mappingAllows('iDo', r.key));

  // Hidden wholesale where the caller has no use for them. Kept as an empty
  // list rather than a flag at each site, so the section's own "is there
  // anything to show" check stays the single source of that answer.
  const STUDENT_FEATURE_ROWS = showStudentFeatures ? I_DO_STUDENT_FEATURE_ROWS : [];

  // ─── We Do / You Do rows ───
  // The Super Admin exposes exactly two per-phase features, so these panels
  // mirror them one-for-one rather than carrying their own type list.
  const phaseRows = (phase: 'weDo' | 'youDo') => {
    const cfg = resourceSettings?.[phase];
    const label = phase === 'weDo' ? 'guided practice' : 'independent practice';
    return [
      { key: 'aiChat', allowed: cfg ? !!cfg.aiAssistant : true, label: 'AI Assistant', description: `AI-powered assistant for ${label}`, icon: <Sparkles size={14} color="#c2540f" />, iconBg: '#FAEEDA' },
      { key: 'autoQuestionGenerate', allowed: cfg ? !!cfg.autoQuestionGenerate : true, label: 'Auto Question Generate', description: `Auto-generate questions for ${label}`, icon: <HelpCircle size={14} color="#c2540f" />, iconBg: '#E1F5EE' },
    ].filter((r) => r.allowed && mappingAllows(phase, r.key));
  };
  const WE_DO_ROWS = phaseRows('weDo');
  const YOU_DO_ROWS = phaseRows('youDo');

  // Generic updater for iDo file resources (and the link's one option)
  const updateIDoFile = (
    key: 'video' | 'ppt' | 'pdf' | 'word' | 'image' | 'zip' | 'url',
    patch: Partial<FileResource>
  ) => {
    setFormData((prev: any) => ({
      ...prev,
      resourcesType: {
        ...prev.resourcesType,
        iDo: {
          ...prev.resourcesType.iDo,
          [key]: { ...prev.resourcesType.iDo[key], ...patch },
        },
      },
    }));
    setValidationErrors((prev: any) => ({ ...prev, resourceType: undefined }));
  };

  // Generic updater for simple resources
  const updateSimple = (
    section: 'iDo' | 'weDo' | 'youDo',
    key: 'url' | 'notes' | 'aiChat' | 'aiSummary' | 'ai' | 'autoQuestionGenerate',
    enabled: boolean
  ) => {
    setFormData((prev: any) => ({
      ...prev,
      resourcesType: {
        ...prev.resourcesType,
        [section]: {
          ...prev.resourcesType[section],
          [key]: { ...prev.resourcesType[section]?.[key], enabled },
        },
      },
    }));
    setValidationErrors((prev: any) => ({ ...prev, resourceType: undefined }));
  };

  const tabs: { key: TabKey; label: string; icon: React.ReactNode; color: string; dotColor: string }[] = [
    { key: 'iDo', label: 'I Do', icon: <User size={13} />, color: '#378ADD', dotColor: '#378ADD' },
    { key: 'weDo', label: 'We Do', icon: <Users size={13} />, color: '#1D9E75', dotColor: '#1D9E75' },
    { key: 'youDo', label: 'You Do', icon: <UserCheck size={13} />, color: '#7F77DD', dotColor: '#7F77DD' },
  ];

  const idoCount = countActive(rt.iDo);
  const wedoCount = countActive(rt.weDo);
  const youdoCount = countActive(rt.youDo);
  const counts: Record<TabKey, number> = { iDo: idoCount, weDo: wedoCount, youDo: youdoCount };

  return (
    <div
      style={{
        background: 'var(--color-background-primary, #fff)',
        border: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      {/* Section Title Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          borderBottom: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
          background: 'var(--color-background-secondary, #F9FAFB)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <FileText size={15} color="#7F77DD" />
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-primary)' }}>
            Resource Type
          </span>
          <span
            style={{
              fontSize: 10,
              background: '#FCEBEB',
              color: '#A32D2D',
              padding: '2px 6px',
              borderRadius: 4,
              fontWeight: 600,
            }}
          >
            Required
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 11,
            color: 'var(--color-text-secondary)',
            background: 'var(--color-background-primary, #fff)',
            border: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
            borderRadius: 6,
            padding: '4px 9px',
          }}
        >
          <Info size={11} />
          Configure resources per pedagogy section
        </div>
      </div>

      {/* Tab Bar */}
      <div
        style={{
          display: 'flex',
          borderBottom: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
          background: 'var(--color-background-primary, #fff)',
        }}
      >
        {tabs.map(tab => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '9px 16px',
                fontSize: 13,
                fontWeight: isActive ? 600 : 400,
                color: isActive ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
                background: 'none',
                border: 'none',
                borderBottom: `2px solid ${isActive ? tab.dotColor : 'transparent'}`,
                cursor: 'pointer',
                transition: 'all 0.15s',
                whiteSpace: 'nowrap',
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: isActive ? tab.dotColor : 'var(--color-border-tertiary, #D1D5DB)',
                  transition: 'background 0.15s',
                  flexShrink: 0,
                }}
              />
              {tab.label}
              <TabBadge count={counts[tab.key]} />
            </button>
          );
        })}
      </div>

      {/* Panel Content */}
      <div style={{ padding: 14 }}>

        {/* ── I DO PANEL ─────────────────────────────────────── */}
        {activeTab === 'iDo' && (
          <>
            {needsPedagogy(formData.iDo) ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
                <User size={24} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                <div>Select I Do pedagogy methods first to configure resources</div>
              </div>
            ) : I_DO_ROWS.length === 0 && STUDENT_FEATURE_ROWS.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
                <Info size={24} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                <div>{emptyMessage('iDo')}</div>
              </div>
            ) : (
              <>
                {I_DO_ROWS.length > 0 && (
                  <div
                    style={{
                      border: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
                      borderRadius: 10,
                      overflow: 'hidden',
                    }}
                  >
                    {I_DO_ROWS.map(row => {
                      const fileKey = row.key as 'video' | 'ppt' | 'pdf' | 'word' | 'image' | 'zip';
                      const simpleKey = row.key as 'url';
                      return row.kind === 'file' ? (
                        <FileResourceRow
                          key={row.key}
                          icon={row.icon}
                          iconBg={row.iconBg}
                          label={row.label}
                          description={row.description}
                          resource={rt.iDo[fileKey]}
                          onToggle={() => updateIDoFile(fileKey, { enabled: !rt.iDo[fileKey]?.enabled })}
                          onMaxSizeChange={val => updateIDoFile(fileKey, { maxSize: val })}
                          onAiChatToggle={() => updateIDoFile(fileKey, { aiChat: !rt.iDo[fileKey]?.aiChat })}
                          onAiSummaryToggle={() => updateIDoFile(fileKey, { aiSummary: !rt.iDo[fileKey]?.aiSummary })}
                          onNotesToggle={() => updateIDoFile(fileKey, { notes: !rt.iDo[fileKey]?.notes })}
                          defaultMaxSize={DEFAULT_MAX_SIZE_MB[fileKey]}
                          baseSize={row.adminCfg?.maxSizeMB}
                          allowAiChat={row.adminCfg ? !!row.adminCfg.aiAssistant : true}
                          allowAiSummary={row.adminCfg ? !!row.adminCfg.aiSummary : true}
                          allowNotes={row.adminCfg ? !!row.adminCfg.notes : true}
                          onViewerChange={fileKey === 'ppt' ? viewer => updateIDoFile('ppt', { viewer }) : undefined}
                          // MCQ and Exercise on a slide / page / moment of a video —
                          // what the trainer's right-click offers
                          onMcqToggle={HAS_MCQ_EXERCISE.includes(fileKey)
                            // Polls never set go by MCQ: from here on they stay as they are
                            ? () => updateIDoFile(fileKey, { mcq: rt.iDo[fileKey]?.mcq === false, pollKinds: pollKindsOn(rt.iDo[fileKey]) })
                            : undefined}
                          onPollsChange={HAS_MCQ_EXERCISE.includes(fileKey)
                            ? pollKinds => updateIDoFile(fileKey, { pollKinds })
                            : undefined}
                          onExerciseToggle={HAS_MCQ_EXERCISE.includes(fileKey)
                            ? () => updateIDoFile(fileKey, { exercise: rt.iDo[fileKey]?.exercise !== true })
                            : undefined}
                          onWhiteboardToggle={fileKey === 'ppt' || fileKey === 'pdf'
                            ? () => updateIDoFile(fileKey, { whiteboard: rt.iDo[fileKey]?.whiteboard !== true })
                            : undefined}
                          onPrivateHelpToggle={() => updateIDoFile(fileKey, { privateHelp: rt.iDo[fileKey]?.privateHelp !== true })}
                          onStrictToggle={HAS_MCQ_EXERCISE.includes(fileKey)
                            ? () => updateIDoFile(fileKey, { strictMode: rt.iDo[fileKey]?.strictMode !== true })
                            : undefined}
                        />
                      ) : (
                        <SimpleResourceRow
                          key={row.key}
                          icon={row.icon}
                          iconBg={row.iconBg}
                          label={row.label}
                          description={row.description}
                          enabled={rt.iDo[simpleKey]?.enabled ?? false}
                          onToggle={() => updateSimple('iDo', simpleKey, !rt.iDo[simpleKey]?.enabled)}
                          option={
                            <PrivateHelpOption
                              on={rt.iDo[simpleKey]?.privateHelp}
                              onChange={() => updateIDoFile(simpleKey, { privateHelp: rt.iDo[simpleKey]?.privateHelp !== true })}
                            />
                          }
                        />
                      );
                    })}
                  </div>
                )}

                {/* ── Student Used Feature (Notes / AI) ─────────────────
                    Mirrors the Super Admin's Resource Management grouping —
                    shown as small standalone cards, not inline with uploads. */}
                {STUDENT_FEATURE_ROWS.length > 0 && (
                  <div style={{ marginTop: I_DO_ROWS.length > 0 ? 16 : 0 }}>
                    <div style={{
                      fontSize: 10.5, fontWeight: 700, letterSpacing: '0.05em',
                      textTransform: 'uppercase', color: 'var(--color-text-secondary)',
                      marginBottom: 8,
                    }}>
                      Student Used Feature
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                      {STUDENT_FEATURE_ROWS.map(row => {
                        const key = row.key as 'notes' | 'ai';
                        return (
                          <StudentFeatureCard
                            key={row.key}
                            icon={row.icon}
                            iconBg={row.iconBg}
                            label={row.label}
                            description={row.description}
                            accent={row.accent}
                            enabled={rt.iDo[key]?.enabled ?? false}
                            onToggle={() => updateSimple('iDo', key, !rt.iDo[key]?.enabled)}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ── WE DO PANEL ────────────────────────────────────── */}
        {activeTab === 'weDo' && (
          <>
            {needsPedagogy(formData.weDo) ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
                <Users size={24} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                <div>Select We Do pedagogy methods first to configure resources</div>
              </div>
            ) : WE_DO_ROWS.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
                <Info size={24} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                <div>{emptyMessage('weDo')}</div>
              </div>
            ) : (
              <div
                style={{
                  border: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                {WE_DO_ROWS.map(row => {
                  const key = row.key as 'aiChat' | 'autoQuestionGenerate';
                  return (
                    <SimpleResourceRow
                      key={row.key}
                      icon={row.icon}
                      iconBg={row.iconBg}
                      label={row.label}
                      description={row.description}
                      enabled={rt.weDo[key]?.enabled ?? false}
                      onToggle={() => updateSimple('weDo', key, !rt.weDo[key]?.enabled)}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── YOU DO PANEL ────────────────────────────────────── */}
        {activeTab === 'youDo' && (
          <>
            {needsPedagogy(formData.youDo) ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
                <UserCheck size={24} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                <div>Select You Do pedagogy methods first to configure resources</div>
              </div>
            ) : YOU_DO_ROWS.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
                <Info size={24} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                <div>{emptyMessage('youDo')}</div>
              </div>
            ) : (
              <div
                style={{
                  border: '0.5px solid var(--color-border-tertiary, #E5E7EB)',
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                {YOU_DO_ROWS.map(row => {
                  const key = row.key as 'aiChat' | 'autoQuestionGenerate';
                  return (
                    <SimpleResourceRow
                      key={row.key}
                      icon={row.icon}
                      iconBg={row.iconBg}
                      label={row.label}
                      description={row.description}
                      enabled={rt.youDo[key]?.enabled ?? false}
                      onToggle={() => updateSimple('youDo', key, !rt.youDo[key]?.enabled)}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Validation message */}
        {validationErrors.resourceType && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#A32D2D', fontSize: 12, marginTop: 8 }}>
            <Info size={12} />
            {validationErrors.resourceType}
          </div>
        )}
      </div>
    </div>
  );
};

export default ResourceTypeSection;