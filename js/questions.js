// Builds the question queue for lessons, practice and mistakes review.
import { words, shuffle, pick, clean, fold } from './text.js';

export const TYPES = ['mc_lt_en', 'mc_en_lt', 'listen_pick', 'listen_type', 'listen_build', 'build_en_lt', 'build_lt_en', 'fill', 'match', 'speak'];

// ----- proper nouns (keep their capital letter on word tiles)
const proper = new Set();
export function learnProperNouns(texts) {
  for (const t of texts) {
    const re = /(\S+)/g; let m; let prevEnd = '';
    while ((m = re.exec(t))) {
      const w = m[1];
      const sentenceStart = prevEnd === '' || /[.!?…]$/.test(prevEnd);
      const bare = w.replace(/[.,!?;:…"“”„]/g, '');
      if (!sentenceStart && /^\p{Lu}/u.test(bare)) proper.add(bare);
      prevEnd = w;
    }
  }
  proper.add('I'); proper.add("I'm"); proper.add("I'd"); proper.add("I'll");
}
export function tileWords(text) {
  return words(text).map((w, i) => (i === 0 && !proper.has(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w));
}

export function eligible(type, it) {
  const lt = it.lithuanian, n = words(lt).length, ne = words(it.english).length;
  const ell = lt.includes('…');
  switch (type) {
    case 'build_en_lt': return n >= 2 && n <= 7;
    case 'build_lt_en': return ne >= 2 && ne <= 8;
    case 'fill': return n >= 2 && words(lt).some((w) => clean(w).length >= 2);
    case 'listen_type': return !ell && n === 1 && lt.length <= 20;     // single words: type them
    case 'listen_build': return !ell && n >= 2 && n <= 7;             // sentences: rebuild from tiles
    case 'speak': return !ell && n <= 5;
    default: return true;
  }
}

function answersOf(it, field) {
  return field === 'english' ? [it.english, ...(it.alt || [])] : [it.lithuanian];
}

// n wrong options that can't be confused with the answer
function distractors(it, pool, field, n = 3) {
  const bad = new Set(answersOf(it, field).map(fold));
  const meanings = new Set(answersOf(it, 'english').map(fold));
  const want = words(it[field]).length;
  const seen = new Set();
  const cands = shuffle(pool.filter((p) => p.id !== it.id))
    .filter((p) => {
      const k = fold(p[field]);
      if (bad.has(k) || seen.has(k)) return false;
      if (answersOf(p, 'english').some((a) => meanings.has(fold(a)))) return false;   // same meaning = also right
      seen.add(k); return true;
    })
    .sort((a, b) => Math.abs(words(a[field]).length - want) - Math.abs(words(b[field]).length - want));
  // a bit of randomness among the closest ones
  return shuffle(cands.slice(0, n + 3)).slice(0, n).map((p) => p[field]);
}

function extraWords(pool, field, exclude, n) {
  const ex = new Set(exclude.map(fold));
  const out = [];
  for (const p of shuffle(pool)) {
    for (const w of tileWords(p[field])) {
      const k = fold(w);
      if (k.length < 2 || ex.has(k)) continue;
      ex.add(k); out.push(w);
      break;
    }
    if (out.length >= n) break;
  }
  return out;
}

export function makeQuestion(type, it, ctx, extra = {}) {
  const q = { type, item: it, ...extra };
  const pool = ctx.pool;
  switch (type) {
    case 'mc_lt_en':
      q.answer = it.english;
      q.choices = shuffle([it.english, ...distractors(it, pool, 'english')]);
      break;
    case 'mc_en_lt':
    case 'listen_pick':
      q.answer = it.lithuanian;
      q.choices = shuffle([it.lithuanian, ...distractors(it, pool, 'lithuanian')]);
      break;
    case 'listen_type':
      q.answers = [it.lithuanian];
      break;
    case 'listen_build':
    case 'build_en_lt': {
      const ws = tileWords(it.lithuanian);
      q.answers = [it.lithuanian];
      q.tiles = shuffle([...ws, ...extraWords(pool, 'lithuanian', ws, ws.length <= 3 ? 2 : 3)]);
      break;
    }
    case 'build_lt_en': {
      const ws = tileWords(it.english);
      q.answers = [it.english, ...(it.alt || [])];
      q.tiles = shuffle([...ws, ...extraWords(pool, 'english', ws, ws.length <= 3 ? 2 : 3)]);
      break;
    }
    case 'fill': {
      const ws = words(it.lithuanian);
      const idxs = ws.map((w, i) => i).filter((i) => clean(ws[i]).length >= 2);
      // prefer the longer, more meaningful words
      idxs.sort((a, b) => clean(ws[b]).length - clean(ws[a]).length);
      const bi = pick(idxs.slice(0, Math.max(1, Math.ceil(idxs.length / 2))));
      q.blank = bi;
      q.parts = ws;
      const right = clean(ws[bi]);
      q.answer = right;
      q.choices = shuffle([right, ...extraWords(pool, 'lithuanian', [right, ...ws], 3).map(clean)]);
      break;
    }
    case 'speak':
      q.answers = [it.lithuanian];
      break;
  }
  return q;
}

export function makeMatch(items) {
  const seenL = new Set(), seenE = new Set(), chosen = [];
  for (const it of shuffle(items)) {
    const l = fold(it.lithuanian), es = [it.english, ...(it.alt || [])].map(fold);
    if (seenL.has(l) || es.some((e) => seenE.has(e))) continue;   // no two cards that could both match
    seenL.add(l); es.forEach((e) => seenE.add(e)); chosen.push(it);
    if (chosen.length === 5) break;
  }
  if (chosen.length < 4) return null;
  return { type: 'match', items: chosen, left: shuffle(chosen), right: shuffle(chosen) };
}

const SHORT = (it) => words(it.lithuanian).length <= 3;

export function lessonQuestions(items, ctx, { intro = 3, total = 10, speakOn = true } = {}) {
  const used = new Map();
  const use = (it) => used.set(it.id, (used.get(it.id) || 0) + 1);
  const first = [];
  for (const it of shuffle(items).slice(0, intro)) { first.push(makeQuestion('mc_lt_en', it, ctx, { isNew: ctx.isNew })); use(it); }

  const rest = [];
  const matchPool = items.filter(SHORT).length >= 5 ? items.filter(SHORT) : items.concat(shuffle(ctx.levelItems || []).filter((i) => !items.includes(i)));
  const m = makeMatch(matchPool.slice(0, 12));
  if (m) rest.push(m);

  const plan = ['listen_pick', 'build_en_lt', 'listen_build|listen_type', 'fill', 'build_lt_en', speakOn ? 'speak' : 'mc_en_lt', 'mc_en_lt', 'listen_pick', 'mc_lt_en', 'build_en_lt'];
  for (const choice of plan) {
    if (first.length + rest.length >= total) break;
    let t = null, cands = [];
    for (const opt of choice.split('|')) { cands = items.filter((i) => eligible(opt, i)); if (cands.length) { t = opt; break; } }
    if (!t) continue;
    const min = Math.min(...cands.map((c) => used.get(c.id) || 0));
    const it = pick(cands.filter((c) => (used.get(c.id) || 0) === min));
    rest.push(makeQuestion(t, it, ctx)); use(it);
  }
  return first.concat(shuffle(rest));
}

export function reviewQuestions(items, ctx, { speakOn = true, max = 12 } = {}) {
  const chosen = shuffle(items).slice(0, max);
  const types = ['mc_lt_en', 'mc_en_lt', 'listen_pick', 'listen_type', 'listen_build', 'build_en_lt', 'build_lt_en', 'fill'];
  if (speakOn) types.push('speak');
  const qs = chosen.map((it) => makeQuestion(pick(types.filter((t) => eligible(t, it))), it, ctx));
  if (chosen.length >= 5) { const m = makeMatch(chosen); if (m) qs.splice(Math.floor(qs.length / 2), 0, m); }
  return qs;
}
