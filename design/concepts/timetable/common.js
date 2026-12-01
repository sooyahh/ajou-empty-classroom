/* 내 시간표 시안 공통: 실제 과목 데이터로 격자 블록을 만든다. */
(function () {
  const D = window.TT;
  const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
  const DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금' };
  // 브랜드 파랑 계열 5단계 (과목 구분)
  const TINTS = [
    { bg: '#E3EFFC', bar: '#0072CE', text: '#0B3D6B' },
    { bg: '#E6EEF7', bar: '#4A6A8C', text: '#26384C' },
    { bg: '#E4F0F6', bar: '#2B8AB0', text: '#123F52' },
    { bg: '#ECEBF8', bar: '#5B5FB8', text: '#2A2C5E' },
    { bg: '#EEF1F4', bar: '#6B7684', text: '#333D4B' },
  ];
  const fmt = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);
  const credits = D.courses.reduce((a, c) => a + (c.credits || 3), 0);

  function grid(el, { start = 540, end = 1110, rowH = 52, today = 'wed', nowMin = 760, compact = false } = {}) {
    const hours = [];
    for (let h = start / 60; h < end / 60; h++) hours.push(h);
    const H = ((end - start) / 60) * rowH;
    const y = (m) => ((m - start) / 60) * rowH;
    let html = `<div class="g-head"><span></span>${DAYS.map((d) => `<span class="${d === today ? 'today' : ''}">${DAY_KO[d]}</span>`).join('')}</div>`;
    html += `<div class="g-body" style="height:${H}px"><div class="g-hours">${hours.map((h) => `<span style="top:${y(h * 60)}px">${h}</span>`).join('')}</div>`;
    html += DAYS.map((d) => {
      let col = `<div class="g-col ${d === today ? 'today' : ''}">`;
      hours.forEach((h) => (col += `<i class="g-line" style="top:${y(h * 60)}px"></i>`));
      D.courses.forEach((c, i) => {
        const t = TINTS[i % TINTS.length];
        c.slots.filter((s) => s.day === d).forEach((s) => {
          col += `<div class="blk" style="top:${y(s.startMin)}px;height:${y(s.endMin) - y(s.startMin) - 2}px;background:${t.bg};border-left-color:${t.bar};color:${t.text}"><b>${c.title}</b>${compact ? '' : `<small>${s.roomShortCode}</small>`}</div>`;
        });
      });
      D.gaps.filter((g) => g.day === d).forEach((g) => {
        const pct = Math.round((g.free / g.total) * 100);
        col += `<button class="gap" style="top:${y(g.startMin) + 3}px;height:${y(g.endMin) - y(g.startMin) - 8}px"><span class="gap-t">공강 ${dur(g.endMin - g.startMin)}</span><span class="gap-n"><i class="ring" style="--p:${pct}"></i>빈 강의실 <b>${g.free}곳</b></span></button>`;
      });
      if (d === today && nowMin > start && nowMin < end) col += `<i class="now" style="top:${y(nowMin)}px"></i>`;
      return col + '</div>';
    }).join('');
    html += '</div>';
    el.innerHTML = html;
  }

  function courseList(el) {
    el.innerHTML = D.courses
      .map((c, i) => {
        const t = TINTS[i % TINTS.length];
        const when = c.slots.map((s) => `${DAY_KO[s.day]} ${fmt(s.startMin)}`).join(', ');
        return `<li><i class="dot" style="background:${t.bar}"></i><div class="ci"><b>${c.title}</b><span>${when} · ${c.slots[0].roomShortCode} · ${c.professor}</span></div><button class="x" aria-label="빼기">×</button></li>`;
      })
      .join('');
  }

  window.TTC = { D, DAYS, DAY_KO, TINTS, fmt, dur, credits, grid, courseList };
})();
