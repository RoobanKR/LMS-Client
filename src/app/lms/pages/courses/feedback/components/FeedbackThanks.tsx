import React from 'react';
import styles from './FeedbackThanks.module.css';

/** How long the celebration stays before the form closes by itself. */
export const THANKS_MS = 5000;

const BLUE = '#1468ff';
const YELLOW = '#ffc907';
const CORAL = '#ff6f61';
const GREEN = '#43c6a5';
const COLOURS = [BLUE, YELLOW, CORAL, GREEN];

// Everything is placed on a 1536 × 1024 stage and bursts out of its centre.
const CENTRE = { x: 768, y: 512 };

type Piece = {
  kind: 'star' | 'streak' | 'chip' | 'ribbon' | 'curl';
  x: number;
  y: number;
  colour: string;
  turn?: number;
  size?: number;
  flip?: boolean;
};

const PIECES: Piece[] = [
  // Stars
  { kind: 'star', x: 768, y: 148, colour: YELLOW, size: 36 },
  { kind: 'star', x: 768, y: 860, colour: YELLOW, size: 35 },
  { kind: 'star', x: 508, y: 230, colour: BLUE, size: 27 },
  { kind: 'star', x: 1024, y: 231, colour: BLUE, size: 27 },
  { kind: 'star', x: 514, y: 811, colour: BLUE, size: 27 },
  { kind: 'star', x: 1010, y: 811, colour: BLUE, size: 27 },
  { kind: 'star', x: 168, y: 542, colour: GREEN, size: 28 },
  { kind: 'star', x: 1366, y: 546, colour: GREEN, size: 27 },
  // Streaks (size = length, turn = degrees from vertical)
  { kind: 'streak', x: 768, y: 268, colour: BLUE, size: 122 },
  { kind: 'streak', x: 683, y: 277, colour: YELLOW, size: 112, turn: -24 },
  { kind: 'streak', x: 853, y: 278, colour: YELLOW, size: 112, turn: 25 },
  { kind: 'streak', x: 607, y: 303, colour: GREEN, size: 68, turn: -42 },
  { kind: 'streak', x: 927, y: 303, colour: CORAL, size: 72, turn: 42 },
  { kind: 'streak', x: 480, y: 316, colour: CORAL, size: 78, turn: -50 },
  { kind: 'streak', x: 1049, y: 316, colour: GREEN, size: 82, turn: 53 },
  { kind: 'streak', x: 238, y: 608, colour: YELLOW, size: 82, turn: 76 },
  { kind: 'streak', x: 1299, y: 608, colour: YELLOW, size: 74, turn: -74 },
  { kind: 'streak', x: 531, y: 720, colour: BLUE, size: 82, turn: 52 },
  { kind: 'streak', x: 999, y: 720, colour: BLUE, size: 82, turn: -52 },
  { kind: 'streak', x: 653, y: 746, colour: GREEN, size: 92, turn: 29 },
  { kind: 'streak', x: 883, y: 746, colour: CORAL, size: 92, turn: -29 },
  { kind: 'streak', x: 768, y: 754, colour: YELLOW, size: 98 },
  // Paper chips
  { kind: 'chip', x: 608, y: 168, colour: GREEN, turn: 60 },
  { kind: 'chip', x: 926, y: 167, colour: GREEN, turn: 108 },
  { kind: 'chip', x: 201, y: 320, colour: YELLOW, turn: 34 },
  { kind: 'chip', x: 285, y: 369, colour: GREEN, turn: 40 },
  { kind: 'chip', x: 1323, y: 331, colour: YELLOW, turn: -40 },
  { kind: 'chip', x: 1239, y: 376, colour: CORAL, turn: -44 },
  { kind: 'chip', x: 152, y: 695, colour: CORAL, turn: -42 },
  { kind: 'chip', x: 283, y: 678, colour: GREEN, turn: -36 },
  { kind: 'chip', x: 237, y: 769, colour: YELLOW, turn: -68 },
  { kind: 'chip', x: 1255, y: 694, colour: CORAL, turn: 40 },
  { kind: 'chip', x: 1383, y: 694, colour: BLUE, turn: 42 },
  { kind: 'chip', x: 1301, y: 777, colour: GREEN, turn: 52 },
  { kind: 'chip', x: 615, y: 860, colour: CORAL, turn: -62 },
  { kind: 'chip', x: 914, y: 857, colour: GREEN, turn: 62 },
  // Ribbons
  { kind: 'ribbon', x: 337, y: 262, colour: BLUE },
  { kind: 'ribbon', x: 1191, y: 260, colour: BLUE, flip: true },
  { kind: 'ribbon', x: 362, y: 778, colour: YELLOW, flip: true, turn: -10 },
  { kind: 'ribbon', x: 1161, y: 778, colour: YELLOW, turn: 10 },
  { kind: 'curl', x: 210, y: 440, colour: CORAL },
  { kind: 'curl', x: 1325, y: 446, colour: CORAL, flip: true },
];

// Small paper that flies past the picture and falls away: the blast itself.
// Fixed numbers rather than random ones, so every render draws the same burst.
const SPARKS = Array.from({ length: 56 }, (_, i) => {
  const angle = (i * 137.5 * Math.PI) / 180;
  const reach = 380 + ((i * 97) % 420);
  return {
    dx: Math.round(Math.cos(angle) * reach * 1.15),
    dy: Math.round(Math.sin(angle) * reach * 0.8),
    spin: ((i * 83) % 720) - 360,
    delay: (i * 37) % 220,
    colour: COLOURS[i % COLOURS.length],
    round: i % 3 === 0,
  };
});

const STAR = Array.from({ length: 10 }, (_, i) => {
  const radius = i % 2 ? 0.47 : 1;
  const angle = (i * 36 - 90) * (Math.PI / 180);
  return `${(Math.cos(angle) * radius).toFixed(3)},${(Math.sin(angle) * radius).toFixed(3)}`;
}).join(' ');

const Shape: React.FC<{ piece: Piece }> = ({ piece: { kind, colour, size = 30 } }) => {
  if (kind === 'star') {
    return <polygon points={STAR} transform={`scale(${size})`} fill={colour} stroke={colour} strokeWidth={0.1} strokeLinejoin="round" />;
  }
  if (kind === 'streak') {
    return <line y1={-size / 2 + 6} y2={size / 2 - 6} stroke={colour} strokeWidth={12} strokeLinecap="round" />;
  }
  if (kind === 'chip') {
    return <path d="M-15-9Q0-3 15-9V9Q0 15-15 9Z" fill={colour} />;
  }
  if (kind === 'curl') {
    return (
      <path
        d="M-78-24C-48-52-8-50 4-20C14 10-22 28-28 8C-32-12 8-26 32 2C48 24 56 42 80 44"
        fill="none" stroke={colour} strokeWidth={14} strokeLinejoin="round"
      />
    );
  }
  return (
    <path
      d="M-80-58C-50-84-14-66-26-34C-38-2-48 10-20 6C14 0 36-2 30 30C24 58 26 72 78 66"
      fill="none" stroke={colour} strokeWidth={18} strokeLinejoin="round"
    />
  );
};

/** Shown once feedback is sent: only the thank you, with the celebration bursting around it. */
export const FeedbackThanks: React.FC = () => (
  <div className={styles.stage} role="status" aria-label="Thank you for your feedback!">
    <svg className={styles.art} viewBox="0 0 1536 1024" aria-hidden="true">
      <circle className={styles.wave} cx={CENTRE.x} cy={CENTRE.y} r={300} />

      {SPARKS.map((spark, i) => (
        <g key={i} transform={`translate(${CENTRE.x} ${CENTRE.y})`}>
          <g
            className={styles.spark}
            style={{
              '--dx': `${spark.dx}px`,
              '--dy': `${spark.dy}px`,
              '--spin': `${spark.spin}deg`,
              animationDelay: `${spark.delay}ms`,
            } as React.CSSProperties}
          >
            {spark.round
              ? <circle r={8} fill={spark.colour} />
              : <rect x={-11} y={-6} width={22} height={12} rx={2} fill={spark.colour} />}
          </g>
        </g>
      ))}

      {PIECES.map((piece, i) => (
        <g key={i} transform={`translate(${piece.x} ${piece.y})`}>
          <g
            className={styles.piece}
            style={{
              '--dx': `${CENTRE.x - piece.x}px`,
              '--dy': `${CENTRE.y - piece.y}px`,
              animationDelay: `${120 + (i % 7) * 45}ms`,
            } as React.CSSProperties}
          >
            <g
              className={piece.kind === 'star' ? styles.twinkle : piece.kind === 'streak' ? styles.pulse : styles.sway}
              style={{ animationDelay: `${1100 + (i % 6) * 170}ms` }}
            >
              <g transform={`rotate(${piece.turn || 0}) scale(${piece.flip ? -1 : 1} 1)`}>
                <Shape piece={piece} />
              </g>
            </g>
          </g>
        </g>
      ))}

      <g transform={`translate(${CENTRE.x} ${CENTRE.y})`}>
        <g className={styles.message}>
          <text y={-24} textAnchor="middle">Thank you for</text>
          <text y={108} textAnchor="middle">your feedback!</text>
        </g>
      </g>
    </svg>
  </div>
);
