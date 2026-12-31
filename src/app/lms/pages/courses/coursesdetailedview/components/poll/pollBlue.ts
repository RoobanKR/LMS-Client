// The Live poll window in blue. Colours only: sizes and places are in LPW_CSS (livePoll.tsx),
// RESULT_CSS (PollResults.tsx), CARDS_CSS (AnswerCards.tsx) and WC_CSS (wordCloud.tsx), which
// the Live MCQ window and the phones use too and which stay light there.
export const POLL_BLUE_CSS = `
  .lpw.blue { background: #2E53A8 radial-gradient(ellipse at 30% 50%, #2D5FB8, #2E50A2); color: #fff; color-scheme: dark;
    --soft: #C9D8F2; --line: rgba(255,255,255,.2); --veil: rgba(255,255,255,.12); --sky: #60A5FA; --ink: #1B3568; }
  .lpw.blue .lpw-top { background: transparent; border-color: var(--line); }
  .lpw.blue .lpw-live i { background: #4ADE80; box-shadow: 0 0 0 4px rgba(74,222,128,.25); }
  .lpw.blue .lpw-where { color: #E1EAFA; }
  .lpw.blue :is(.lpw-kind, .lpw-here, .lpw-count) { background: rgba(16,32,72,.42); color: #fff; }

  .lpw.blue .lpw-btn { border-color: rgba(255,255,255,.32); background: var(--veil); color: #fff; }
  .lpw.blue .lpw-btn:hover { border-color: #fff; background: rgba(255,255,255,.15); }
  .lpw.blue .lpw-btn.on { border-color: #DBEAFE; background: #DBEAFE; color: var(--ink); }
  .lpw.blue .lpw-btn.on .lpw-count { background: rgba(27,53,104,.14); color: var(--ink); }
  .lpw.blue .lpw-btn.main { border-color: #fff; background: #fff; color: var(--ink); }
  .lpw.blue .lpw-btn.main:hover { background: #DBEAFE; }
  .lpw.blue :is(.lpw-btn, .wc-in):focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

  .lpw.blue .lpw-card { background: #1B3568 radial-gradient(ellipse at 40% 50%, #1A3F77, #1B3568); border-color: transparent; }
  .lpw.blue .lpw-foot, .lpw.blue .ac-read-foot { background: rgba(0,0,0,.16); border-color: var(--line); }
  .lpw.blue :is(.lpw-q-label, .lpw-foot-n, .ac-read-n, .ac-typing) { color: var(--soft); }
  .lpw.blue .lpw-q-pic { border-color: var(--line); }
  .lpw.blue .lpw-join { background: rgba(255,255,255,.08); border-color: var(--line); }
  .lpw.blue .lpw-join img { border-radius: 10px; }
  .lpw.blue :is(.lpw-join-at, .lpw-join-at b, .lpw-code) { color: #fff; }

  .lpw.blue .lpw-list { background: #152A55; border-color: rgba(255,255,255,.26); box-shadow: 0 18px 44px rgba(0,0,0,.45); }
  .lpw.blue :is(.lpw-list-head, .lpw-row-votes, .wcl-text, .wcl-none) { color: var(--soft); }
  .lpw.blue :is(.lpw-row, .wcl-row):hover { background: rgba(255,255,255,.07); }
  .lpw.blue .wcl-row.on { background: rgba(96,165,250,.26); }
  .lpw.blue .wcl-text b { color: #fff; }
  .lpw.blue .wcl-row.off b { color: #A9BCDD; }
  .lpw.blue .lpw-row-n { background: rgba(255,255,255,.16); color: #fff; }
  .lpw.blue .lpw-row.live .lpw-row-n { background: #4ADE80; color: #052E16; }
  .lpw.blue .lpw-now { color: #86EFAC; }

  .lpw.blue .lpw-opt-letter { background: rgba(255,255,255,.16); color: #fff; }
  .lpw.blue .lpw-opt.right .lpw-opt-letter { background: #4ADE80; color: #052E16; }
  .lpw.blue :is(.lpw-opt-n, .pr-avg) { color: var(--soft); }
  .lpw.blue .lpw-bar { background: rgba(255,255,255,.16); }
  .lpw.blue .lpw-bar span { background: var(--sky); }
  .lpw.blue .lpw-opt.right .lpw-bar span { background: #4ADE80; }

  .lpw.blue .pr-pair > span { background: rgba(255,255,255,.14); }
  .lpw.blue .pr-pair > i { background: rgba(255,255,255,.34); }
  .lpw.blue .pr-pair > div { border-color: rgba(255,255,255,.3); }
  .lpw.blue .pr-pair .fill { background: rgba(96,165,250,.42); }
  .lpw.blue .pr-pair.right > i { background: #4ADE80; }
  .lpw.blue .pr-pair.right > div { border-color: #4ADE80; }
  .lpw.blue .pr-pair.right .fill { background: rgba(74,222,128,.28); }
  .lpw.blue .pr-pair svg { stroke: #86EFAC; }
  .lpw.blue .pr-toput b { border-color: #93C5FD; background: rgba(96,165,250,.2); }

  .lpw.blue .pr-col i { background: #4E7FC4; }
  .lpw.blue .pr-col.most i { background: #7DB6FC; }
  .lpw.blue .pr-col.right i { background: #4ADE80; }
  .lpw.blue .pr-col > span { border-color: rgba(255,255,255,.45); }
  .lpw.blue .pr-facts { color: var(--soft); }
  .lpw.blue .pr-facts b { color: #fff; }
  .lpw.blue .pr-why { background: rgba(74,222,128,.16); border-color: rgba(74,222,128,.55); }

  .lpw.blue :is(.pr-none, .wc-none) { color: var(--soft); }
  .lpw.blue :is(.pr-none, .wc-none) b { color: #fff; }
  .lpw.blue :is(.pr-none, .wc-none) svg { stroke: #93C5FD; opacity: 1; }
  .lpw.blue .wc-more { background: rgba(255,255,255,.16); color: #fff; }

  .lpw.blue .ac-card:not(.note) { border-color: rgba(255,255,255,.26); background: rgba(255,255,255,.09); color: #fff; }
  .lpw.blue .ac-card:not(.note):is(:hover, :focus-visible) { border-color: #93C5FD; box-shadow: 0 6px 18px rgba(0,0,0,.3); }
  .lpw.blue .ac-card.right { border-color: #4ADE80; background: rgba(74,222,128,.17); }
  .lpw.blue .ac-card:not(.note) .ac-foot { color: var(--soft); }
  .lpw.blue .ac-card.right :is(.ac-foot, .ac-ok) { color: #BBF7D0; }
  .lpw.blue .ac.rows .ac-foot { background: rgba(255,255,255,.14); color: #fff; }
  .lpw.blue .ac.rows .ac-card.top .ac-foot { background: #DCFCE7; color: #166534; }
  .lpw.blue .ac-card.note:is(:hover, :focus-visible) { border-color: var(--sky); }
  .lpw.blue .ac-read { background: #1B3568; }
  .lpw.blue .ac-typing i { background: #93C5FD; }
`
