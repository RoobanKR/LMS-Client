'use client';
import React, { useId } from 'react';
import ui from './SettingsScreen.module.css';

/** A question over the settings screen. Escape and a click outside dismiss it;
 *  put `autoFocus` on one of `actions` so the keyboard starts inside. */
export function SettingsDialog({ title, lead, icon, tone, wide, alert, onDismiss, actions, children }: {
  title: string; lead: React.ReactNode; icon: React.ReactNode; tone?: 'bad' | 'orange';
  wide?: boolean; alert?: boolean; onDismiss: () => void;
  actions: React.ReactNode; children?: React.ReactNode;
}) {
  const id = useId();
  return <div role="presentation" className={ui.dialogWrap}
    onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onDismiss(); } }}>
    <div role={alert ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-lead`}
      className={ui.dialog} data-wide={wide || undefined}>
      <div className={ui.dialogBody}>
        <span className={ui.dialogIcon} data-tone={tone} aria-hidden="true">{icon}</span>
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-lead`}>{lead}</p>
        {children}
      </div>
      <div className={ui.dialogActions}>{actions}</div>
    </div>
  </div>;
}
