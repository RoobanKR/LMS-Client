import { SettingsHelp } from '../SettingsHelp';
import React from 'react';
import { BarChart3, ClipboardCheck, Eye, Home, Mail, MessageCircle } from 'lucide-react';
import {
  readStudentReview, STUDENT_REVIEW_LABEL, type ExerciseStudentReview,
} from '../../../pages/courses/coursesdetailedview/components/lib/studentView';
import { D as sharedColors, FONT } from '../../../pages/courses/uploadcourseresources/components/youdo/assessments/shared/tokens';
const D = { ...sharedColors, orange: '#EE6A22', orangeDark: '#D65A16', orangeLight: '#FDF0E9', orangeMed: '#FADFCE', orangeGlow: '#FADFCE', border: '#e0e5eb', border2: '#b6c0cb', surface: '#f7f9fc', surface2: '#f1f5f9' };
import styles from '../AssignmentSettings.module.css';

// ── Props ────────────────────────────────────────────────────────────────────
// Loose `formData: any` mirrors the parent's existing typing — no behavioural
// change, no type tightening.
interface NotificationsStepProps {
  formData: any;
  setFormData: React.Dispatch<React.SetStateAction<any>>;
  /** Smaller type, tighter rows and a slimmer "Notify via" strip (You Do). */
  compact?: boolean;
}

// ── FormRow ──────────────────────────────────────────────────────────────────
// Same 306px-label + control shape as ExerciseDetailsStep. Keeps every step
// visually consistent (label on the left, teal ? tooltip, control on the
// right, helper text under the control).
function FormRow({ label, help, required, children, note, compact }: {
  label: string;
  help?: string;
  required?: boolean;
  children: React.ReactNode;
  note?: string;
  compact?: boolean;
}) {
  return (
    <div className={styles.fieldRow} style={compact ? { paddingTop: 6, paddingBottom: 6 } : undefined}>
      <div className={styles.fieldLabel}>
        <label style={compact ? { fontSize: 13 } : undefined}>{label}{required && <span className={styles.required} aria-label="required">*</span>}</label>
        {help && <SettingsHelp content={help} />}
      </div>
      <div className={styles.fieldControl}>
        {children}
        {note && <p className={styles.fieldNote} style={compact ? { fontSize: 11.5, marginTop: 4 } : undefined}>{note}</p>}
      </div>
    </div>
  );
}

// ── SpecSwitch ───────────────────────────────────────────────────────────────
// Local copy of the 35×20 emerald switch used across the settings wizard.
const SpecSwitch: React.FC<{ on: boolean; onClick: () => void }> = ({ on, onClick }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    onClick={onClick}
    className="relative flex-shrink-0"
    style={{
      width: 35, height: 20, borderRadius: 999, padding: 0, border: 'none',
      background: on ? D.emerald : '#DEDAD5', cursor: 'pointer', transition: 'background .16s',
    }}
  >
    <span
      style={{
        position: 'absolute', top: 2, left: 2, width: 16, height: 16, borderRadius: '50%',
        background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)',
        transition: 'transform .16s', transform: on ? 'translateX(15px)' : 'translateX(0)',
      }}
    />
  </button>
);

// ── Section title — matches ExerciseDetailsStep's group titles: orange band
// with a hairline. Used to separate Graders / Students groups.
const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={styles.groupTitle} style={{
    display: 'flex', alignItems: 'center', gap: 12,
    margin: '4px 0 10px', padding: '0 12px',
  }}>
    <span style={{
      fontSize: 13, fontWeight: 600, color: D.textMain,
      letterSpacing: '-.005em', whiteSpace: 'nowrap',
      fontFamily: FONT,
    }}>{children}</span>
    <span aria-hidden style={{ flex: 1, height: 1, background: D.border }} />
  </div>
);

// ── NotificationsStep ────────────────────────────────────────────────────────
// Restyled to match the ExerciseDetailsStep field-row layout: 306px label
// column on the left with a teal ? tooltip, control column on the right with
// the toggle + channels. Business logic (formData shape, setters, isGraded
// branching, channel keys) is unchanged.
export const NotificationsStep: React.FC<NotificationsStepProps> = ({
  formData,
  setFormData,
  compact = false,
}) => {
  // Type / spacing scale — compact is the You Do assessment's denser layout.
  const sz = compact
    ? { state: 12.5, via: 12.5, ch: 12.5, check: 14, pad: '6px 12px', mt: 8, gap: 14, row: 26 }
    : { state: 15, via: 14, ch: 14, check: 16, pad: '10px 14px', mt: 12, gap: 18, row: 32 };
  const channelOptions = [
    { key: 'dashboard', label: 'Dashboard', icon: <Home size={12} /> },
    { key: 'gmail',     label: 'Gmail',     icon: <Mail size={12} /> },
    { key: 'whatsapp',  label: 'WhatsApp',  icon: <MessageCircle size={12} /> },
  ];

  const studentOnlyRow = {
    key: 'notifyStudent',
    label: 'Notify Student',
    help: 'Send alerts to students when the exercise becomes available.',
    onDesc: 'Students will be notified when the exercise is available.',
    offDesc: 'Students will not be notified about this exercise.',
    value: formData.notifications.notifyStudent,
    onChange: (v: boolean) => setFormData((prev: any) => ({ ...prev, notifications: { ...prev.notifications, notifyStudent: v } })),
    channels: {
      dashboard: formData.notifications.notifyStudentChannels?.dashboard ?? false,
      gmail:     formData.notifications.notifyStudentChannels?.gmail ?? false,
      whatsapp:  formData.notifications.notifyStudentChannels?.whatsapp ?? false,
    },
    onChannelChange: (channelKey: string, value: boolean) => {
      setFormData((prev: any) => ({
        ...prev,
        notifications: {
          ...prev.notifications,
          notifyStudentChannels: {
            ...prev.notifications.notifyStudentChannels,
            [channelKey]: value,
          },
        },
      }));
    },
  };

  const graderRows = [
    {
      key: 'notifyGradersSubmissions',
      label: 'Notify Graders about Submissions',
      help: 'Send an alert to graders each time a student submits.',
      onDesc: 'Graders will receive alerts when students submit.',
      offDesc: 'Graders will not receive alerts when students submit.',
      value: formData.notifications.notifyGradersSubmissions,
      onChange: (v: boolean) => setFormData((prev: any) => ({ ...prev, notifications: { ...prev.notifications, notifyGradersSubmissions: v } })),
      channels: {
        dashboard: formData.notifications.notifyGradersSubmissionsChannels?.dashboard ?? false,
        gmail:     formData.notifications.notifyGradersSubmissionsChannels?.gmail ?? false,
        whatsapp:  formData.notifications.notifyGradersSubmissionsChannels?.whatsapp ?? false,
      },
      onChannelChange: (channelKey: string, value: boolean) => {
        setFormData((prev: any) => ({
          ...prev,
          notifications: {
            ...prev.notifications,
            notifyGradersSubmissionsChannels: {
              ...prev.notifications.notifyGradersSubmissionsChannels,
              [channelKey]: value,
            },
          },
        }));
      },
    },
    {
      key: 'notifyGradersLateSubmissions',
      label: 'Notify Graders about Late Submissions',
      help: 'Only send alerts when a submission arrives during the grace period.',
      onDesc: 'Graders will receive alerts for late submissions.',
      offDesc: 'No alerts for late submissions.',
      value: formData.notifications.notifyGradersLateSubmissions,
      onChange: (v: boolean) => setFormData((prev: any) => ({ ...prev, notifications: { ...prev.notifications, notifyGradersLateSubmissions: v } })),
      channels: {
        dashboard: formData.notifications.notifyGradersLateSubmissionsChannels?.dashboard ?? false,
        gmail:     formData.notifications.notifyGradersLateSubmissionsChannels?.gmail ?? false,
        whatsapp:  formData.notifications.notifyGradersLateSubmissionsChannels?.whatsapp ?? false,
      },
      onChannelChange: (channelKey: string, value: boolean) => {
        setFormData((prev: any) => ({
          ...prev,
          notifications: {
            ...prev.notifications,
            notifyGradersLateSubmissionsChannels: {
              ...prev.notifications.notifyGradersLateSubmissionsChannels,
              [channelKey]: value,
            },
          },
        }));
      },
    },
  ];

  // ── Student settings ──────────────────────────────────────────────────────
  // What a student may open from ⋮ once they have handed this in: their
  // answers (and, ticked under it, the marks too), or the marks only. One of
  // the two — ticking one clears the other; neither = no button. A non-graded
  // exercise records no marks, so it offers the answers alone.
  const graded = formData.isGraded !== false;
  const review = readStudentReview(formData.notifications?.studentReview);
  const setReview = (next: Partial<ExerciseStudentReview>) =>
    setFormData((prev: typeof formData) => ({
      ...prev,
      notifications: {
        ...prev.notifications,
        studentReview: readStudentReview({ ...readStudentReview(prev.notifications?.studentReview), ...next }),
      },
    }));
  const reviewButton = review.showAnswers
    ? { icon: <Eye size={14} />, label: STUDENT_REVIEW_LABEL.answers }
    : review.marksOnly && graded
      ? { icon: <ClipboardCheck size={14} />, label: STUDENT_REVIEW_LABEL.marks }
      : null;

  const reviewCheck = ({ checked, onChange, title, desc, indent }: {
    checked: boolean; onChange: (v: boolean) => void; title: string; desc: string; indent?: boolean;
  }) => (
    <label
      className="cursor-pointer select-none"
      style={{
        display: 'flex', alignItems: 'flex-start', gap: compact ? 8 : 10,
        marginLeft: indent ? (compact ? 24 : 28) : 0,
        padding: compact ? '7px 10px' : '9px 12px', borderRadius: 8,
        border: `1px solid ${checked ? D.orangeMed : D.border}`,
        background: checked ? D.orangeLight : '#fff',
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ width: sz.check, height: sz.check, marginTop: 2, accentColor: D.orange, cursor: 'pointer', flexShrink: 0 }}
      />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: sz.ch, fontWeight: 600, color: '#101828', fontFamily: FONT }}>{title}</span>
        <span style={{ fontSize: compact ? 11.5 : 12.5, color: D.textMuted, fontFamily: FONT, lineHeight: 1.45 }}>{desc}</span>
      </span>
    </label>
  );

  const studentSettings = (
    <>
      <SectionTitle>Student Answer Review</SectionTitle>
      <div className={styles.generalFields}>
        <FormRow
          label="After submitting"
          help="What students can open on this exercise once they have handed it in. From the ⋮ menu: tick one of the answers or the marks, or leave both clear. View Result is a button of its own, shown only when ticked."
          note="The marks show even when Course Setup › Student view › View grade is off. Review code answer there can still turn the answers off for the whole course."
          compact={compact}
        >
          <div style={{ display: 'grid', gap: compact ? 6 : 8, maxWidth: 560 }}>
            {reviewCheck({
              checked: review.showAnswers,
              onChange: (v) => setReview(v ? { showAnswers: true, marksOnly: false } : { showAnswers: false, showMarks: false }),
              title: 'Show answers after the test',
              desc: 'The questions and what the student handed in: code, MCQ choices, uploads. Read only.',
            })}
            {review.showAnswers && graded && reviewCheck({
              indent: true,
              checked: review.showMarks,
              onChange: (v) => setReview({ showMarks: v }),
              title: 'Show marks too',
              desc: "Each question's mark, the total and the test results, beside the answers.",
            })}
            {graded && reviewCheck({
              checked: review.marksOnly,
              onChange: (v) => setReview(v ? { marksOnly: true, showAnswers: false, showMarks: false } : { marksOnly: false }),
              title: 'Show marks only',
              desc: "Each question's mark and the total, without the questions or answers.",
            })}
            {reviewCheck({
              checked: review.viewResult,
              onChange: (v) => setReview({ viewResult: v }),
              title: 'Show the View Result button',
              desc: 'A View Result button on the submitted test, opening its result page. Course Setup › Student view › View grade has to be on too.',
            })}

            {/* What the student will see in the ⋮ menu. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
              <span style={{ fontSize: compact ? 11.5 : 12.5, fontWeight: 600, color: D.textMuted, fontFamily: FONT }}>
                Students see:
              </span>
              {review.viewResult && (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8, height: compact ? 30 : 34, padding: '0 14px',
                  borderRadius: 8, background: '#fff', border: `1px solid ${D.border}`,
                  boxShadow: '0 2px 8px rgba(16,24,40,.08)', color: '#175CD3',
                  fontSize: compact ? 12.5 : 13.5, fontWeight: 600, fontFamily: FONT,
                }}>
                  <span style={{ display: 'inline-flex' }}><BarChart3 size={14} /></span>
                  View Result
                </span>
              )}
              {reviewButton ? (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8, height: compact ? 30 : 34, padding: '0 14px',
                  borderRadius: 8, background: '#fff', border: `1px solid ${D.border}`,
                  boxShadow: '0 2px 8px rgba(16,24,40,.08)', color: '#101828',
                  fontSize: compact ? 12.5 : 13.5, fontWeight: 500, fontFamily: FONT,
                }}>
                  <span style={{ color: D.textMuted, display: 'inline-flex' }}>{reviewButton.icon}</span>
                  {reviewButton.label}
                </span>
              ) : review.viewResult ? null : (
                <span style={{ fontSize: compact ? 12 : 13, color: D.textHint, fontFamily: FONT }}>No button</span>
              )}
            </div>
          </div>
        </FormRow>
      </div>
    </>
  );

  const renderNotifyRow = (row: any) => (
    <FormRow
      key={row.key}
      label={row.label}
      help={row.help}
      note={row.value ? row.onDesc : row.offDesc}
      compact={compact}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 12, height: sz.row }}>
        <SpecSwitch on={!!row.value} onClick={() => row.onChange(!row.value)} />
        <span style={{
          fontSize: sz.state, fontWeight: 700,
          color: row.value ? D.emerald : D.textHint,
          fontFamily: FONT,
        }}>
          {row.value ? 'On' : 'Off'}
        </span>
      </div>

      {/* Channel picker — indented block that appears only when the row is On. */}
      {row.value && (
        <div style={{
          marginTop: sz.mt, padding: sz.pad,
          borderRadius: 8, background: D.surface,
          border: `1px solid ${D.border}`,
          display: compact ? 'inline-flex' : 'flex', alignItems: 'center', flexWrap: 'wrap', gap: sz.gap,
        }}>
          <span style={{ fontSize: sz.via, fontWeight: 600, color: '#101828', fontFamily: FONT }}>
            Notify via:
          </span>
          {channelOptions.map(ch => (
            <label key={ch.key}
              className="flex items-center cursor-pointer select-none"
              style={{ gap: compact ? 6 : 8 }}>
              <input
                type="checkbox"
                checked={row.channels[ch.key]}
                onChange={(e) => row.onChannelChange(ch.key, e.target.checked)}
                style={{ width: sz.check, height: sz.check, accentColor: D.orange, cursor: 'pointer' }}
              />
              <span className="flex items-center" style={{ gap: 6 }}>
                <span style={{ color: D.textMuted }}>{ch.icon}</span>
                <span style={{ fontSize: sz.ch, color: D.textSub, fontFamily: FONT }}>
                  {ch.label}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </FormRow>
  );

  return (
    <div style={{ fontFamily: FONT }}>
      {formData.isGraded !== false ? (
        <>
          <SectionTitle>Graders</SectionTitle>
          <div className={styles.generalFields}>
            {graderRows.map(row => renderNotifyRow(row))}
          </div>
          <SectionTitle>Students</SectionTitle>
          <div className={styles.generalFields}>
            {renderNotifyRow(studentOnlyRow)}
          </div>
          {studentSettings}
        </>
      ) : (
        <>
          <SectionTitle>Students</SectionTitle>
          <div className={styles.generalFields}>
            {renderNotifyRow(studentOnlyRow)}
          </div>
          {studentSettings}
        </>
      )}
    </div>
  );
};
