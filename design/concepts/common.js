/* 시안 공통: 실제 데이터(월요일 14:50 기준)로 상태 문구와 타임라인 막대를 만든다. */
(function () {
  const D = window.CONCEPT_DATA;
  const Q = D.q;
  const RANGE = [540, 1320];

  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);

  function info(r) {
    if (r.s === 'OCC') return { tone: 'occ', label: '수업 중', detail: `${fmt(r.i)} 종료`, right: `${r.i - Q}분 뒤` };
    if (r.s === 'SOON') return { tone: 'soon', label: '곧 수업', detail: `${fmt(r.i)} 시작`, right: `${r.i - Q}분` };
    if (r.i === null) return { tone: 'free', label: '비어 있음', detail: '오늘 남은 수업 없음', right: '오늘 계속' };
    return { tone: 'free', label: '비어 있음', detail: `${fmt(r.i)}까지`, right: dur(r.i - Q) };
  }

  const pct = (m) => ((m - RANGE[0]) / (RANGE[1] - RANGE[0])) * 100;

  /** kinds: past | lec | soon | free  → 각 시안이 클래스 색을 정한다 */
  function bar(r, cls = 'seg') {
    const out = [];
    const ses = r.ses;
    for (const [a, b] of ses) {
      const kind = b <= Q ? 'past' : r.s === 'SOON' && a === r.i ? 'soon' : 'lec';
      out.push(`<i class="${cls} ${kind}" style="left:${pct(a)}%;width:${pct(b) - pct(a)}%"></i>`);
    }
    let cur = Q;
    for (const [a, b] of ses) {
      if (b <= cur) continue;
      if (a > cur && (cur === Q || a - cur >= 20))
        out.push(`<i class="${cls} free" style="left:${pct(cur)}%;width:${pct(a) - pct(cur)}%"></i>`);
      cur = Math.max(cur, b);
    }
    if (cur < RANGE[1]) out.push(`<i class="${cls} free" style="left:${pct(cur)}%;width:${100 - pct(cur)}%"></i>`);
    out.push(`<i class="now" style="left:${pct(Q)}%"></i>`);
    return out.join('');
  }

  const tone = (b) => (b.empty === 0 ? 'none' : b.empty / b.total >= 0.5 ? 'many' : 'few');

  window.C = { D, Q, fmt, dur, info, bar, pct, tone, ticks: [9, 12, 15, 18, 22] };
})();
