'use strict';
/* Hiệu ứng đấu trường: tàn lửa bốc lên, vệt năng lượng chéo, chớp sét,
   tia lửa theo chuột, vết chém, chữ đánh trúng, số sát thương. */
(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FX_KEY = 'ai20k-arena:fx';
  let enabled = !reduced && localStorage.getItem(FX_KEY) !== 'off';
  const layer = () => document.getElementById('fx-layer');

  /* ---------- Nền ---------- */
  const canvas = document.getElementById('sky');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, embers = [], streaks = [], bolt = null, raf = 0, mouseX = 0.5, surge = 0;
  const COLORS = ['255,46,59', '255,138,31', '255,225,77'];

  function resize() {
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    embers = Array.from({ length: Math.min(110, Math.round(W / 12)) }, () => newEmber(true));
    streaks = Array.from({ length: 7 }, () => newStreak(true));
  }
  function newEmber(anywhere) {
    return {
      x: Math.random() * W, y: anywhere ? Math.random() * H : H + 10,
      vy: 0.4 + Math.random() * 1.4, vx: (Math.random() - 0.5) * 0.4,
      s: 1 + Math.random() * 2.6, life: Math.random() * Math.PI * 2, c: COLORS[Math.floor(Math.random() * 3)],
    };
  }
  function newStreak(anywhere) {
    return { x: anywhere ? Math.random() * W * 1.4 - W * 0.2 : W + 200, y: Math.random() * H, len: 120 + Math.random() * 380, v: 3 + Math.random() * 6, a: 0.03 + Math.random() * 0.06 };
  }
  function makeBolt() {
    const pts = [];
    let x = Math.random() * W, y = 0;
    while (y < H * (0.4 + Math.random() * 0.4)) { pts.push([x, y]); x += (Math.random() - 0.5) * 90; y += 20 + Math.random() * 40; }
    return { pts, life: 1 };
  }
  function frame() {
    ctx.clearRect(0, 0, W, H);
    // Vệt năng lượng chéo
    const ink = document.documentElement.dataset.theme === 'dark' ? '255,255,255' : '70,40,110';
    ctx.lineWidth = 2;
    for (const s of streaks) {
      s.x -= s.v * (1 + surge * 4);
      if (s.x + s.len < -200) Object.assign(s, newStreak(false));
      ctx.strokeStyle = `rgba(${ink},${(s.a + surge * 0.1) * (ink === '255,255,255' ? 1 : 1.6)})`;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + s.len, s.y - s.len * 0.21); ctx.stroke();
    }
    // Tàn lửa
    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];
      e.life += 0.05;
      e.y -= e.vy * (1 + surge * 3);
      e.x += e.vx + Math.sin(e.life) * 0.4 + (mouseX - 0.5) * 0.6;
      if (e.y < -10) embers[i] = newEmber(false);
      const a = (0.35 + Math.sin(e.life * 1.7) * 0.25) * Math.min(1, e.y / (H * 0.25));
      ctx.fillStyle = `rgba(${e.c},${Math.max(0, a)})`;
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(Math.PI / 4);
      ctx.fillRect(-e.s / 2, -e.s / 2, e.s, e.s); ctx.restore();
    }
    // Chớp sét
    if (!bolt && Math.random() < 0.0016) bolt = makeBolt();
    if (bolt) {
      ctx.strokeStyle = `rgba(160,235,255,${bolt.life})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); bolt.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      if (bolt.life > 0.85) { ctx.fillStyle = `rgba(160,235,255,${(bolt.life - 0.85) * 0.5})`; ctx.fillRect(0, 0, W, H); }
      bolt.life -= 0.06;
      if (bolt.life <= 0) bolt = null;
    }
    surge *= 0.94;
    raf = requestAnimationFrame(frame);
  }
  function startSky() { if (!raf) { resize(); raf = requestAnimationFrame(frame); } }
  function stopSky() { cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, W, H); }
  window.addEventListener('resize', () => { if (raf) resize(); });
  window.addEventListener('pointermove', (e) => { mouseX = e.clientX / (W || 1); });
  document.addEventListener('visibilitychange', () => { if (!enabled) return; if (document.hidden) stopSky(); else startSky(); });

  /* ---------- Tia lửa khi bấm ---------- */
  window.addEventListener('pointerdown', (e) => { if (enabled) sparks(e.clientX, e.clientY, 10, 70); });
  function sparks(x, y, n, dist) {
    const L = layer(); if (!L) return;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      s.className = 'spark';
      const a = Math.random() * Math.PI * 2, d = dist * (0.5 + Math.random() * 0.7);
      s.style.left = x + 'px'; s.style.top = y - 7 + 'px';
      s.style.setProperty('--dx', Math.cos(a) * d + 'px');
      s.style.setProperty('--dy', Math.sin(a) * d + 'px');
      s.style.setProperty('--r', (a * 180 / Math.PI + 90) + 'deg');
      s.style.transform = `rotate(${a * 180 / Math.PI + 90}deg)`;
      if (Math.random() < 0.4) s.style.background = '#ff8a1f';
      L.append(s);
      setTimeout(() => s.remove(), 550);
    }
  }

  /* ---------- Hiệu ứng trận đấu ---------- */
  function add(el, ms) { const L = layer(); if (!L) return; L.append(el); setTimeout(() => el.remove(), ms); }
  function div(cls) { const d = document.createElement('div'); d.className = cls; return d; }
  function sfx(text, tone, sub) {
    if (!enabled) return;
    const el = div(`sfx-pop ${tone || ''}`);
    el.textContent = text;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; el.append(s); }
    add(el, 1050);
  }
  function slash(red, angle) {
    if (!enabled) return;
    const s = div(`slash ${red ? 'red' : ''}`);
    s.style.setProperty('--a', (angle ?? (-8 - Math.random() * 14)) + 'deg');
    s.style.top = 35 + Math.random() * 25 + '%';
    add(s, 500);
  }
  function lines(tone) {
    if (!enabled) return;
    add(div(`speedlines ${tone === 'bad' ? 'bad' : ''}`), 650);
    add(div(`flash ${tone}`), 400);
  }
  function burst(x, y, n = 30, spread = 1) {
    if (!enabled) return;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      p.className = 'ember';
      p.style.left = x + 'px'; p.style.top = y + 'px';
      const c = Math.random(); p.style.background = c < 0.33 ? '#ff2e3b' : c < 0.66 ? '#ff8a1f' : '#ffe14d';
      const a = Math.random() * Math.PI * 2, v = (160 + Math.random() * 300) * spread;
      add(p, 1300);
      p.animate([
        { transform: 'translate(0,0) rotate(45deg) scale(1.4)', opacity: 1 },
        { transform: `translate(${Math.cos(a) * v}px, ${Math.sin(a) * v - 80}px) rotate(405deg) scale(0)`, opacity: 0 },
      ], { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' });
    }
  }
  function dmg(text, x, y, bad) {
    if (!enabled) return;
    const d = div(`dmg ${bad ? 'bad' : ''}`);
    d.textContent = text; d.style.left = x + 'px'; d.style.top = y + 'px';
    add(d, 950);
  }
  function shake() {
    if (!enabled) return;
    document.body.classList.remove('shake-screen');
    void document.body.offsetWidth;
    document.body.classList.add('shake-screen');
    setTimeout(() => document.body.classList.remove('shake-screen'), 400);
  }
  function finale(n = 4) { // chuỗi chém liên hoàn ở màn kết quả
    if (!enabled) return;
    surge = 1;
    for (let i = 0; i < n; i++) setTimeout(() => { slash(i % 2 === 0, i % 2 ? 14 : -14); burst(Math.random() * W, Math.random() * H * 0.7, 26, 1); }, i * 160);
  }

  function setEnabled(on) {
    enabled = on;
    localStorage.setItem(FX_KEY, on ? 'on' : 'off');
    document.body.classList.toggle('no-fx', !on);
    if (on) startSky(); else stopSky();
    const b = document.getElementById('toggle-fx');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  window.FX = {
    get on() { return enabled; },
    sfx, slash, lines, burst, dmg, shake, sparks, finale,
    hit(target, text) {
      const r = target ? target.getBoundingClientRect() : { left: W / 2, top: H / 2, width: 0, height: 0 };
      surge = 1;
      slash(false); lines('good');
      burst(r.left + r.width * 0.8, r.top + r.height / 2, 28, 0.7);
      dmg(text || '-1 HP', r.left + r.width * 0.7, r.top - 10, false);
    },
    miss(target) {
      const r = target ? target.getBoundingClientRect() : { left: W / 2, top: H / 2, width: 0, height: 0 };
      slash(true); lines('bad'); shake();
      dmg('MISS', r.left + r.width * 0.6, r.top - 10, true);
    },
    setEnabled,
  };

  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('toggle-fx');
    if (reduced && b) b.title = 'Máy bạn đang bật giảm chuyển động';
    b && b.addEventListener('click', () => setEnabled(!enabled));
    setEnabled(enabled);
  });
})();
