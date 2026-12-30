// The Live poll window in the LMS's orange, softly: a warm white page, white cards, and orange
// only where it says something (the answers, the code, the main button). It lies over LPW_CSS
// (livePoll.tsx), RESULT_CSS (PollResults.tsx), CARDS_CSS (AnswerCards.tsx) and WC_CSS
// (wordCloud.tsx), which the Live MCQ window and the phones use too and which stay as they are there.
export const POLL_THEME_CSS = `
  .lpw.warm { background: #FFF9F4 radial-gradient(80% 90% at 100% 0, #FFEEDF, rgba(255,238,223,0)); color: #2B211B;
    --soft: #6E5D52; --line: #F2E2D6; --tint: #FFF4EB; --deep: #9A430C; --main: #C75208; }
  .lpw.warm .lpw-top { height: 64px; padding: 0 22px; background: rgba(255,255,255,.72); border-color: var(--line); }
  .lpw.warm .lpw-where { color: var(--soft); }
  .lpw.warm .lpw-kind { background: #FFEBDC; color: var(--deep); }
  .lpw.warm :is(.lpw-here, .lpw-count) { background: var(--tint); color: var(--deep); }

  .lpw.warm .lpw-btn { height: 38px; border-color: #EAD6C7; color: #3D2C21; }
  .lpw.warm .lpw-btn:hover { border-color: #E5A97F; background: #FFF9F4; }
  .lpw.warm .lpw-btn.on { border-color: #F5BE98; background: #FFEBDC; color: var(--deep); }
  .lpw.warm .lpw-btn.on .lpw-count { background: #fff; }
  .lpw.warm .lpw-btn.main { border-color: var(--main); background: var(--main); color: #fff; }
  .lpw.warm .lpw-btn.main:hover { background: #A8470B; }
  .lpw.warm .lpw-x { width: 38px; }
  .lpw.warm .lpw-small { height: 30px; }
  .lpw.warm :is(.lpw-btn, .wc-in):focus-visible { outline: 2px solid var(--main); outline-offset: 2px; }

  .lpw.warm :is(.lpw-card, .lpw-join) { border-color: var(--line); border-radius: 22px; box-shadow: 0 14px 40px rgba(154,67,12,.07); }
  .lpw.warm .lpw-foot, .lpw.warm .ac-read-foot { background: #FFFCF9; border-color: var(--line); }
  .lpw.warm :is(.lpw-q-label, .lpw-foot-n, .ac-read-n, .ac-typing) { color: var(--soft); }
  .lpw.warm .lpw-q-pic { border-color: var(--line); }

  /* An option is a row that fills up with its votes */
  .lpw.warm .lpw-opt { position: relative; margin-bottom: 12px; border-radius: 15px; background: var(--tint); overflow: hidden; }
  .lpw.warm .lpw-opt-row { position: relative; z-index: 1; min-height: clamp(56px, 8.4vh, 92px); padding: 9px 20px 9px 15px; gap: 16px; font-size: clamp(17px, 1.6vw, 25px); }
  .lpw.warm .lpw-opt-letter { width: 38px; height: 38px; background: #fff; color: var(--deep); box-shadow: 0 0 0 1px #F4D8C3; }
  .lpw.warm .lpw-opt-pct { color: var(--main); }
  .lpw.warm .lpw-opt-n { min-width: 34px; font-size: 15px; color: var(--soft); }
  .lpw.warm .pr .lpw-bar { position: absolute; inset: 0; height: auto; margin: 0; border-radius: 0; background: none; }
  .lpw.warm .lpw-bar span { border-radius: 0; background: #FFD9BC linear-gradient(90deg, #FFE5D1, #FFD0AC); }
  .lpw.warm .pr.many { column-gap: 14px; }
  .lpw.warm .pr.bare .lpw-opt-row { padding-left: 20px; }
  .lpw.warm .pr.small .lpw-opt { margin-bottom: 8px; border-radius: 11px; }
  .lpw.warm .pr.many .lpw-opt-row { min-height: clamp(50px, 7vh, 72px); }
  .lpw.warm .pr.small .lpw-opt-row { min-height: 42px; padding: 5px 13px; gap: 10px; font-size: clamp(14px, 1.2vw, 17px); }
  .lpw.warm .pr.small .lpw-opt-letter { width: 28px; height: 28px; }
  .lpw.warm .pr.small .lpw-opt-pct { color: var(--deep); }
  .lpw.warm .lpw-opt.right { background: #EEFAF1; }
  .lpw.warm .lpw-opt.right::after { content: ""; position: absolute; inset: 0; z-index: 1; border: 2px solid #6BBF85; border-radius: inherit; pointer-events: none; }
  .lpw.warm .lpw-opt.right .lpw-opt-letter { background: #15803D; color: #fff; box-shadow: none; }
  .lpw.warm .lpw-opt.right .lpw-opt-pct { color: #166534; }
  .lpw.warm .lpw-opt.right .lpw-bar span { background: #C8EFD4; }

  /* To the poll: scan, or open the address and type the code */
  .lpw.warm .lpw-join { gap: 18px; background: #fff linear-gradient(180deg, #FFF1E5, #FFFAF6 70%); }
  .lpw.warm .lpw-join img { padding: 4px; border-radius: 20px; background: #fff; box-shadow: 0 0 0 1px var(--line), 0 10px 28px rgba(154,67,12,.1); }
  .lpw.warm .lpw-join-at { color: var(--soft); }
  .lpw.warm .lpw-join-at b { display: block; color: #2B211B; }
  .lpw.warm .lpw-code { padding: 8px 26px 10px; border-radius: 16px; background: #fff; box-shadow: 0 0 0 1px #F4D8C3; color: var(--main); line-height: 1.2; white-space: nowrap; }
  .lpw.warm .lpw-code small { display: block; font-size: 13px; font-weight: 600; letter-spacing: 0; color: var(--soft); }

  .lpw.warm .lpw-list { top: 60px; border-color: var(--line); box-shadow: 0 18px 44px rgba(110,48,10,.18); }
  .lpw.warm :is(.lpw-list-head, .lpw-row-votes, .wcl-text, .wcl-none) { color: var(--soft); }
  .lpw.warm :is(.lpw-row, .wcl-row):hover { background: #FFF9F4; }
  .lpw.warm .wcl-row.on { background: #FFEBDC; }
  .lpw.warm .wcl-text b { color: #2B211B; }
  .lpw.warm .wcl-row.off b { color: #7A6A60; }
  .lpw.warm .lpw-row-n { background: var(--tint); color: var(--deep); }
  .lpw.warm .lpw-row.live .lpw-row-n { background: #15803D; color: #fff; }

  .lpw.warm :is(.pr-none, .wc-none) { color: var(--soft); }
  .lpw.warm :is(.pr-none, .wc-none) b { color: #2B211B; }
  .lpw.warm :is(.pr-none, .wc-none) svg { stroke: #E8640C; opacity: .8; }
  .lpw.warm .wc-more { background: var(--tint); color: var(--deep); }

  .lpw.warm .ac-card { border-color: var(--line); background: #FFFCF9; color: inherit; }
  .lpw.warm .ac-card:is(:hover, :focus-visible) { border-color: #E5A97F; box-shadow: 0 8px 22px rgba(154,67,12,.1); }
  .lpw.warm .ac-foot { background: var(--tint); color: var(--deep); }
  .lpw.warm .ac-card.top .ac-foot { background: #DCFCE7; color: #166534; }

  @media (max-width: 760px) {
    .lpw.warm .lpw-top { height: auto; flex-wrap: wrap; gap: 8px; padding: 10px 12px; }
    .lpw.warm :is(.lpw-live, .lpw-where) { white-space: nowrap; }
    .lpw.warm .lpw-body { gap: 12px; padding: 12px; }
    .lpw.warm .lpw-card { flex: 1 0 auto; }
    .lpw.warm .lpw-q { padding: 18px 16px 4px; }
    .lpw.warm .lpw-opt-pct { color: var(--deep); }
    .lpw.warm .lpw-foot { flex-wrap: wrap; padding: 12px 16px; }
    .lpw.warm .lpw-join { flex-direction: column; gap: 12px; padding: 18px 16px; }
    .lpw.warm .lpw-join img { max-width: 190px; }
    .lpw.warm .lpw-list { top: 104px; right: 12px; width: calc(100vw - 24px); }
  }
`
