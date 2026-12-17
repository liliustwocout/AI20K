'use strict';

/* =========================================================
   Tiện ích
   ========================================================= */
const TYPE_LABEL = {
  single: 'Một đáp án', multi: 'Nhiều đáp án', tf: 'Đúng / Sai', fill: 'Điền chỗ trống',
  match: 'Ghép cặp', order: 'Sắp xếp', essay: 'Tự luận',
};
const TYPE_HINT = {
  multi: 'Chọn tất cả đáp án đúng.',
  match: 'Chọn vế phải tương ứng cho từng mục.',
  order: 'Kéo thả hoặc dùng nút ↑ ↓ để xếp đúng thứ tự.',
  essay: 'Viết câu trả lời ngắn, rồi đối chiếu với đáp án mẫu.',
};
const TYPES_ORDER = ['single', 'multi', 'tf', 'fill', 'match', 'order', 'essay'];
const P = 'ai20k-arena:';

const LS = {
  get(k, d) { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch { /* bộ nhớ đầy */ } },
  del(k) { try { localStorage.removeItem(P + k); } catch { /* bỏ qua */ } },
};

function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v; // chỉ dùng cho SVG tĩnh của app
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else if (k === 'style') e.setAttribute('style', v);
      else e.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const pad2 = (n) => String(n).padStart(2, '0');

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function shuffled(arr, seedStr) {
  let s = hash(seedStr);
  const rand = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/,/g, '.').replace(/[“”"'`]/g, '').replace(/\s+/g, ' ').trim().replace(/[.;:!?]+$/, '');
}
function sameAnswer(a, b) {
  const x = norm(a), y = norm(b);
  return x.length > 0 && (x === y || x.replace(/[\s\-_]/g, '') === y.replace(/[\s\-_]/g, ''));
}
const BLANK_RE = /\{\{(.+?)\}\}/g;
const fillParts = (q) => q.fill_text.split(/\{\{(.+?)\}\}/);
const blanks = (q) => [...q.fill_text.matchAll(BLANK_RE)].map(m => m[1]);
function fmtTime(sec) { sec = Math.max(0, Math.round(sec)); return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`; }
function fmtDate(ts) { return new Date(ts).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
function sourceLabel(src) {
  let s = String(src || '').replace(/Track2__/g, '').replace(/\.txt/g, '').replace(/_20/g, ' ');
  try { s = decodeURIComponent(s); } catch { /* giữ nguyên */ }
  return s.replace(/_/g, ' ');
}

/* =========================================================
   Dữ liệu
   ========================================================= */
let DATA = null;
let timerHandle = null;
let keyHandler = null;
let slideDir = 'next';

const TRACK_META = {
  common: { cls: 'common', glyph: 'C', short: 'Phần chung', name: 'Phần chung', sub: 'Day 1–15', style: 'Nền tảng' },
  t1: { cls: 't1', glyph: '1', short: 'Track 1', name: 'AI Product', sub: 'Track 1', style: 'Chiến lược' },
  t2: { cls: 't2', glyph: '2', short: 'Track 2', name: 'AI Infra & Data', sub: 'Track 2', style: 'Hạ tầng' },
  t3: { cls: 't3', glyph: '3', short: 'Track 3', name: 'Agent Engineering', sub: 'Track 3', style: 'Kỹ thuật' },
  t4: { cls: 't4', glyph: '4', short: 'Track 4', name: 'Perception', sub: 'Track 4', style: 'Thị giác' },
};
const TRACK_ORDER = { common: 0, t1: 1, t2: 2, t3: 3, t4: 4 };
const TYPE_RANK = Object.fromEntries(TYPES_ORDER.map((t, i) => [t, i]));

const collection = (id) => DATA.collections.find(c => c.id === id);
function getSet(colId, n) {
  const c = collection(colId);
  if (!c) return null;
  if (n === 'all') {
    const questions = Object.values(DATA.questions)
      .filter(q => q.track === 'common' || q.track === colId)
      .sort((a, b) => TRACK_ORDER[a.track] - TRACK_ORDER[b.track] || a.day - b.day || TYPE_RANK[a.type] - TYPE_RANK[b.type]);
    return { col: c, n: 'all', questions };
  }
  const s = c.sets.find(x => x.n === n);
  if (!s) return null;
  return { col: c, n, questions: s.ids.map(id => DATA.questions[id]).filter(Boolean) };
}
const setTitle = (set) => `${TRACK_META[set.col.id]?.short || set.col.title} · ${set.n === 'all' ? 'Toàn bộ' : 'Bộ ' + pad2(set.n)}`;
const lessonKey = (q) => `${q.track}:${pad2(q.day)}`;

/* =========================================================
   Trả lời & chấm điểm
   ========================================================= */
function initialOrder(q) {
  let seq = shuffled(q.steps.map((_, i) => i), q.id + ':order');
  if (seq.every((v, i) => v === i)) seq = seq.slice(1).concat(seq[0]);
  return seq;
}
function emptyResp(q) {
  switch (q.type) {
    case 'multi': return { choices: [] };
    case 'fill': return { values: blanks(q).map(() => '') };
    case 'match': return { map: {} };
    case 'order': return { seq: initialOrder(q), touched: false };
    case 'essay': return { text: '' };
    default: return { value: null };
  }
}
function isAnswered(q, r) {
  if (!r) return false;
  switch (q.type) {
    case 'single': case 'tf': return !!r.value;
    case 'multi': return r.choices.length > 0;
    case 'fill': return r.values.some(v => v.trim());
    case 'match': return Object.values(r.map).some(Boolean);
    case 'order': return !!r.touched;
    case 'essay': return r.text.trim().length > 0;
  }
  return false;
}
const correctLetters = (q) => String(q.answer).split(',').map(s => s.trim()).filter(Boolean).sort();
function grade(q, r) {
  if (q.type === 'essay') {
    if (r && r.self === true) return { status: 'correct' };
    if (r && r.self === false) return { status: 'wrong' };
    return { status: 'ungraded' };
  }
  if (!isAnswered(q, r)) return { status: 'unanswered' };
  switch (q.type) {
    case 'single': case 'tf': return { status: r.value === q.answer ? 'correct' : 'wrong' };
    case 'multi': return { status: r.choices.slice().sort().join() === correctLetters(q).join() ? 'correct' : 'wrong' };
    case 'fill': {
      const per = blanks(q).map((_, i) => (q.fill_accept[i] || []).some(a => sameAnswer(a, r.values[i])));
      return { status: per.every(Boolean) ? 'correct' : 'wrong', per };
    }
    case 'match': {
      const per = q.pairs.map((p, i) => r.map[i] === p[1]);
      return { status: per.every(Boolean) ? 'correct' : 'wrong', per };
    }
    case 'order': {
      const per = r.seq.map((s, i) => s === i);
      return { status: per.every(Boolean) ? 'correct' : 'wrong', per };
    }
  }
  return { status: 'unanswered' };
}
function summarize(qs, resp) {
  let score = 0, total = 0, wrong = 0, blank = 0, essay = 0;
  const byLesson = {}, byType = {};
  for (const q of qs) {
    const g = grade(q, resp[q.id]);
    const d = (byLesson[lessonKey(q)] ||= { ok: 0, n: 0, label: q.label || q.topic || `Day ${q.day}` });
    const t = (byType[q.type] ||= { ok: 0, n: 0 });
    if (q.type === 'essay') { essay++; continue; }
    total++; d.n++; t.n++;
    if (g.status === 'correct') { score++; d.ok++; t.ok++; }
    else if (g.status === 'unanswered') blank++;
    else wrong++;
  }
  return { score, total, wrong, blank, essay, byLesson, byType };
}
function rankOf(pct) {
  if (pct >= 90) return { L: 'S', c: 'var(--yellow)', line: 'Áp đảo hoàn toàn. Bộ đề này không còn là đối thủ.' };
  if (pct >= 80) return { L: 'A', c: 'var(--cyan)', line: 'Thắng thuyết phục. Vài đòn nữa là chạm hạng S.' };
  if (pct >= 65) return { L: 'B', c: 'var(--green)', line: 'Thắng trận. Luyện lại các câu sai để mạnh hơn.' };
  if (pct >= 50) return { L: 'C', c: 'var(--orange)', line: 'Thắng sát nút. Xem lại phần thua điểm nhé.' };
  return { L: 'D', c: 'var(--red)', line: 'Thua trận này. Vào luyện công rồi tái đấu.' };
}
function pipsFor(pct) { return pct >= 90 ? 3 : pct >= 70 ? 2 : pct >= 50 ? 1 : 0; }

/* =========================================================
   Hộp thoại xác nhận
   ========================================================= */
function ask({ title, text, ok = 'Đồng ý', cancel = 'Huỷ', danger = false }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const close = (v) => { back.remove(); document.removeEventListener('keydown', onKey); prev && prev.focus && prev.focus(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape' && cancel) close(false); };
    const okBtn = el('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', onclick: () => close(true) }, ok);
    const back = el('div', { class: 'modal-back', onclick: (e) => { if (e.target === back && cancel) close(false); } },
      el('div', { class: 'card modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        el('h2', null, title),
        text ? el('p', { class: 'muted' }, text) : null,
        el('div', { class: 'row' },
          cancel ? el('button', { class: 'btn ghost', type: 'button', onclick: () => close(false) }, cancel) : null,
          okBtn)));
    document.body.append(back);
    document.addEventListener('keydown', onKey);
    okBtn.focus();
  });
}

/* =========================================================
   Hiển thị một câu hỏi
   ========================================================= */
// opts: { locked, reveal, onChange(soft, why), selfGrade, anim }
function renderQuestion(q, r, num, total, opts) {
  const { locked, reveal } = opts;
  const g = reveal ? grade(q, r) : null;
  const wrap = el('article', { class: `card question ${opts.anim ? 'enter-' + slideDir : ''}` });
  const where = q.track === 'common' ? `Day ${q.day}` : `${TRACK_META[q.track]?.short || q.track} · Day ${q.day}`;

  wrap.append(el('div', { class: 'q-top' },
    el('span', { class: 'q-num' }, el('b', null, num), total ? `/${total}` : ''),
    el('span', { class: `q-badge ${q.type}` }, TYPE_LABEL[q.type]),
    el('span', { class: 'q-topic' }, q.topic ? `${where} · ${q.topic}` : where),
    el('span', { class: 'q-pts' }, q.type === 'essay' ? 'Tự chấm' : '1 điểm')));

  if (q.type !== 'fill') wrap.append(el('p', { class: 'q-text' }, q.question));
  if (TYPE_HINT[q.type] && !locked) wrap.append(el('p', { class: 'hint' }, TYPE_HINT[q.type]));
  const change = (soft) => opts.onChange && opts.onChange(soft);

  if (q.type === 'single' || q.type === 'multi') {
    const right = correctLetters(q);
    const box = el('div', { class: 'options', role: q.type === 'single' ? 'radiogroup' : 'group' });
    for (const k of Object.keys(q.options)) {
      const chosen = q.type === 'single' ? r.value === k : r.choices.includes(k);
      let cls = 'option';
      if (reveal) { if (right.includes(k)) cls += ' is-correct'; else if (chosen) cls += ' is-wrong'; }
      else if (chosen) cls += ' selected';
      box.append(el('button', {
        class: cls, type: 'button', disabled: locked,
        role: q.type === 'single' ? 'radio' : 'checkbox', 'aria-checked': chosen ? 'true' : 'false',
        onclick: () => {
          if (q.type === 'single') r.value = k;
          else r.choices = chosen ? r.choices.filter(x => x !== k) : r.choices.concat(k);
          change(false);
        },
      }, el('span', { class: 'key' }, k), el('span', { class: 'txt' }, q.options[k])));
    }
    wrap.append(box);
  }

  if (q.type === 'tf') {
    const box = el('div', { class: 'options tf', role: 'radiogroup' });
    for (const v of ['Đúng', 'Sai']) {
      const chosen = r.value === v;
      let cls = 'option';
      if (reveal) { if (q.answer === v) cls += ' is-correct'; else if (chosen) cls += ' is-wrong'; }
      else if (chosen) cls += ' selected';
      box.append(el('button', {
        class: cls, type: 'button', disabled: locked, role: 'radio', 'aria-checked': chosen ? 'true' : 'false',
        onclick: () => { r.value = v; change(false); },
      }, v.toUpperCase()));
    }
    wrap.append(box);
  }

  if (q.type === 'fill') {
    const p = el('p', { class: 'q-text fill-text' });
    let bi = 0;
    fillParts(q).forEach((part, i) => {
      if (i % 2 === 0) { p.append(part); return; }
      const idx = bi++;
      const cls = reveal && g.per ? (g.per[idx] ? 'is-correct' : 'is-wrong') : '';
      p.append(el('input', {
        type: 'text', class: cls, disabled: locked, 'aria-label': `Chỗ trống ${idx + 1}`,
        size: Math.max(8, part.length + 2), value: r.values[idx] || '', autocomplete: 'off', spellcheck: 'false',
        oninput: (e) => { r.values[idx] = e.target.value; change(true); },
      }));
      if (reveal && g.per && !g.per[idx]) p.append(el('span', { class: 'fill-fix' }, `→ ${part}`));
    });
    wrap.append(p);
  }

  if (q.type === 'match') {
    const rights = shuffled(q.pairs.map(p => p[1]), q.id + ':match');
    const box = el('div', { class: 'match' });
    q.pairs.forEach((pair, i) => {
      const cls = reveal && g.per ? (g.per[i] ? 'is-correct' : 'is-wrong') : '';
      const sel = el('select', {
        class: cls, disabled: locked, 'aria-label': `Ghép cho: ${pair[0]}`,
        onchange: (e) => { r.map[i] = e.target.value || undefined; change(false); },
      }, el('option', { value: '' }, '— chọn —'), rights.map(t => el('option', { value: t }, t)));
      sel.value = r.map[i] || '';
      box.append(el('div', { class: 'match-row' }, el('div', { class: 'left' }, pair[0]), sel,
        reveal && g.per && !g.per[i] ? el('div', { class: 'match-fix' }, `Đáp án: ${pair[1]}`) : null));
    });
    wrap.append(box);
  }

  if (q.type === 'order') {
    const list = el('ol', { class: 'order-list' });
    let dragFrom = null;
    const moveTo = (from, to) => {
      if (to < 0 || to >= r.seq.length || from === to) return;
      const [x] = r.seq.splice(from, 1);
      r.seq.splice(to, 0, x);
      r.touched = true;
      change(false);
    };
    r.seq.forEach((stepIdx, pos) => {
      const cls = reveal && g.per ? (g.per[pos] ? 'is-correct' : 'is-wrong') : '';
      const li = el('li', {
        class: cls, draggable: locked ? null : 'true',
        ondragstart: (e) => { dragFrom = pos; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; },
        ondragend: () => li.classList.remove('dragging'),
        ondragover: (e) => { if (dragFrom !== null) { e.preventDefault(); li.classList.add('drop-over'); } },
        ondragleave: () => li.classList.remove('drop-over'),
        ondrop: (e) => { e.preventDefault(); li.classList.remove('drop-over'); if (dragFrom !== null) moveTo(dragFrom, pos); dragFrom = null; },
      },
        el('span', { class: 'num' }, pos + 1),
        el('span', { class: 'txt' }, q.steps[stepIdx]),
        locked ? null : el('span', { class: 'mv' },
          el('button', { type: 'button', 'aria-label': 'Đưa lên', disabled: pos === 0, onclick: () => moveTo(pos, pos - 1) }, '↑'),
          el('button', { type: 'button', 'aria-label': 'Đưa xuống', disabled: pos === r.seq.length - 1, onclick: () => moveTo(pos, pos + 1) }, '↓')));
      list.append(li);
    });
    wrap.append(list);
  }

  if (q.type === 'essay') {
    wrap.append(el('textarea', {
      class: 'essay', disabled: locked, 'aria-label': 'Câu trả lời của bạn', placeholder: 'Viết câu trả lời của bạn…',
      value: r.text || '', oninput: (e) => { r.text = e.target.value; change(true); },
    }));
  }

  if (reveal) wrap.append(renderFeedback(q, r, g, opts));
  return wrap;
}

function renderFeedback(q, r, g, opts) {
  const V = {
    correct: ['ok', 'Chính xác'],
    wrong: ['bad', 'Chưa đúng'],
    unanswered: ['bad', 'Chưa trả lời'],
    ungraded: ['neutral', 'Đối chiếu đáp án mẫu rồi tự chấm'],
  }[g.status].slice();
  if (q.type === 'essay' && g.status !== 'ungraded') V[1] = g.status === 'correct' ? 'Tự chấm: Đạt' : 'Tự chấm: Chưa đạt';
  const head = el('div', { class: 'fb-head' }, el('span', { class: 'verdict' }, V[1]));
  const box = el('div', { class: `feedback ${V[0]}` }, head);

  if (['single', 'multi', 'tf'].includes(q.type) && g.status !== 'correct') head.append(el('span', { class: 'ans' }, `Đáp án đúng: ${q.answer}`));
  if (q.type === 'fill' && g.status !== 'correct') head.append(el('span', { class: 'ans' }, `Đáp án: ${blanks(q).join(' · ')}`));
  if (q.type === 'match' && g.status === 'unanswered') box.append(el('ol', null, q.pairs.map(p => el('li', null, `${p[0]} → ${p[1]}`))));
  if (q.type === 'order' && g.status !== 'correct') box.append(el('p', { class: 'ans' }, 'Thứ tự đúng:'), el('ol', null, q.steps.map(s => el('li', null, s))));
  if (q.type === 'essay') {
    box.append(el('p', null, el('b', null, 'Đáp án mẫu: '), q.model_answer));
    if (opts.selfGrade) {
      box.append(el('div', { class: 'self-grade' },
        el('button', { class: 'btn sm cyan', type: 'button', 'aria-pressed': r.self === true ? 'true' : 'false', onclick: () => { r.self = true; opts.onChange(false, 'self'); } }, 'Mình trả lời đạt'),
        el('button', { class: 'btn sm', type: 'button', 'aria-pressed': r.self === false ? 'true' : 'false', onclick: () => { r.self = false; opts.onChange(false, 'self'); } }, 'Chưa đạt')));
    }
  }
  if (q.explanation) box.append(el('p', null, q.explanation));
  if (q.source) box.append(el('p', { class: 'src' }, `Nguồn: ${sourceLabel(q.source)}`));
  return box;
}

function numberGrid(qs, idx, statusOf, onPick) {
  const grid = el('div', { class: 'num-grid', role: 'navigation', 'aria-label': 'Danh sách câu hỏi' });
  qs.forEach((q, i) => {
    const st = statusOf(q, i);
    grid.append(el('button', {
      type: 'button', class: [i === idx ? 'current' : st.cls, st.flag ? 'flagged' : ''].join(' '),
      'aria-label': `Câu ${i + 1}`, 'aria-current': i === idx ? 'step' : null, onclick: () => onPick(i),
    }, i + 1));
  });
  requestAnimationFrame(() => {
    const cur = grid.querySelector('.current');
    if (cur && grid.scrollHeight > grid.clientHeight + 4) {
      const off = cur.getBoundingClientRect().top - grid.getBoundingClientRect().top + grid.scrollTop;
      grid.scrollTop = off - grid.clientHeight / 2;
    }
  });
  return grid;
}
const legend = (items) => el('div', { class: 'legend' }, items.map(([bg, label]) => el('span', null, el('i', { style: `background:${bg}` }), label)));
let navOpen = null;
function navBlock(qs, ...kids) {
  if (navOpen === null) navOpen = true;
  return el('details', { class: 'nav-details', open: navOpen, ontoggle: (e) => { navOpen = e.target.open; } },
    el('summary', null, `Danh sách câu (${qs.length})`), ...kids);
}
/* Cột trái là ngăn kéo trên màn hẹp; mọi thứ nằm gọn trong một khung hình */
function quizLayout(side, main, label) {
  const lay = el('div', { class: 'quiz-layout' });
  const close = () => lay.classList.remove('side-open');
  lay.append(
    el('aside', { class: 'card side' },
      el('button', { class: 'btn ghost sm side-close', type: 'button', onclick: close }, 'Đóng'),
      ...side.filter(Boolean)),
    el('div', { class: 'side-scrim', onclick: close }),
    el('div', { class: 'main-col' },
      el('div', { class: 'mobile-bar' },
        el('a', { class: 'back', href: '#/' }, '←'),
        el('span', { class: 'mb-title' }, label || ''),
        el('button', { class: 'btn sm', type: 'button', onclick: () => lay.classList.add('side-open') }, 'Danh sách câu')),
      ...main.filter(Boolean)));
  return lay;
}
function scrollToQuestion() {
  document.querySelector('.question')?.scrollTo({ top: 0 });
}

/* Thanh máu: hai lớp, lớp trắng trễ nhịp tạo cảm giác "mất máu" */
let lastHp = {};
function hpBar(id, cls, who, value, pct) {
  const prev = lastHp[id] ?? pct;
  lastHp[id] = pct;
  const lag = el('i', { class: 'lag', style: `width:${prev}%` });
  const fill = el('i', { class: 'fill', style: `width:${pct}%` });
  requestAnimationFrame(() => requestAnimationFrame(() => { lag.style.width = pct + '%'; }));
  return el('div', { class: `hp ${cls} ${pct < 25 ? 'low' : ''}` },
    el('div', { class: 'who' }, el('span', null, who), el('span', null, value)),
    el('div', { class: 'bar', role: 'meter', 'aria-label': who, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct) }, lag, fill));
}

/* Xuất bộ đề dạng văn bản */
function toText(qs) {
  return qs.map((q, i) => {
    const n = i + 1, L = [];
    if (q.type === 'single' || q.type === 'multi') L.push(`Câu ${n}: ${q.question}`, ...Object.keys(q.options).map(k => `${k}. ${q.options[k]}`), `Đáp án: ${q.answer}`, `Giải thích: ${q.explanation || ''}`);
    else if (q.type === 'tf') L.push(`Câu ${n}: ${q.question}`, `Đáp án: ${q.answer}`, `Giải thích: ${q.explanation || ''}`);
    else if (q.type === 'fill') L.push(`Câu ${n}: ${q.fill_text}`, `Giải thích: ${q.explanation || ''}`);
    else if (q.type === 'match') L.push(`Câu ${n}: ${q.question}`, ...q.pairs.map(p => `- ${p[0]} => ${p[1]}`));
    else if (q.type === 'order') L.push(`Câu ${n}: ${q.question}`, 'Thứ tự:', ...q.steps.map(s => `- ${s}`));
    else if (q.type === 'essay') L.push(`Câu ${n}: ${q.question}`, `Đáp án mẫu: ${q.model_answer}`);
    return L.join('\n');
  }).join('\n\n') + '\n';
}
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* =========================================================
   Trang chủ: chọn đấu sĩ → chọn màn → chọn chế độ
   ========================================================= */
function bestPct(colId, n) {
  const hist = LS.get(`hist:${colId}:${n}`, []);
  if (!hist.length) return null;
  return Math.max(...hist.map(h => (h.total ? (h.score / h.total) * 100 : 0)));
}

function viewHome(app) {
  const pref = Object.assign({ col: 'common', n: 1, mode: 'review', mins: 60 }, LS.get('home', {}));
  if (!collection(pref.col)) pref.col = DATA.collections[0].id;
  const save = () => LS.set('home', pref);
  const total = Object.keys(DATA.questions).length;
  const totalSets = DATA.collections.reduce((s, c) => s + c.sets.length, 0);
  const maxCount = Math.max(...DATA.collections.map(c => getSet(c.id, 'all').questions.length));

  const roster = el('div', { class: 'roster', role: 'group', 'aria-label': 'Chọn track' });
  const left = el('section', { class: 'card sets-card' });
  const right = el('section', { class: 'card mode-card' });
  app.append(el('div', { class: 'home' },
    el('section', { class: 'hero' },
      el('h1', { class: 'hero-title', 'aria-label': 'AI20K' },
        [...'AI20K'].map((ch, i) => el('span', { class: `ch ${i >= 2 ? 'hot' : ''}`, 'aria-hidden': 'true', style: `animation-delay:${i * 0.07}s` }, ch))),
      el('div', { class: 'hero-info' },
        el('div', { class: 'hero-kicker' }, 'AI20K Khóa V · Ôn thi giữa kỳ'),
        el('p', { class: 'hero-sub' }, 'Chọn track, chọn một bộ đề, rồi luyện công có giải thích hoặc vào trận thi thử có đồng hồ.'),
        el('div', { class: 'hero-stats' },
          el('div', { class: 'stat-chip' }, el('b', null, total), el('span', null, 'câu hỏi')),
          el('div', { class: 'stat-chip' }, el('b', null, totalSets), el('span', null, 'bộ đề')),
          el('div', { class: 'stat-chip' }, el('b', null, 7), el('span', null, 'dạng câu'))),
        el('p', { class: 'notice' }, el('b', null, 'Lưu ý: '), 'đề ôn tập soạn từ slide bài giảng, không phải đề thi chính thức.'))),
    roster,
    el('div', { class: 'mission' }, left, right)));

  function renderRoster() {
    roster.replaceChildren(...DATA.collections.map(c => {
      const m = TRACK_META[c.id] || TRACK_META.t1;
      const on = c.id === pref.col;
      const count = getSet(c.id, 'all').questions.length;
      return el('button', {
        class: `fighter ${m.cls}`, type: 'button', 'aria-pressed': on ? 'true' : 'false',
        onclick: (e) => {
          if (pref.col === c.id) return;
          pref.col = c.id; pref.n = 1; save(); renderRoster(); renderSets(); renderPanel();
          if (window.FX) { FX.slash(false, -10); FX.burst(e.clientX, e.clientY, 20, 0.6); }
        },
      },
        el('span', { class: 'glyph', 'aria-hidden': 'true' }, m.glyph),
        el('span', { class: 'tag' }, m.sub),
        el('span', { class: 'ready', 'aria-hidden': 'true' }, 'ĐÃ CHỌN'),
        el('div', { class: 'name' }, m.name),
        el('div', { class: 'short', 'aria-hidden': 'true' }, c.id === 'common' ? 'Chung' : m.name),
        el('div', { class: 'desc' }, c.desc),
        el('div', { class: 'power' },
          el('span', null, `${count} câu · ${c.sets.length} bộ đề`),
          el('div', { class: 'meter' }, el('i', { style: `width:${(count / maxCount) * 100}%` }))));
    }));
  }

  function renderSets() {
    const c = collection(pref.col);
    const tiles = c.sets.map(s => {
      const best = bestPct(c.id, s.n);
      const pips = best == null ? 0 : pipsFor(best);
      return el('button', {
        class: 'stage', type: 'button', 'aria-pressed': pref.n === s.n ? 'true' : 'false',
        'aria-label': `Bộ ${s.n}, ${s.ids.length} câu${best != null ? `, điểm thi cao nhất ${Math.round(best)}%` : ''}`,
        onclick: () => { pref.n = s.n; save(); renderSets(); renderPanel(); },
      }, el('div', { class: 'pips', 'aria-hidden': 'true' }, [0, 1, 2].map(i => el('i', { class: i < pips ? 'on' : '' }))),
        el('div', { class: 'n' }, pad2(s.n)), el('div', { class: 'l' }, `${s.ids.length} câu`));
    });
    tiles.push(el('button', {
      class: 'stage all', type: 'button', 'aria-pressed': pref.n === 'all' ? 'true' : 'false',
      onclick: () => { pref.n = 'all'; pref.mode = 'review'; save(); renderSets(); renderPanel(); },
    }, el('div', { class: 'pips' }), el('div', { class: 'n' }, 'TẤT CẢ'), el('div', { class: 'l' }, `${getSet(c.id, 'all').questions.length} câu`)));
    left.replaceChildren(
      el('h2', null, `Bộ đề · ${TRACK_META[c.id]?.name || c.title}`),
      el('p', { class: 'muted small sets-note' }, 'Vạch vàng là điểm thi thử cao nhất của bạn (50%, 70%, 90%).'),
      el('div', { class: 'sets-grid' }, tiles));
  }

  function renderPanel() {
    const c = collection(pref.col);
    if (pref.n !== 'all' && !c.sets.find(s => s.n === pref.n)) pref.n = 1;
    if (pref.n === 'all') pref.mode = 'review';
    const set = getSet(c.id, pref.n);
    const qs = set.questions;
    const byType = {};
    qs.forEach(q => { byType[q.type] = (byType[q.type] || 0) + 1; });
    const common = qs.filter(q => q.track === 'common').length;
    const rv = LS.get(`rv:${c.id}:${pref.n}`, null);
    const done = rv ? Object.keys(rv.checked || {}).length : 0;
    const best = bestPct(c.id, pref.n);
    const running = LS.get(`ex:${c.id}:${pref.n}`, null);
    const lastExam = LS.get(`res:${c.id}:${pref.n}`, null);

    const modeBtn = (m, t, d) => el('button', {
      class: 'mode', type: 'button', 'aria-pressed': pref.mode === m ? 'true' : 'false', disabled: m === 'exam' && pref.n === 'all',
      onclick: () => { pref.mode = m; save(); renderPanel(); },
    }, el('div', { class: 't' }, t), el('div', { class: 'd' }, d));

    let startLabel = pref.mode === 'review' ? 'Luyện ngay' : 'Vào trận';
    if (pref.mode === 'review' && done) startLabel = `Luyện tiếp ${done}/${qs.length}`;
    if (pref.mode === 'exam' && running) startLabel = 'Quay lại trận';

    right.replaceChildren(...[
      el('h2', null, setTitle(set)),
      el('div', { class: 'modes' },
        modeBtn('review', 'Luyện công', 'Chọn xong biết ngay đúng sai, có giải thích và combo.'),
        modeBtn('exam', 'Thi thử', pref.n === 'all' ? 'Chọn một bộ cụ thể để thi thử.' : 'Làm hết rồi mới chấm, có đồng hồ đếm ngược.')),
      pref.mode === 'exam' ? el('div', { class: 'opt-row' }, el('label', { for: 'dur' }, 'Thời gian'),
        el('select', { class: 'select sm', id: 'dur', onchange: (e) => { pref.mins = Number(e.target.value); save(); } },
          [30, 45, 60, 75, 90, 120].map(m => el('option', { value: m, selected: m === pref.mins }, `${m} phút`)))) : null,
      el('div', { class: 'info-box' },
        el('div', null, c.id === 'common' ? `${qs.length} câu phủ Day 1–15.` : `${qs.length} câu: ${common} phần chung, ${qs.length - common} ${c.title}.`),
        el('div', { class: 'type-pills' }, TYPES_ORDER.filter(t => byType[t]).map(t => el('span', { class: 'tp' }, el('b', null, byType[t]), ` ${TYPE_LABEL[t].toLowerCase()}`))),
        (done || best != null || running) ? el('div', null,
          done ? el('span', { class: 'pill' }, `Đã luyện ${done}/${qs.length}`) : null,
          best != null ? el('span', { class: 'pill ok' }, `Cao nhất ${Math.round(best)}%`) : null,
          running ? el('span', { class: 'pill warn' }, 'Đang thi dở') : null) : null),
      el('button', {
        class: 'btn primary big block', type: 'button',
        onclick: () => {
          if (pref.mode === 'review') { location.hash = `#/review/${c.id}/${pref.n}`; return; }
          if (!LS.get(`ex:${c.id}:${pref.n}`, null)) LS.set(`ex:${c.id}:${pref.n}`, { startedAt: Date.now(), endAt: Date.now() + pref.mins * 60000, mins: pref.mins, idx: 0, resp: {}, flags: {}, fresh: true });
          location.hash = `#/exam/${c.id}/${pref.n}`;
        },
      }, startLabel),
      el('div', { class: 'row-between' },
        el('button', {
          class: 'btn ghost sm', type: 'button',
          onclick: () => download(`AI20K_${c.id}_${pref.n === 'all' ? 'ToanBo' : 'Bo-' + pad2(pref.n)}.txt`, toText(qs)),
        }, 'Tải bộ đề .txt'),
        lastExam ? el('a', { class: 'btn ghost sm', href: `#/result/${c.id}/${pref.n}/exam` }, `Lần thi gần nhất ${lastExam.score}/${lastExam.total}`) : null),
    ].filter(Boolean));
  }
  renderRoster(); renderSets(); renderPanel();
}

/* =========================================================
   Luyện công (ôn tập)
   ========================================================= */
const HIT_WORDS = [['HIT!', 'Chính xác'], ['CRITICAL!', 'Đòn chí mạng'], ['NICE!', 'Đúng rồi'], ['CLEAN HIT!', 'Không trượt phát nào']];
const MISS_WORDS = [['MISS!', 'Chưa đúng'], ['GUARD BREAK!', 'Đọc kỹ giải thích nhé'], ['OUCH!', 'Trượt mất rồi']];
const LIFE_PER_MISS = 5; // mỗi câu sai mất 5% máu

function celebrate(status, combo) {
  if (!window.FX) return;
  requestAnimationFrame(() => {
    const card = document.querySelector('.question');
    if (card && card.scrollHeight > card.clientHeight) card.scrollTo({ top: card.scrollHeight, behavior: 'smooth' });
    const target = document.querySelector('.option.is-correct, .feedback') || card;
    if (status === 'correct') {
      FX.hit(target, combo > 1 ? `${combo} HIT` : '-1 HP');
      if (combo && combo % 5 === 0) FX.sfx(`COMBO ×${combo}`, 'gold', 'Chuỗi đúng liên tiếp');
      else { const [t, s] = pick(HIT_WORDS); FX.sfx(t, 'good', s); }
    } else if (status === 'wrong' || status === 'unanswered') {
      FX.miss(document.querySelector('.option.is-wrong') || target);
      const [t, s] = pick(MISS_WORDS); FX.sfx(t, 'bad', s);
      document.querySelector('.question')?.classList.add('hit');
    }
  });
}

function viewReview(app, colId, n) {
  const set = getSet(colId, n);
  if (!set) return notFound(app);
  const key = `rv:${colId}:${n}`;
  const st = LS.get(key, null) || { idx: 0, resp: {}, checked: {} };
  st.view ||= { lesson: '', status: 'all', shuffle: false, seed: 1 };
  st.combo ||= 0; st.bestCombo ||= 0;
  const all = set.questions;
  const byId = Object.fromEntries(all.map(q => [q.id, q]));
  const respOf = (q) => (st.resp[q.id] ||= emptyResp(q));
  const save = () => LS.set(key, st);
  lastHp = {};
  const statusOf = (q) => {
    if (!st.checked[q.id]) return { cls: isAnswered(q, st.resp[q.id]) ? 'answered' : '' };
    const s = grade(q, st.resp[q.id]).status;
    return { cls: s === 'correct' ? 'correct' : s === 'ungraded' ? 'ungraded' : 'wrong' };
  };
  function rebuildView() {
    const v = st.view;
    let list = all.filter(q => !v.lesson || lessonKey(q) === v.lesson);
    if (v.status === 'todo') list = list.filter(q => !st.checked[q.id]);
    if (v.status === 'wrong') list = list.filter(q => st.checked[q.id] && ['wrong', 'unanswered'].includes(grade(q, st.resp[q.id]).status));
    if (v.shuffle) list = shuffled(list, `${key}:${v.seed}`);
    v.ids = list.map(q => q.id);
    st.idx = 0;
  }
  if (!Array.isArray(st.view.ids)) rebuildView();
  const lessons = [];
  all.forEach(q => { const k = lessonKey(q); let l = lessons.find(x => x.k === k); if (!l) lessons.push(l = { k, label: q.label || q.topic, n: 0 }); l.n++; });

  async function finish() {
    const checkedN = Object.keys(st.checked).filter(id => byId[id]).length;
    if (!await ask({ title: 'Kết thúc buổi luyện?', text: `Bạn đã làm ${checkedN}/${all.length} câu. Câu chưa làm sẽ tính là bỏ trống trong thống kê.`, ok: 'Xem thống kê', cancel: 'Luyện tiếp' })) return;
    const sum = summarize(all, st.resp);
    LS.set(`res:${colId}:${n}:review`, { at: Date.now(), resp: st.resp, score: sum.score, total: sum.total, bestCombo: st.bestCombo });
    location.hash = `#/result/${colId}/${n}/review`;
  }
  async function resetAll() {
    if (await ask({ title: 'Xoá tiến độ luyện?', text: 'Mọi câu đã làm trong bộ này sẽ trở về chưa làm. Không hoàn tác được.', ok: 'Xoá tiến độ', danger: true })) { LS.del(key); route(); }
  }

  let anim = true;
  function render() {
    app.replaceChildren();
    const qs = st.view.ids.map(id => byId[id]).filter(Boolean);
    const graded = all.filter(x => st.checked[x.id]).map(x => grade(x, st.resp[x.id]).status);
    const nOk = graded.filter(s => s === 'correct').length;
    const nBad = graded.filter(s => s === 'wrong' || s === 'unanswered').length;
    const life = Math.max(0, 100 - nBad * LIFE_PER_MISS);
    const bossLeft = all.length - nOk;

    const hud = el('div', { class: 'hud' },
      hpBar('me', 'me', 'Bạn', life ? `${life}%` : 'Hết máu, cứ luyện tiếp', life),
      el('div', { class: 'vs' }, 'VS'),
      hpBar('boss', 'boss', 'Bộ đề', `còn ${bossLeft} câu`, (bossLeft / all.length) * 100));

    const side = [
      el('a', { class: 'back', href: '#/' }, '← Đổi bộ đề'),
      el('h1', null, setTitle(set)),
      el('div', { class: 'side-meta' }, `Luyện công · đã làm ${graded.length}/${all.length} · đúng ${nOk} · sai ${nBad}`),
      el('div', { class: `combo ${st.combo >= 3 ? 'hot' : ''}` }, el('span', { class: 'x' }, `${st.combo}`), 'combo', el('span', null, ` · kỷ lục ${st.bestCombo}`)),
      el('div', { class: 'filters-box' },
        el('select', {
          class: 'select sm', 'aria-label': 'Lọc theo bài',
          onchange: (e) => { st.view.lesson = e.target.value; rebuildView(); save(); render(); },
        }, el('option', { value: '' }, `Tất cả bài (${all.length} câu)`), lessons.map(l => el('option', { value: l.k, selected: l.k === st.view.lesson }, `${l.label} (${l.n})`))),
        el('select', {
          class: 'select sm', 'aria-label': 'Lọc theo trạng thái',
          onchange: (e) => { st.view.status = e.target.value; rebuildView(); save(); render(); },
        }, [['all', 'Mọi câu'], ['todo', 'Chỉ câu chưa làm'], ['wrong', 'Chỉ câu làm sai']].map(([v, t]) => el('option', { value: v, selected: v === st.view.status }, t))),
        el('label', { class: 'check' },
          el('input', { type: 'checkbox', checked: st.view.shuffle, onchange: (e) => { st.view.shuffle = e.target.checked; st.view.seed = Date.now() % 100000; rebuildView(); save(); render(); } }),
          'Xáo trộn thứ tự')),
    ];

    if (!qs.length) {
      app.append(quizLayout(side.concat(el('button', { class: 'btn ghost sm danger', type: 'button', onclick: resetAll }, 'Làm lại từ đầu')),
        [hud, el('section', { class: 'card' },
          el('h2', null, 'Không còn câu nào trong bộ lọc này'),
          el('p', { class: 'muted' }, 'Đổi bộ lọc ở cột bên trái để luyện tiếp, hoặc xem thống kê buổi luyện.'),
          el('button', { class: 'btn primary', type: 'button', onclick: finish }, 'Xem thống kê'))], setTitle(set)));
      return;
    }
    const idx = Math.min(st.idx, qs.length - 1);
    const q = qs[idx];
    const r = respOf(q);
    const checked = !!st.checked[q.id];
    const instant = q.type === 'single' || q.type === 'tf';
    const go = (i) => {
      const j = Math.max(0, Math.min(qs.length - 1, i));
      if (j === idx) return;
      slideDir = j > idx ? 'next' : 'prev'; anim = true;
      st.idx = j; save(); render(); scrollToQuestion();
    };
    const score = (s) => {
      if (s === 'correct') { st.combo++; st.bestCombo = Math.max(st.bestCombo, st.combo); }
      else if (s !== 'ungraded') st.combo = 0;
    };
    const reveal = () => {
      st.checked[q.id] = true;
      const s = grade(q, r).status;
      score(s); save(); anim = false; render();
      celebrate(s, st.combo);
    };
    const retry = () => { delete st.checked[q.id]; st.resp[q.id] = emptyResp(q); save(); anim = false; render(); };
    const onChange = (soft, why) => {
      if (why === 'self') { const s = grade(q, r).status; score(s); save(); anim = false; render(); celebrate(s, st.combo); return; }
      if (!soft && instant && !checked) { reveal(); return; }
      save();
      if (!soft) { anim = false; render(); }
    };

    side.push(
      navBlock(qs, numberGrid(qs, idx, statusOf, go),
        legend([['var(--ok)', 'Đúng'], ['var(--bad)', 'Sai'], ['var(--orange)', 'Tự luận'], ['var(--sel)', 'Đang làm']])),
      el('div', { class: 'side-actions' },
        el('button', { class: 'btn volt', type: 'button', onclick: finish }, 'Xem thống kê'),
        el('button', { class: 'btn ghost sm danger', type: 'button', onclick: resetAll }, 'Làm lại')));

    const qEl = renderQuestion(q, r, idx + 1, qs.length, { locked: checked, reveal: checked, onChange, selfGrade: true, anim });
    // hàng cuối trong card: điều hướng bên trái, kiểm tra / câu tiếp bên phải
    qEl.append(el('div', { class: 'q-foot' },
      el('button', { class: 'btn sm', type: 'button', disabled: idx === 0, onclick: () => go(idx - 1) }, 'Câu trước'),
      el('button', { class: 'btn sm', type: 'button', disabled: idx === qs.length - 1, onclick: () => go(idx + 1) }, 'Câu sau'),
      el('p', { class: 'kbd-hint' }, el('kbd', null, '←'), el('kbd', null, '→'), ' chuyển câu · ', el('kbd', null, 'A'), '–', el('kbd', null, 'D'), ' chọn · ', el('kbd', null, 'Enter'), ' kiểm tra'),
      el('span', { class: 'spacer' }),
      !checked && !instant ? el('button', { class: 'btn primary', type: 'button', onclick: reveal }, q.type === 'essay' ? 'Xem đáp án mẫu' : 'Kiểm tra') : null,
      checked ? el('button', { class: 'btn ghost sm', type: 'button', onclick: retry }, 'Làm lại câu này') : null,
      checked && idx < qs.length - 1 ? el('button', { class: 'btn volt sm', type: 'button', onclick: () => go(idx + 1) }, 'Câu tiếp') : null));

    app.append(quizLayout(side, [hud, qEl], setTitle(set)));

    keyHandler = (e) => {
      if (e.target.closest('input, textarea, select') || document.querySelector('.modal-back')) return;
      if (e.key === 'ArrowRight') go(idx + 1);
      else if (e.key === 'ArrowLeft') go(idx - 1);
      else if (e.key === 'Enter' && !checked && !instant) { e.preventDefault(); reveal(); }
      else if (!checked && q.type === 'single' && /^[a-dA-D]$/.test(e.key) && q.options[e.key.toUpperCase()]) { r.value = e.key.toUpperCase(); reveal(); }
      else if (!checked && q.type === 'multi' && /^[a-dA-D]$/.test(e.key) && q.options[e.key.toUpperCase()]) {
        const k = e.key.toUpperCase();
        r.choices = r.choices.includes(k) ? r.choices.filter(x => x !== k) : r.choices.concat(k);
        save(); anim = false; render();
      }
    };
  }
  render();
}

/* =========================================================
   Thi thử
   ========================================================= */
function viewExam(app, colId, n) {
  const set = getSet(colId, n);
  if (!set || n === 'all') return notFound(app);
  const key = `ex:${colId}:${n}`;
  const qs = set.questions;
  const st = LS.get(key, null);
  if (!st) return examSetup(app, set, key);
  if (st.fresh) { // vừa bấm "Vào trận": hô FIGHT một lần
    delete st.fresh; LS.set(key, st);
    setTimeout(() => window.FX && (FX.sfx('FIGHT!', '', `${qs.length} câu · ${Math.round((st.endAt - st.startedAt) / 60000)} phút`), FX.slash(true, -8)), 200);
  }
  const respOf = (q) => (st.resp[q.id] ||= emptyResp(q));
  const save = () => LS.set(key, st);
  const statusOf = (q) => ({ cls: isAnswered(q, st.resp[q.id]) ? 'answered' : '', flag: !!st.flags[q.id] });
  const totalMs = st.endAt - st.startedAt;
  let submitted = false;
  let timerEl = null, timeHp = null;

  async function submit(auto) {
    if (submitted) return;
    submitted = true;
    clearInterval(timerHandle); timerHandle = null;
    const sum = summarize(qs, st.resp);
    const res = { at: Date.now(), started: st.startedAt, duration: Math.min(Date.now(), st.endAt) - st.startedAt, auto: !!auto, resp: st.resp, score: sum.score, total: sum.total };
    LS.set(`res:${colId}:${n}`, res);
    const hist = LS.get(`hist:${colId}:${n}`, []);
    hist.push({ score: sum.score, total: sum.total, at: res.at });
    LS.set(`hist:${colId}:${n}`, hist.slice(-20));
    LS.del(key);
    if (auto) await ask({ title: 'Hết giờ', text: 'Bài thi đã được nộp tự động.', ok: 'Xem kết quả', cancel: null });
    location.hash = `#/result/${colId}/${n}/exam`;
  }
  const tick = () => {
    const leftMs = st.endAt - Date.now();
    const pct = Math.max(0, (leftMs / totalMs) * 100);
    if (timerEl) { timerEl.textContent = fmtTime(leftMs / 1000); timerEl.classList.toggle('low', leftMs < 300000); }
    if (timeHp) {
      timeHp.querySelector('.fill').style.width = pct + '%';
      timeHp.querySelector('.who span:last-child').textContent = `còn ${fmtTime(leftMs / 1000)}`;
      timeHp.classList.toggle('low', leftMs < 300000);
    }
    if (leftMs <= 0) submit(true);
  };

  let anim = true;
  function render() {
    app.replaceChildren();
    const idx = Math.min(st.idx, qs.length - 1);
    const q = qs[idx];
    const answeredN = () => qs.filter(x => isAnswered(x, st.resp[x.id])).length;
    const go = (i) => {
      const j = Math.max(0, Math.min(qs.length - 1, i));
      if (j === idx) return;
      slideDir = j > idx ? 'next' : 'prev'; anim = true;
      st.idx = j; save(); render(); scrollToQuestion();
    };
    const askSubmit = async () => {
      const left = qs.length - answeredN();
      const ok = await ask({
        title: 'Nộp bài?',
        text: left ? `Còn ${left} câu chưa làm. Nộp luôn chứ?` : 'Bạn đã làm hết các câu. Nộp để xem điểm.',
        ok: 'Nộp bài', cancel: 'Làm tiếp',
      });
      if (ok) submit(false);
    };
    timerEl = el('div', { class: 'timer', role: 'timer', 'aria-live': 'off' });
    timeHp = hpBar('time', 'time', 'Thời gian', '', 100);
    const progressHp = () => hpBar('done', 'me', 'Đã làm', `${answeredN()}/${qs.length}`, (answeredN() / qs.length) * 100);
    let doneHp = progressHp();
    const sub = el('div', { class: 'side-meta' }, `Thi thử · đã làm ${answeredN()}/${qs.length}`);
    let grid = numberGrid(qs, idx, statusOf, go);
    const refresh = () => {
      sub.textContent = `Thi thử · đã làm ${answeredN()}/${qs.length}`;
      const d2 = progressHp(); doneHp.replaceWith(d2); doneHp = d2;
      const g2 = numberGrid(qs, idx, statusOf, go); grid.replaceWith(g2); grid = g2;
    };
    const onChange = (soft) => { save(); if (!soft) { anim = false; render(); } else refresh(); };

    app.append(quizLayout([
      el('a', { class: 'back', href: '#/' }, '← Rời trận (bài vẫn được giữ)'),
      el('h1', null, setTitle(set)),
      sub,
      navBlock(qs, grid, legend([['var(--sel)', 'Đã làm'], ['var(--yellow)', 'Đánh dấu']])),
      el('button', { class: 'btn primary block', type: 'button', onclick: askSubmit }, 'Nộp bài'),
    ], [
      el('div', { class: 'hud' }, doneHp, timerEl, timeHp),
      (() => {
        const qEl = renderQuestion(q, respOf(q), idx + 1, qs.length, { locked: false, reveal: false, onChange, anim });
        qEl.append(el('div', { class: 'q-foot' },
          el('button', { class: 'btn sm', type: 'button', disabled: idx === 0, onclick: () => go(idx - 1) }, 'Câu trước'),
          el('button', { class: 'btn sm', type: 'button', disabled: idx === qs.length - 1, onclick: () => go(idx + 1) }, 'Câu sau'),
          el('span', { class: 'spacer' }),
          el('button', {
            class: 'btn sm', type: 'button', 'aria-pressed': st.flags[q.id] ? 'true' : 'false',
            onclick: () => { st.flags[q.id] = !st.flags[q.id]; save(); anim = false; render(); },
          }, st.flags[q.id] ? 'Bỏ đánh dấu' : 'Đánh dấu xem lại')));
        return qEl;
      })(),
    ], setTitle(set)));
    tick();
    keyHandler = (e) => {
      if (e.target.closest('input, textarea, select') || document.querySelector('.modal-back')) return;
      if (e.key === 'ArrowRight') go(idx + 1);
      else if (e.key === 'ArrowLeft') go(idx - 1);
    };
  }
  timerHandle = setInterval(tick, 1000);
  render();
}

function examSetup(app, set, key) {
  const qs = set.questions;
  const essays = qs.filter(q => q.type === 'essay').length;
  const pref = LS.get('home', {});
  const sel = el('select', { class: 'select', id: 'dur' }, [30, 45, 60, 75, 90, 120].map(m => el('option', { value: m, selected: m === (pref.mins || 60) }, `${m} phút`)));
  app.append(el('section', { class: 'card', style: 'max-width:660px;margin:20px auto' },
    el('a', { class: 'back', href: '#/' }, '← Đổi bộ đề'),
    el('h1', null, `Thi thử · ${setTitle(set)}`),
    el('div', { class: 'info-box' },
      el('div', null, `${qs.length} câu: ${qs.length - essays} câu chấm tự động, ${essays} câu tự luận tự đối chiếu.`),
      el('ul', null,
        el('li', null, 'Không hiện đáp án khi đang làm. Có thể đánh dấu câu để xem lại.'),
        el('li', null, 'Mỗi câu 1 điểm. Câu nhiều đáp án, điền, ghép, sắp xếp phải đúng hoàn toàn.'),
        el('li', null, 'Hết giờ bài tự nộp. Tải lại trang vẫn giữ bài đang làm.'))),
    el('label', { class: 'field-label', for: 'dur' }, 'Thời gian làm bài'), sel,
    el('div', { style: 'margin-top:18px' }, el('button', {
      class: 'btn primary big block', type: 'button',
      onclick: () => { LS.set(key, { startedAt: Date.now(), endAt: Date.now() + Number(sel.value) * 60000, idx: 0, resp: {}, flags: {}, fresh: true }); route(); },
    }, 'Vào trận'))));
}

/* =========================================================
   Kết quả
   ========================================================= */
function viewResult(app, colId, n, kind) {
  kind = kind === 'review' ? 'review' : 'exam';
  const set = getSet(colId, n);
  if (!set) return notFound(app);
  const res = LS.get(kind === 'review' ? `res:${colId}:${n}:review` : `res:${colId}:${n}`, null);
  if (!res) { location.hash = '#/'; return; }
  const qs = set.questions;
  const sum = summarize(qs, res.resp);
  const pct = sum.total ? Math.round((sum.score / sum.total) * 100) : 0;
  const rank = rankOf(pct);
  let filter = 'all';

  const breakdown = (rows) => el('table', { class: 'breakdown' },
    el('tbody', null, rows.map(([label, v]) => el('tr', null,
      el('td', null, label),
      el('td', { class: 'num' }, `${v.ok}/${v.n}`),
      el('td', { style: 'width:32%' }, el('div', { class: 'mini' }, el('div', { style: `width:${v.n ? (v.ok / v.n) * 100 : 0}%` })))))));

  const list = el('div', { class: 'review-list' });
  const filters = el('div', { class: 'filters' });
  function renderList() {
    list.replaceChildren();
    filters.replaceChildren(...[['all', 'Tất cả'], ['wrong', 'Câu sai'], ['unanswered', 'Bỏ trống'], ['ungraded', 'Tự luận']].map(([k, label]) =>
      el('button', { class: `btn sm ${filter === k ? 'active' : ''}`, type: 'button', onclick: () => { filter = k; renderList(); } }, label)));
    qs.forEach((q, i) => {
      const r = res.resp[q.id] || emptyResp(q);
      if (filter !== 'all' && grade(q, r).status !== filter) return;
      list.append(renderQuestion(q, r, i + 1, qs.length, { locked: true, reveal: true }));
    });
    if (!list.children.length) list.append(el('p', { class: 'card muted' }, 'Không có câu nào trong mục này.'));
  }

  let tab = 'list';
  const tabBody = el('div', { class: 'tab-body' });
  const tabBar = el('div', { class: 'tabs', role: 'tablist' });
  const byLesson = Object.entries(sum.byLesson).filter(([, v]) => v.n).sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => [v.label, v]);
  const byTypeRows = TYPES_ORDER.filter(t => t !== 'essay' && sum.byType[t]).map(t => [TYPE_LABEL[t], sum.byType[t]]);
  function renderTab() {
    tabBar.replaceChildren(...[['list', 'Xem lại bài làm'], ['lesson', 'Theo bài'], ['type', 'Theo dạng câu']].map(([k, label]) =>
      el('button', { class: `tab ${tab === k ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': tab === k ? 'true' : 'false', onclick: () => { tab = k; renderTab(); } }, label)));
    tabBody.replaceChildren(...(tab === 'list' ? [filters, list] : [breakdown(tab === 'lesson' ? byLesson : byTypeRows)]));
    tabBody.scrollTop = 0;
  }

  app.append(el('div', { class: 'result' },
    el('section', { class: 'card result-sum' },
      el('a', { class: 'back', href: '#/' }, '← Về trang chọn đề'),
      el('h1', null, `${kind === 'exam' ? 'Kết quả thi thử' : 'Thống kê luyện công'} · ${setTitle(set)}`),
      el('p', { class: 'muted small', style: 'margin-top:0' }, kind === 'exam'
        ? `Nộp lúc ${fmtDate(res.at)} · làm trong ${fmtTime(res.duration / 1000)}${res.auto ? ' · tự nộp khi hết giờ' : ''}`
        : `Cập nhật ${fmtDate(res.at)} · câu chưa làm tính là bỏ trống${res.bestCombo ? ` · combo cao nhất ${res.bestCombo}` : ''}`),
      el('div', { class: 'result-hero' },
        el('div', { class: 'rank', style: `--rc:${rank.c}`, role: 'img', 'aria-label': `Hạng ${rank.L}, đạt ${pct}%` },
          el('span', { class: 'label' }, 'Hạng'), el('span', { class: 'letter' }, rank.L), el('span', { class: 'pct' }, `${pct}%`)),
        el('div', null,
          el('p', { class: 'rank-line' }, rank.line),
          el('div', { class: 'stats' },
            el('div', { class: 'stat ok' }, el('div', { class: 'v' }, `${sum.score}/${sum.total}`), el('div', { class: 'l' }, 'Câu đúng')),
            el('div', { class: 'stat bad' }, el('div', { class: 'v' }, sum.wrong), el('div', { class: 'l' }, 'Câu sai')),
            el('div', { class: 'stat' }, el('div', { class: 'v' }, sum.blank), el('div', { class: 'l' }, 'Bỏ trống')),
            el('div', { class: 'stat' }, el('div', { class: 'v' }, sum.essay), el('div', { class: 'l' }, 'Tự luận'))),
          el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:18px' },
            kind === 'exam'
              ? el('a', { class: 'btn primary', href: `#/exam/${colId}/${n}` }, 'Tái đấu')
              : el('a', { class: 'btn primary', href: `#/review/${colId}/${n}` }, 'Luyện tiếp'),
            n !== 'all' ? el('a', { class: 'btn', href: kind === 'exam' ? `#/review/${colId}/${n}` : `#/exam/${colId}/${n}` }, kind === 'exam' ? 'Luyện công bộ này' : 'Thi thử bộ này') : null)))),
    el('section', { class: 'card result-tabs' }, tabBar, tabBody)));
  renderList(); renderTab();

  if (window.FX) setTimeout(() => {
    if (pct === 100) { FX.finale(6); FX.sfx('PERFECT!', 'gold', 'Không trượt câu nào'); }
    else if (pct >= 65) { FX.finale(4); FX.sfx('K.O.!', 'ko', `Hạng ${rank.L}`); }
    else if (pct >= 50) { FX.finale(2); FX.sfx('WIN', 'good', `Hạng ${rank.L}`); }
    else { FX.slash(true); FX.sfx('DEFEAT', 'bad', 'Luyện thêm rồi tái đấu'); }
  }, 600);
}

function notFound(app) {
  app.append(el('section', { class: 'card' }, el('h1', null, 'Không tìm thấy bộ đề'), el('a', { class: 'back', href: '#/' }, '← Về trang chọn đề')));
}

/* =========================================================
   Điều hướng
   ========================================================= */
document.addEventListener('keydown', (e) => { if (keyHandler) keyHandler(e); });
function route() {
  if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
  keyHandler = null;
  slideDir = 'next';
  const app = document.getElementById('app');
  app.replaceChildren();
  const [, view, colId, nStr, kind] = location.hash.replace(/^#/, '').split('/');
  const n = nStr === 'all' ? 'all' : Number(nStr);
  if (view === 'review') viewReview(app, colId, n);
  else if (view === 'exam') viewExam(app, colId, n);
  else if (view === 'result') viewResult(app, colId, n, kind);
  else viewHome(app);
  window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', route);
// Chốt chặn: khung trang không bao giờ bị cuộn lệch, kể cả trình duyệt cũ chưa hỗ trợ overflow: clip
document.addEventListener('scroll', (e) => {
  const t = e.target === document ? document.scrollingElement : e.target;
  if (t && (t === document.scrollingElement || t === document.body || t.id === 'app' || t.matches?.('.home, .quiz-layout, .main-col, .result')) && t.scrollTop) t.scrollTop = 0;
}, true);

/* Sáng / tối: màu mới lan tròn ra từ nút bấm */
(function themeToggle() {
  const btn = document.getElementById('toggle-theme');
  if (!btn) return;
  const meta = document.querySelector('meta[name="theme-color"]');
  const MOON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a.6.6 0 0 0-.8-.7A9.5 9.5 0 1 0 21.2 15.4a.6.6 0 0 0-.7-.8Z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.6" fill="currentColor"/><g stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6M4.8 4.8l1.8 1.8M17.4 17.4l1.8 1.8M4.8 19.2l1.8-1.8M17.4 6.6l1.8-1.8"/></g></svg>';
  const label = () => {
    const light = document.documentElement.dataset.theme !== 'dark';
    btn.innerHTML = light ? MOON : SUN;
    btn.setAttribute('aria-label', light ? 'Chuyển sang nền tối' : 'Chuyển sang nền sáng');
    btn.title = light ? 'Nền tối' : 'Nền sáng';
    if (meta) meta.content = light ? '#ebe5f2' : '#0d0a14';
  };
  /* Lan như vi rút: khối chính mép lởm chởm, phía trước lấm tấm những chấm và mảng nhỏ
     mọc ra trước rồi bị khối chính nuốt dần. Vẽ bằng một path nhiều mảnh rời. */
  const chaosFrames = (x, y, R) => {
    const N = 90, STEPS = 26, M = 7;
    const waves = [3, 5, 7, 11].map((k, i) => ({
      k, amp: [0.2, 0.13, 0.08, 0.05][i], phase: Math.random() * Math.PI * 2, drift: (Math.random() - 0.5) * 3,
    }));
    const lobes = Array.from({ length: 6 }, () => ({ a: Math.random() * Math.PI * 2, w: 0.15 + Math.random() * 0.3, lead: 0.12 + Math.random() * 0.4 }));
    // nhiễu riêng cho từng điểm mép, làm mịn với hai điểm kề để ra mép sần chứ không nhọn
    const raw = Array.from({ length: N }, () => Math.random());
    const rough = raw.map((v, i) => (raw[(i + N - 1) % N] + v * 2 + raw[(i + 1) % N]) / 4 - 0.5);
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const front = (a, t) => {
      let f = 1;
      for (const w of waves) f += w.amp * (1 - t * 0.5) * Math.sin(w.k * a + w.phase + w.drift * t);
      for (const l of lobes) {
        const d = Math.atan2(Math.sin(a - l.a), Math.cos(a - l.a));
        f += l.lead * Math.exp(-(d * d) / (2 * l.w * l.w)) * Math.sin(Math.PI * Math.min(1, t * 1.3));
      }
      return R * 1.45 * ease(t) * f;
    };
    // chấm và mảng đi trước khối chính
    const spots = Array.from({ length: 64 }, () => {
      const a = Math.random() * Math.PI * 2;
      const born = 0.02 + Math.random() * 0.72;
      const ahead = 50 + Math.pow(Math.random(), 0.7) * 320;
      const big = Math.random() < 0.3;
      return {
        a, born,
        dist: front(a, born) + ahead,
        size: big ? 30 + Math.random() * 46 : 8 + Math.random() * 18,
        jag: Array.from({ length: M }, () => 0.55 + Math.random() * 0.7),
        spin: Math.random() * Math.PI,
      };
    });
    const ring = (cx, cy, rs) => 'M' + rs.map(([ang, r]) => `${(cx + Math.cos(ang) * r).toFixed(1)} ${(cy + Math.sin(ang) * r).toFixed(1)}`).join('L') + 'Z';
    const frames = [];
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS;
      const last = k === STEPS;
      const main = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const base = last ? R * 2.2 : front(a, t);
        main.push([a, last ? base : Math.max(0, base * (1 + rough[i] * 0.22 * (1 - t * 0.4)))]);
      }
      let d = ring(x, y, main);
      for (const sp of spots) {
        const life = (t - sp.born) / 0.18;
        const g = last ? 1 : Math.max(0, Math.min(1, life));
        const cx = x + Math.cos(sp.a) * sp.dist, cy = y + Math.sin(sp.a) * sp.dist;
        const rs = sp.jag.map((j, m) => [sp.spin + (m / M) * Math.PI * 2, sp.size * g * j * (0.9 + 0.2 * Math.sin(t * 9 + m))]);
        d += ring(cx, cy, rs);
      }
      frames.push(`path('${d}')`);
    }
    return frames;
  };
  const apply = (t) => { document.documentElement.dataset.theme = t; localStorage.setItem('ai20k-arena:theme', t); label(); };
  label();
  // Trong lúc chuyển cảnh, lớp ảnh chụp phủ lên trang nuốt cú bấm vào nút;
  // nghe ở cấp document và so toạ độ với nút để bấm liên tục vẫn ăn.
  const onBtn = (e) => {
    if (e.target.closest && e.target.closest('#toggle-theme')) return true;
    const r = btn.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };
  document.addEventListener('click', (e) => { if (onBtn(e)) toggle(); });
  function toggle() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduced) { apply(next); return; }
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const frames = chaosFrames(x, y, R);
    const vt = document.startViewTransition(() => apply(next));
    vt.ready.then(() => document.documentElement.animate(
      { clipPath: frames },
      { duration: 1500, easing: 'linear', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
    vt.finished.catch(() => {});
  }
})();
fetch('data/questions.json?v=18')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => { DATA = d; route(); })
  .catch(err => {
    document.getElementById('app').replaceChildren(el('section', { class: 'card' },
      el('h2', null, 'Không tải được ngân hàng câu hỏi'),
      el('p', null, `Lỗi: ${err.message}. Nếu bạn mở file trực tiếp, hãy chạy qua một web server (ví dụ: npx serve).`)));
  });
