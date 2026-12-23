// How a rating looks — shared by the student's form and the staff view of an
// answer, so both show the same emoji and colour for a value.

import type { CSSProperties } from 'react';

// Emoji ladder — worst → best. We pick a slice that fits the question's value
// range so a 1–3 scale uses the first three and 1–5 uses all five.
const EMOJI_LADDER = ['😞', '🙁', '😐', '🙂', '😀', '🤩'];

// Colour of a rating by where it falls on the scale: lowest red → highest green.
// `main` carries white text and is readable on white.
const RATING_COLORS = [
  { main: '#dc2626', soft: '#fee2e2', ring: '#fecaca' },
  { main: '#c2410c', soft: '#ffedd5', ring: '#fed7aa' },
  { main: '#a16207', soft: '#fef3c7', ring: '#fde68a' },
  { main: '#4d7c0f', soft: '#ecfccb', ring: '#d9f99d' },
  { main: '#15803d', soft: '#dcfce7', ring: '#bbf7d0' },
];

export const ratingColorVars = (value: number, min: number, max: number) => {
  const ratio = max > min ? (value - min) / (max - min) : 1;
  const { main, soft, ring } = RATING_COLORS[Math.round(ratio * (RATING_COLORS.length - 1))];
  return { '--rate': main, '--rate-soft': soft, '--rate-ring': ring } as CSSProperties;
};

/** The emoji of the i-th of `count` ratings, lowest first. */
export const ratingEmoji = (i: number, count: number) =>
  EMOJI_LADDER[count <= 1 ? EMOJI_LADDER.length - 1 : Math.round((i / (count - 1)) * (EMOJI_LADDER.length - 1))];
