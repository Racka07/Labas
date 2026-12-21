// Text helpers: normalising, accent folding and fuzzy matching.

export function clean(s) {
  return String(s)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?;:…"“”„«»()–—¿¡]/g, ' ')
    .replace(/\s+-\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ą č ę ė į š ų ū ž -> a c e e i s u u z (and any other combining marks)
export function fold(s) {
  return clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function lev(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function similarity(a, b) {
  const x = fold(a), y = fold(b);
  const m = Math.max(x.length, y.length) || 1;
  return 1 - lev(x, y) / m;
}

/**
 * Compare a typed answer with the accepted answers.
 * returns { ok, accents: bool (right except Lithuanian letters), typo: bool }
 */
export function checkTyped(input, answers) {
  const ci = clean(input);
  if (!ci) return { ok: false };
  for (const a of answers) if (clean(a) === ci) return { ok: true };
  const fi = fold(input);
  for (const a of answers) if (fold(a) === fi) return { ok: true, accents: true };
  for (const a of answers) {
    const fa = fold(a);
    const allowed = fa.length > 10 ? 2 : fa.length > 4 ? 1 : 0;
    if (allowed && lev(fa, fi) <= allowed) return { ok: true, typo: true, accents: hasLtLetters(a) && clean(a) !== ci };
  }
  return { ok: false };
}

export function hasLtLetters(s) { return /[ąčęėįšųūž]/i.test(s); }

export function words(s) {
  return String(s).replace(/[.,!?;:…"“”„]/g, ' ').split(/\s+/).filter(Boolean);
}

export function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Lithuanian word -> file name of its audio (audio/w/<slug>.mp3). Must match word_slug() in scripts/make_audio.py
const LT_MAP = { 'ą': 'a1', 'č': 'c1', 'ę': 'e1', 'ė': 'e2', 'į': 'i1', 'š': 's1', 'ų': 'u1', 'ū': 'u2', 'ž': 'z1' };
export function wordSlug(word) {
  const w = String(word).toLowerCase().replace(/^[.,!?;:…"“”„«»()–—]+|[.,!?;:…"“”„«»()–—]+$/g, '');
  return [...w].map((c) => LT_MAP[c] || c).join('').replace(/[^\p{L}\p{N}-]/gu, '');
}
