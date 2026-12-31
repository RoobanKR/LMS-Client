// The small drawings of the poll picker (PollPicker.tsx) and of the right-click menu
// (TeacherSlideTools.tsx): what each kind looks like on the trainer's screen. Drawn in
// the colour of the text around them. They come alive inside an element with the class
// pa-play, or while one with pa-hover is pointed at.
import React from "react"
import type { PollKind } from "./pollKinds"

export type Art = PollKind | "poll" | "mcq" | "exercise"

export const POLL_ART_CSS = `
  .pa { display: block; width: 100%; height: 100%; }
  .pa text { font-family: inherit; font-weight: 800; }
  .pa-w, .pa-h, .pa-pop { transform-box: fill-box; animation: .65s cubic-bezier(.2,.85,.25,1) calc(var(--i, 0) * .09s) backwards; }
  .pa-w { transform-origin: left; }
  .pa-h { transform-origin: bottom; }
  .pa-pop { transform-origin: center; animation-duration: .45s; }
  .pa-line { stroke-dasharray: 1; animation: .6s ease-out calc(var(--i, 0) * .16s) backwards; }
  :is(.pa-play, .pa-hover:hover, .pa-hover:focus-visible) .pa-w { animation-name: pa-w; }
  :is(.pa-play, .pa-hover:hover, .pa-hover:focus-visible) .pa-h { animation-name: pa-h; }
  :is(.pa-play, .pa-hover:hover, .pa-hover:focus-visible) .pa-pop { animation-name: pa-pop; }
  :is(.pa-play, .pa-hover:hover, .pa-hover:focus-visible) .pa-line { animation-name: pa-line; }
  @keyframes pa-w { from { transform: scaleX(0) } }
  @keyframes pa-h { from { transform: scaleY(0) } }
  @keyframes pa-pop { from { transform: scale(.4); opacity: 0 } }
  @keyframes pa-line { from { stroke-dashoffset: 1 } to { stroke-dashoffset: 0 } }
  @media (prefers-reduced-motion: reduce) { .pa * { animation: none !important } }
`

const C = "currentColor"
const TRACK = "#E1E5EB", LINE = "#BCC4CF", EDGE = "#D5DAE2"
const nth = (i: number) => ({ "--i": i }) as React.CSSProperties
const tick = (x: number, y: number, colour = "#fff", w = 2.2) => <path d={`M${x} ${y}l2.6 2.7 5-5.6`} stroke={colour} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
const line = (x: number, y: number, w: number, fill = LINE, opacity = 1) => <rect x={x} y={y} width={w} height={5} rx={2.5} fill={fill} opacity={opacity} />
/** Liked by so many */
const likes = (x: number, y: number, n: number, colour: string) => <><path d={`M${x} ${y}l4.5-6 4.5 6z`} fill={colour} /><text x={x + 13} y={y + 1.5} fontSize={10} fill={colour}>{n}</text></>

const ART: Record<Art, React.ReactNode> = {
  multiple_choice: [104, 44, 72].map((w, i) => {
    const y = 23 + i * 27
    return (
      <g key={i}>
        <circle cx={35} cy={y} r={6.5} fill="#fff" stroke={i ? LINE : C} strokeWidth={2.2} />
        {!i && <circle cx={35} cy={y} r={3.2} fill={C} />}
        <rect x={51} y={y - 5.5} width={118} height={11} rx={5.5} fill={TRACK} />
        <rect className="pa-w" style={nth(i)} x={51} y={y - 5.5} width={w} height={11} rx={5.5} fill={C} opacity={i ? 0.4 : 1} />
      </g>
    )
  }),
  multiple_select: [108, 82, 28].map((w, i) => {
    const y = 23 + i * 27
    return (
      <g key={i}>
        <rect x={28.5} y={y - 6.5} width={13} height={13} rx={3.5} fill={i < 2 ? C : "#fff"} stroke={i < 2 ? C : LINE} strokeWidth={2} />
        {i < 2 && tick(31.2, y - 0.4)}
        <rect x={51} y={y - 5.5} width={118} height={11} rx={5.5} fill={TRACK} />
        <rect className="pa-w" style={nth(i)} x={51} y={y - 5.5} width={w} height={11} rx={5.5} fill={C} opacity={i < 2 ? 1 : 0.4} />
      </g>
    )
  }),
  true_false: (
    <>
      <g className="pa-pop"><rect x={30} y={13} width={66} height={52} rx={11} fill={C} /><path d="M51 39.5l8.5 8.5 16-17.5" stroke="#fff" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" /></g>
      <g className="pa-pop" style={nth(1)}><rect x={104} y={13} width={66} height={52} rx={11} fill="#fff" stroke={EDGE} strokeWidth={2} /><path d="M128 30l18 18M146 30l-18 18" stroke={LINE} strokeWidth={6} strokeLinecap="round" /></g>
      <rect x={30} y={76} width={140} height={10} rx={5} fill={TRACK} />
      <rect className="pa-w" style={nth(2)} x={30} y={76} width={96} height={10} rx={5} fill={C} />
    </>
  ),
  dropdown: (
    <>
      <rect x={42} y={11} width={116} height={22} rx={7} fill="#fff" stroke={C} strokeWidth={2.2} />
      {line(52, 19.5, 52, C)}
      <path d="M141 19.5l4.5 5 4.5-5" stroke={C} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      <g className="pa-pop">
        <rect x={42} y={38} width={116} height={52} rx={7} fill="#fff" stroke={EDGE} strokeWidth={2} />
        {line(52, 46, 66)}
        <rect x={46} y={56} width={108} height={15} rx={4.5} fill={C} opacity={0.16} />
        {line(52, 61, 52, C)}
        {line(52, 77, 78)}
      </g>
    </>
  ),
  cloud: ([["loops", 100, 58, 31, 1], ["arrays", 57, 27, 16, 0.75], ["easy", 145, 29, 18, 0.6], ["logic", 46, 84, 15, 0.55], ["fun", 154, 81, 17, 0.8], ["hard", 101, 86, 13, 0.45]] as const).map(([t, x, y, size, o], i) => (
    <text key={t} className="pa-pop" style={nth(i)} x={x} y={y} fontSize={size} textAnchor="middle" fill={C} opacity={o}>{t}</text>
  )),
  short_answer: (
    <>
      <g className="pa-pop"><circle cx={33} cy={23} r={7} fill={C} opacity={0.3} /><rect x={46} y={12} width={104} height={22} rx={9} fill={C} />{line(56, 20.5, 80, "#fff", 0.9)}</g>
      <g className="pa-pop" style={nth(2)}><circle cx={167} cy={50} r={7} fill={TRACK} /><rect x={78} y={39} width={76} height={22} rx={9} fill={TRACK} />{line(88, 47.5, 54)}</g>
      <g className="pa-pop" style={nth(4)}><circle cx={33} cy={77} r={7} fill={TRACK} /><rect x={46} y={66} width={90} height={22} rx={9} fill={TRACK} />{line(56, 74.5, 68)}</g>
    </>
  ),
  essay: (
    <>
      <rect x={52} y={7} width={88} height={87} rx={8} fill="#fff" stroke={EDGE} strokeWidth={2} />
      {([[17, 46, C], [31, 66], [42, 60], [53, 66], [64, 50], [75, 32]] as [number, number, string?][]).map(([y, w, fill], i) => <g key={y} className="pa-w" style={nth(i)}>{line(63, y, w, fill || LINE)}</g>)}
      <g className="pa-pop" style={nth(5)}><path d="M113 84l3.5-13 34-34 9.5 9.5-34 34z" fill={C} /><path d="M113 84l3.5-13 9.5 9.5z" fill={C} opacity={0.35} /><path d="M145 42.5l9.5 9.5" stroke="#fff" strokeWidth={2} /></g>
    </>
  ),
  numeric: (
    <>
      {[13, 28, 54, 37, 21, 9].map((h, i) => <rect key={i} className="pa-h" style={nth(i)} x={36 + i * 22} y={84 - h} width={16} height={h} rx={3.5} fill={C} opacity={i === 2 ? 1 : 0.32} />)}
      <path d="M30 87h142" stroke={LINE} strokeWidth={2.5} strokeLinecap="round" />
      <text className="pa-pop" style={nth(4)} x={88} y={24} fontSize={15} textAnchor="middle" fill={C}>42</text>
    </>
  ),
  ordering: [116, 80, 46].map((w, i) => {
    const y = 23 + i * 27
    return (
      <g key={i}>
        <rect x={27} y={y - 9} width={18} height={18} rx={5.5} fill={C} opacity={1 - i * 0.28} />
        <text x={36} y={y + 4} fontSize={11.5} textAnchor="middle" fill="#fff">{i + 1}</text>
        <rect className="pa-w" style={nth(i)} x={53} y={y - 5.5} width={w} height={11} rx={5.5} fill={C} opacity={1 - i * 0.28} />
      </g>
    )
  }),
  matching: (
    <>
      {[[22, 50], [50, 22], [78, 78]].map(([a, b], i) => <path key={i} className="pa-line" style={nth(i)} pathLength={1} d={`M80 ${a}C102 ${a} 98 ${b} 120 ${b}`} stroke={C} strokeWidth={2.8} strokeLinecap="round" opacity={1 - i * 0.22} />)}
      {[22, 50, 78].map((y, i) => (
        <g key={y}>
          <rect x={26} y={y - 10.5} width={54} height={21} rx={6.5} fill={C} opacity={1 - i * 0.22} />{line(36, y - 2.5, 34 - i * 5, "#fff", 0.9)}
          <rect x={120} y={y - 10.5} width={54} height={21} rx={6.5} fill="#fff" stroke={EDGE} strokeWidth={2} />{line(130, y - 2.5, 24 + i * 5)}
        </g>
      ))}
    </>
  ),
  ideas: (
    <>
      <g className="pa-pop" style={nth(1)}><g transform="rotate(-7 48 52)"><rect x={24} y={30} width={48} height={46} rx={5} fill={C} opacity={0.24} />{line(32, 41, 30, C, 0.5)}{line(32, 51, 22, C, 0.5)}</g></g>
      <g className="pa-pop" style={nth(2)}><g transform="rotate(6 152 52)"><rect x={128} y={30} width={48} height={46} rx={5} fill={C} opacity={0.24} />{line(136, 41, 22, C, 0.5)}{line(136, 51, 30, C, 0.5)}</g></g>
      <g className="pa-pop"><rect x={70} y={12} width={60} height={60} rx={6} fill={C} />{line(80, 25, 40, "#fff", 0.92)}{line(80, 36, 32, "#fff", 0.92)}{line(80, 47, 38, "#fff", 0.92)}</g>
      <g className="pa-pop" style={nth(5)}><rect x={80} y={66} width={40} height={22} rx={11} fill="#fff" stroke={EDGE} strokeWidth={2} /><path d="M94.5 82c-3.8-2.6-5.8-4.6-5.8-6.9a3 3 0 0 1 5.8-1.2 3 3 0 0 1 5.8 1.2c0 2.3-2 4.3-5.8 6.9z" fill={C} /><text x={109} y={81.5} fontSize={12} textAnchor="middle" fill={C}>9</text></g>
    </>
  ),
  qna: ([[14, 92, 7], [54, 66, 3]] as const).map(([y, w, n], i) => (
    <g key={y} className="pa-pop" style={nth(i * 3)}>
      <rect x={29} y={y} width={142} height={33} rx={9} fill={i ? "#fff" : C} stroke={i ? EDGE : C} strokeWidth={2} />
      <circle cx={46} cy={y + 16.5} r={9} fill={i ? C : "#fff"} opacity={i ? 0.7 : 1} /><text x={46} y={y + 21} fontSize={13} textAnchor="middle" fill={i ? "#fff" : C}>?</text>
      {line(62, y + 14, w - 22, i ? LINE : "#fff", 0.92)}
      {likes(144, y + 19, n, i ? "#6B7280" : "#fff")}
    </g>
  )),

  // ── The right-click menu ──
  poll: (
    <>
      <rect x={16} y={9} width={132} height={76} rx={8} fill="#fff" stroke={EDGE} strokeWidth={2} />
      {[62, 34, 48].map((w, i) => <g key={i}><rect x={27} y={24 + i * 19} width={70} height={8} rx={4} fill={TRACK} /><rect className="pa-w" style={nth(i)} x={27} y={24 + i * 19} width={w} height={8} rx={4} fill={C} opacity={i ? 0.45 : 1} /></g>)}
      <path d="M109 23h11v11h-11zM126 23h11v11h-11zM109 40h11v11h-11zM126 40h4v4h-4zM133 47h4v4h-4zM126 47h4v4h-4zM133 40h4v4h-4z" fill="#374151" />
      <g className="pa-pop" style={nth(3)}><rect x={150} y={35} width={34} height={58} rx={7} fill="#374151" /><rect x={153.5} y={41} width={27} height={44} rx={3} fill="#fff" /><circle cx={167} cy={63} r={9} fill={C} />{tick(163, 62.7)}</g>
    </>
  ),
  mcq: (
    <>
      <rect x={16} y={9} width={100} height={82} rx={8} fill="#fff" stroke={EDGE} strokeWidth={2} />
      {line(27, 20, 62, "#374151")}
      {[0, 1, 2].map(i => <g key={i}><rect x={27} y={34 + i * 17} width={78} height={12} rx={4} fill={i === 1 ? C : TRACK} opacity={i === 1 ? 1 : 0.8} />{i === 1 && tick(92, 57)}</g>)}
      {[0, 1, 2].map(i => (
        <g key={i} className="pa-pop" style={nth(i + 1)}>
          <circle cx={134} cy={23 + i * 27} r={8} fill={C} opacity={0.3} />{line(147, 20.5 + i * 27, 20)}
          <circle cx={180} cy={23 + i * 27} r={7} fill={i === 1 ? "#DC2626" : "#16A34A"} />
          {i === 1 ? <path d={`M177.5 ${20.5 + i * 27}l5 5m0-5l-5 5`} stroke="#fff" strokeWidth={2} strokeLinecap="round" /> : tick(176.2, 22.7 + i * 27)}
        </g>
      ))}
    </>
  ),
  exercise: (
    <>
      <rect x={24} y={9} width={152} height={82} rx={9} fill="#1F2937" />
      <circle cx={36} cy={20} r={3} fill="#F87171" /><circle cx={46} cy={20} r={3} fill="#FBBF24" /><circle cx={56} cy={20} r={3} fill="#4ADE80" />
      {([[36, 34, 24, "#93C5FD"], [64, 34, 40, "#E5E7EB"], [46, 47, 32, "#FCD34D"], [82, 47, 26, "#E5E7EB"], [46, 60, 52, "#86EFAC"], [36, 73, 14, "#93C5FD"]] as const).map(([x, y, w, fill], i) => <g key={i} className="pa-w" style={nth(i)}>{line(x, y, w, fill)}</g>)}
      <g className="pa-pop" style={nth(6)}><circle cx={151} cy={68} r={13} fill={C} /><path d="M147 61.5l11 6.5-11 6.5z" fill="#fff" /></g>
    </>
  ),
}

export const PollArt = ({ kind }: { kind: Art }) => <svg className="pa" viewBox="0 0 200 100" fill="none" aria-hidden="true">{ART[kind]}</svg>
