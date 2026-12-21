// Progress storage (localStorage) + game rules: XP, streak, hearts, spaced repetition.
const KEY = 'labas.progress.v1';
export const MAX_HEARTS = 5;
export const HEART_REFILL_MIN = 30;           // one heart back every 30 minutes
export const SRS_DAYS = [1, 3, 7];             // review intervals after correct answers

const DEFAULT = () => ({
  v: 1,
  created: Date.now(),
  xp: 0,
  daily: {},                    // 'YYYY-MM-DD' -> xp earned that day
  goal: 20,
  streak: { count: 0, last: null, best: 0 },
  hearts: { n: MAX_HEARTS, t: Date.now() },
  lessons: {},                  // lessonId -> { times, best }
  levels: [],                   // passed level ids (mission passed)
  items: {},                    // itemId -> { c: correct, w: wrong, learned: bool }
  review: {},                   // itemId -> { box: 0..3, due: timestamp }
  settings: { sound: true, speak: true, stress: true, autoplay: true, speakMode: 'mic' },
});

let S = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT();
    const d = JSON.parse(raw);
    const base = DEFAULT();
    return { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
  } catch (e) {
    console.warn('progress unreadable, starting fresh', e);
    return DEFAULT();
  }
}
export function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
export const state = () => S;

// ---------- dates
export function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}

// ---------- streak & xp
export function currentStreak() {
  const { count, last } = S.streak;
  if (!last) return 0;
  const today = dayKey();
  return (last === today || last === addDays(today, -1)) ? count : 0;
}
export function streakDoneToday() { return S.streak.last === dayKey(); }

export function addXP(amount) {
  const today = dayKey();
  S.xp += amount;
  S.daily[today] = (S.daily[today] || 0) + amount;
  if (S.streak.last !== today) {
    S.streak.count = S.streak.last === addDays(today, -1) ? S.streak.count + 1 : 1;
    S.streak.last = today;
    S.streak.best = Math.max(S.streak.best || 0, S.streak.count);
  }
  save();
}
export const todayXP = () => S.daily[dayKey()] || 0;
export function lastDaysXP(n = 7) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = addDays(dayKey(), -i);
    out.push({ key: k, xp: S.daily[k] || 0 });
  }
  return out;
}

// ---------- hearts
export function hearts() {
  const h = S.hearts;
  if (h.n >= MAX_HEARTS) { h.t = Date.now(); return h.n; }
  const gained = Math.floor((Date.now() - h.t) / (HEART_REFILL_MIN * 60000));
  if (gained > 0) {
    h.n = Math.min(MAX_HEARTS, h.n + gained);
    h.t = h.n >= MAX_HEARTS ? Date.now() : h.t + gained * HEART_REFILL_MIN * 60000;
    save();
  }
  return h.n;
}
export function msToNextHeart() {
  if (hearts() >= MAX_HEARTS) return 0;
  return Math.max(0, S.hearts.t + HEART_REFILL_MIN * 60000 - Date.now());
}
export function loseHeart() {
  hearts();
  if (S.hearts.n >= MAX_HEARTS) S.hearts.t = Date.now();
  S.hearts.n = Math.max(0, S.hearts.n - 1);
  save();
  return S.hearts.n;
}
export function gainHeart(n = 1) {
  hearts();
  S.hearts.n = Math.min(MAX_HEARTS, S.hearts.n + n);
  save();
}

// ---------- items & spaced repetition
export function recordAnswer(itemId, correct, { fromReview = false } = {}) {
  const it = S.items[itemId] || (S.items[itemId] = { c: 0, w: 0 });
  if (correct) it.c++; else it.w++;
  const r = S.review[itemId];
  if (!correct) {
    // new or repeated mistake: due right away, start the ladder again
    S.review[itemId] = { box: 0, due: Date.now() };
  } else if (r && fromReview && r.due <= Date.now()) {
    if (r.box >= SRS_DAYS.length) delete S.review[itemId];       // mastered after 1 → 3 → 7 days
    else S.review[itemId] = { box: r.box + 1, due: startOfDayPlus(SRS_DAYS[r.box]) };
  }
  save();
}
function startOfDayPlus(days) {
  const d = new Date(); d.setHours(4, 0, 0, 0); d.setDate(d.getDate() + days);
  return d.getTime();
}
export function markLearned(ids) {
  ids.forEach((id) => { (S.items[id] ||= { c: 0, w: 0 }).learned = true; });
  save();
}
export const dueReviewIds = () => Object.entries(S.review).filter(([, r]) => r.due <= Date.now()).map(([id]) => id);
export const allReview = () => S.review;
export const wordsLearned = () => Object.values(S.items).filter((i) => i.learned).length;
export function weakest(n = 8) {
  return Object.entries(S.items)
    .filter(([, i]) => i.w > 0)
    .map(([id, i]) => ({ id, ...i, acc: i.c / (i.c + i.w) }))
    .sort((a, b) => a.acc - b.acc || b.w - a.w)
    .slice(0, n);
}

// ---------- lessons & levels
export function completeLesson(id, accuracy) {
  const l = S.lessons[id] || (S.lessons[id] = { times: 0, best: 0 });
  l.times++; l.best = Math.max(l.best, accuracy);
  save();
}
export const lessonDone = (id) => !!S.lessons[id];
export function passLevel(levelId) {
  if (!S.levels.includes(levelId)) S.levels.push(levelId);
  save();
}
export const levelPassed = (id) => S.levels.includes(id);

// ---------- settings
export function setSetting(k, v) { S.settings[k] = v; save(); }
export function setGoal(g) { S.goal = g; save(); }

// ---------- backup
export function exportCode() {
  const json = JSON.stringify(S);
  return 'LABAS1:' + btoa(unescape(encodeURIComponent(json)));
}
export function importCode(code) {
  code = code.trim();
  if (!code.startsWith('LABAS1:')) throw new Error('That doesn\'t look like a Labas! backup code.');
  const d = JSON.parse(decodeURIComponent(escape(atob(code.slice(7)))));
  if (typeof d !== 'object' || !('xp' in d)) throw new Error('Backup code is damaged.');
  S = { ...DEFAULT(), ...d };
  save();
}
export function resetAll() { S = DEFAULT(); save(); }
