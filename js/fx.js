// Confetti, shake and other little celebrations.
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = ['#FDB913', '#006A44', '#C1272D', '#FFD95A', '#3BB273', '#FF6B6B', '#ffffff'];

export function confetti({ count = 140, duration = 2600 } = {}) {
  if (reducedMotion()) return;
  const cv = document.createElement('canvas');
  cv.className = 'confetti';
  document.body.appendChild(cv);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = (cv.width = innerWidth * dpr), H = (cv.height = innerHeight * dpr);
  const g = cv.getContext('2d');
  const parts = Array.from({ length: count }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3,
    y: H * 0.35 + (Math.random() - 0.5) * 40 * dpr,
    vx: (Math.random() - 0.5) * 16 * dpr,
    vy: (-Math.random() * 15 - 6) * dpr,
    w: (6 + Math.random() * 7) * dpr,
    h: (8 + Math.random() * 10) * dpr,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.35,
    c: COLORS[(Math.random() * COLORS.length) | 0],
    round: Math.random() < 0.25,
  }));
  const t0 = performance.now();
  (function frame(t) {
    const k = (t - t0) / duration;
    g.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.vy += 0.42 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      g.save();
      g.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.7) / 0.3);
      g.translate(p.x, p.y); g.rotate(p.r);
      g.fillStyle = p.c;
      if (p.round) { g.beginPath(); g.arc(0, 0, p.w / 2, 0, 7); g.fill(); }
      else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 2);
      g.restore();
    }
    if (k < 1) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

export function shake(el) {
  if (!el || reducedMotion()) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 500);
}

export function vibrate(ms = 30) { try { navigator.vibrate && navigator.vibrate(ms); } catch {} }

export function toast(msg, ms = 2600) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}
