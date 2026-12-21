// Labas! – main app: loads content, renders the map, stats, review, settings and ties everything together.
import * as store from './store.js';
import { registerTexts, sfx, unlock, play } from './audio.js';
import { esc, shuffle } from './text.js';
import { lessonQuestions, reviewQuestions, learnProperNouns } from './questions.js';
import { runSession, audioButtons, ICON } from './lesson.js';
import { runMission, MAX_MISSION_MISTAKES } from './mission.js';
import { storkSVG, setMood } from './mascot.js';
import { confetti, toast } from './fx.js';

const $ = (s, r = document) => r.querySelector(s);
let C;                       // content.json
const itemById = {};         // every phrase (lesson items + mission lines)
const lessonById = {};       // lessonId -> { lesson, level, index }

// ------------------------------------------------------------------ boot
async function boot() {
  unlock();
  try {
    const res = await fetch('data/content.json', { cache: 'no-cache' });
    C = await res.json();
  } catch (e) {
    $('#app').innerHTML = '<p class="error">Couldn\'t load the lessons. Check your connection and reload.</p>';
    return;
  }
  const texts = {}, all = [];
  for (const lv of C.levels) {
    lv.lessons.forEach((ls, index) => {
      lessonById[ls.id] = { lesson: ls, level: lv, index };
      for (const it of ls.items) { itemById[it.id] = it; texts[it.id] = it.lithuanian; all.push(it.lithuanian, it.english); }
    });
    for (const t of lv.mission.turns) for (const x of [t.them, t.reply]) { itemById[x.id] = x; texts[x.id] = x.lithuanian; all.push(x.lithuanian, x.english); }
  }
  registerTexts(texts);
  learnProperNouns(all);

  document.querySelectorAll('.nav button').forEach((b) => (b.onclick = () => go(b.dataset.tab)));
  go(location.hash.slice(1) || 'learn', true);
  window.addEventListener('hashchange', () => go(location.hash.slice(1) || 'learn', true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.body.classList.contains('in-session')) render(); });
  registerSW();
}

let tab = 'learn';
function go(t, fromHash) {
  if (!['learn', 'review', 'stats', 'settings'].includes(t)) t = 'learn';
  tab = t;
  if (!fromHash) history.replaceState(null, '', '#' + t);
  document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  render();
  window.scrollTo(0, 0);
}
function render() {
  if (reloadPending && !busy()) return reloadIfPending();
  const main = $('#app');
  ({ learn: renderLearn, review: renderReview, stats: renderStats, settings: renderSettings })[tab](main);
  const due = store.dueReviewIds().filter((id) => itemById[id]).length;
  const badge = $('.nav [data-tab=review] .nav-badge');
  badge.textContent = due; badge.hidden = !due;
}

// ------------------------------------------------------------------ progress helpers
const levelUnlocked = (lv) => lv.id === 1 || store.levelPassed(lv.id - 1);
const lessonUnlocked = (lv, i) => levelUnlocked(lv) && (i === 0 || store.lessonDone(lv.lessons[i - 1].id));
const missionUnlocked = (lv) => levelUnlocked(lv) && lv.lessons.every((l) => store.lessonDone(l.id));
function currentLevel() {
  return C.levels.find((lv) => !store.levelPassed(lv.id)) || C.levels[C.levels.length - 1];
}
function poolFor(lv) {
  return C.levels.filter((l) => l.id <= lv.id).flatMap((l) => l.lessons.flatMap((x) => x.items));
}
const levelItems = (lv) => lv.lessons.flatMap((l) => l.items);
const speakOn = () => store.state().settings.speak;

function topbar() {
  const s = store.currentStreak(), h = store.hearts();
  return `<header class="topbar">
    <div class="brand"><span class="flag"><i></i><i></i><i></i></span>Labas!</div>
    <div class="top-stats">
      <span class="pill streak ${store.streakDoneToday() ? 'lit' : ''}" title="Day streak">🔥 ${s}</span>
      <span class="pill xp" title="Total XP">⚡ ${store.state().xp}</span>
      <button class="pill hearts" title="Hearts">${ICON.heart} ${h}</button>
    </div>
  </header>`;
}
function wireTopbar(root) {
  const hb = root.querySelector('.pill.hearts');
  if (hb) hb.onclick = () => heartsSheet();
}

// ------------------------------------------------------------------ LEARN (home + map)
function renderLearn(root) {
  const cur = currentLevel();
  const goal = store.state().goal, today = store.todayXP();
  const pct = Math.min(100, Math.round((today / goal) * 100));
  const due = store.dueReviewIds().filter((id) => itemById[id]).length;
  const allDone = C.levels.every((lv) => store.levelPassed(lv.id));
  const greeting = allDone ? 'You finished every level! Šaunuolė! 🎉' : today >= goal ? 'Daily goal done – puiku! 🎉' : store.currentStreak() ? `Labas! Keep your ${store.currentStreak()}-day streak going!` : 'Labas! Ready to learn some Lithuanian?';

  root.innerHTML = `${topbar()}
  <section class="hero">
    <div class="hero-stork">${storkSVG()}</div>
    <div class="hero-text">
      <div class="speech">${esc(greeting)}</div>
      <button class="level-badge" style="--c:${cur.color}" data-level="${cur.id}">
        <span class="lb-icon">${cur.icon}</span>
        <span class="lb-text"><small>Your level</small><b>Level ${cur.id} · ${esc(cur.title)}</b></span>
      </button>
    </div>
    <div class="goal">
      <div class="goal-top"><span>🎯 Daily goal</span><span><b>${today}</b> / ${goal} XP</span></div>
      <div class="goal-bar"><div style="width:${pct}%"></div></div>
    </div>
    ${due ? `<button class="review-cta" data-go="review">🔁 <b>${due}</b> word${due > 1 ? 's' : ''} to review <span>→</span></button>` : ''}
  </section>
  <section class="path">${C.levels.map(levelBlock).join('')}</section>
  <p class="footnote">Content is a draft and still needs a native speaker's check.</p>`;

  wireTopbar(root);
  setMood(root.querySelector('.hero'), 'wave', 2200);
  root.querySelector('.hero-stork').onclick = (e) => { setMood(e.currentTarget, 'happy', 1200); sfx('tap'); };
  root.querySelector('.level-badge').onclick = () => document.getElementById('level-' + cur.id).scrollIntoView({ behavior: 'smooth', block: 'start' });
  root.querySelector('[data-go=review]')?.addEventListener('click', () => go('review'));
  root.querySelectorAll('.node').forEach((n) => (n.onclick = () => nodeTap(n)));
  root.querySelectorAll('[data-tips]').forEach((b) => (b.onclick = () => grammarSheet(C.levels.find((l) => l.id === +b.dataset.tips))));
  root.querySelectorAll('[data-practice]').forEach((b) => (b.onclick = () => startPractice(C.levels.find((l) => l.id === +b.dataset.practice))));
  // scroll to the current lesson once per visit
  const curNode = root.querySelector('.node.current');
  if (curNode && !renderLearn.scrolled) {
    renderLearn.scrolled = true;
    setTimeout(() => { if (curNode.getBoundingClientRect().top > innerHeight - 100) curNode.scrollIntoView({ block: 'center', behavior: 'auto' }); }, 50);
  }
}

const ZIG = [0, -62, -92, -62, 0, 62, 92, 62];
function levelBlock(lv) {
  const open = levelUnlocked(lv), passed = store.levelPassed(lv.id);
  const anyDone = lv.lessons.some((l) => store.lessonDone(l.id));
  const firstOpen = lv.lessons.findIndex((l, i) => lessonUnlocked(lv, i) && !store.lessonDone(l.id));
  const nodes = lv.lessons.map((l, i) => {
    const done = store.lessonDone(l.id), unl = lessonUnlocked(lv, i), current = i === firstOpen;
    const x = ZIG[(i + (lv.id % 2) * 4) % ZIG.length];
    return `<div class="node-row" style="--x:${x}px">
      <button class="node ${done ? 'done' : ''} ${current ? 'current' : ''} ${unl ? '' : 'locked'}" data-lesson="${l.id}" aria-label="Lesson ${i + 1}: ${esc(l.title)}${done ? ' (done)' : unl ? '' : ' (locked)'}">
        <span class="node-face">${done ? '✓' : unl ? i + 1 : '🔒'}</span>
      </button>
      ${current ? `<div class="start-flag">START</div>` : ''}
      <div class="node-name">${esc(l.title)}</div>
    </div>`;
  }).join('');
  const mUnl = missionUnlocked(lv);
  const mx = ZIG[(5 + (lv.id % 2) * 4) % ZIG.length];
  const missionNode = `<div class="node-row" style="--x:${mx}px">
      <button class="node mission ${passed ? 'done' : ''} ${mUnl && !passed ? 'current' : ''} ${mUnl ? '' : 'locked'}" data-mission="${lv.id}" aria-label="Mission: ${esc(lv.mission.title)}">
        <span class="node-face">${passed ? lv.badge.emoji : mUnl ? '🎬' : '🔒'}</span>
      </button>
      ${mUnl && !passed ? `<div class="start-flag mission-flag">MISSION</div>` : ''}
      <div class="node-name"><b>Mission:</b> ${esc(lv.mission.title)}</div>
    </div>`;
  return `<div class="level ${open ? '' : 'locked'} ${passed ? 'passed' : ''}" id="level-${lv.id}" style="--c:${lv.color}">
    <div class="level-head">
      <div class="lh-icon">${open ? lv.icon : '🔒'}</div>
      <div class="lh-text"><small>LEVEL ${lv.id}${passed ? ' · PASSED ✓' : ''}</small><h3>${esc(lv.title)}</h3><p>${esc(lv.situation)}</p></div>
      <div class="lh-btns">
        <button class="mini-btn" data-tips="${lv.id}">📖 Tips</button>
        ${open && anyDone ? `<button class="mini-btn" data-practice="${lv.id}">🏋️ Practice</button>` : ''}
      </div>
    </div>
    <div class="nodes">${nodes}${missionNode}</div>
  </div>`;
}

function nodeTap(n) {
  sfx('tap');
  if (n.dataset.mission) {
    const lv = C.levels.find((l) => l.id === +n.dataset.mission);
    if (!missionUnlocked(lv)) return toast(levelUnlocked(lv) ? 'Finish all 5 lessons to unlock the mission 🎬' : `Pass Level ${lv.id - 1} to unlock this level 🔒`);
    return missionSheet(lv);
  }
  const { lesson, level, index } = lessonById[n.dataset.lesson];
  if (!lessonUnlocked(level, index)) return toast(levelUnlocked(level) ? 'Finish the previous lesson first 🔒' : `Pass the Level ${level.id - 1} mission to unlock 🔒`);
  lessonSheet(lesson, level, index);
}

// ------------------------------------------------------------------ bottom sheets
function sheet(html, { cls = '' } = {}) {
  const s = $('#sheet');
  s.innerHTML = `<div class="sheet-back"></div><div class="sheet-card ${cls}" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  s.hidden = false;
  requestAnimationFrame(() => s.classList.add('open'));
  const close = () => { s.classList.remove('open'); setTimeout(() => { s.hidden = true; s.innerHTML = ''; }, 220); };
  s.querySelector('.sheet-back').onclick = close;
  s.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
  return { el: s.querySelector('.sheet-card'), close };
}

function lessonSheet(lesson, level, index) {
  const done = store.lessonDone(lesson.id);
  const { el, close } = sheet(`
    <div class="sheet-kicker" style="color:${level.color}">Level ${level.id} · Lesson ${index + 1} of ${level.lessons.length}</div>
    <h2>${esc(lesson.title)}</h2>
    <ul class="word-preview">${lesson.items.map((it) => `<li><span class="lt">${esc(it.lithuanian)}</span><span>${esc(it.english)}</span>${audioButtons(it.id)}</li>`).join('')}</ul>
    <button class="btn primary big" data-start>${done ? 'Practise again' : 'Start lesson'} · +10 XP</button>
    <button class="btn ghost" data-close>Not now</button>`);
  el.querySelector('[data-start]').onclick = () => { close(); startLesson(lesson, level); };
}

function missionSheet(lv) {
  const passed = store.levelPassed(lv.id);
  const { el, close } = sheet(`
    <div class="sheet-kicker" style="color:${lv.color}">Level ${lv.id} · Mission</div>
    <h2>🎬 ${esc(lv.mission.title)}</h2>
    <p>${esc(lv.mission.intro)}</p>
    <ul class="mission-rules"><li>💬 ${lv.mission.turns.length} replies in a real conversation</li><li>✕ Max ${MAX_MISSION_MISTAKES} mistakes to pass</li><li>❤️ No hearts needed – retry as often as you like</li></ul>
    <button class="btn primary big" data-start>${passed ? 'Play again' : 'Start mission'}</button>
    <button class="btn ghost" data-close>Not now</button>`);
  el.querySelector('[data-start]').onclick = () => { close(); startMission(lv); };
}

function grammarSheet(lv) {
  const g = lv.grammar;
  sheet(`<div class="sheet-kicker" style="color:${lv.color}">Level ${lv.id} · Grammar tips</div>
    <h2>📖 ${esc(g.title)}</h2>
    ${g.sections.map((s) => `<div class="g-sec"><h4>${esc(s.h)}</h4><p>${esc(s.p)}</p>
      ${s.examples ? `<ul class="g-ex">${s.examples.map(([a, b]) => `<li><span class="lt">${esc(a)}</span><span>${esc(b)}</span></li>`).join('')}</ul>` : ''}</div>`).join('')}
    <button class="btn primary big" data-close>Got it!</button>`, { cls: 'tall' });
}

function heartsSheet() {
  const h = store.hearts(), ms = store.msToNextHeart();
  const { el, close } = sheet(`<h2>${'❤️'.repeat(h)}${'🤍'.repeat(store.MAX_HEARTS - h)}</h2>
    <p>You lose a heart for each mistake in a lesson. ${h < store.MAX_HEARTS ? `Next heart in <b>${fmtMs(ms)}</b>.` : 'Your hearts are full!'}</p>
    <p class="small">Practice, mistakes review and missions never cost hearts – and finishing a practice or review earns one back.</p>
    ${h < store.MAX_HEARTS ? `<button class="btn primary big" data-practice>🏋️ Practise to earn a heart</button>` : ''}
    <button class="btn ghost" data-close>Close</button>`);
  el.querySelector('[data-practice]')?.addEventListener('click', () => { close(); practiceForHeart(); });
}
function fmtMs(ms) { const m = Math.ceil(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; }

function practiceForHeart() {
  const due = store.dueReviewIds().map((id) => itemById[id]).filter(Boolean);
  if (due.length) return startReview();
  const lv = C.levels.filter((l) => levelUnlocked(l) && l.lessons.some((x) => store.lessonDone(x.id))).pop();
  if (lv) startPractice(lv); else toast('Your hearts refill over time ❤️');
}

// ------------------------------------------------------------------ sessions
function startLesson(lesson, level) {
  if (store.hearts() <= 0) return outOfHearts();
  const ctx = { pool: poolFor(level), levelItems: levelItems(level), isNew: !store.lessonDone(lesson.id) };
  runSession({
    mode: 'lesson', questions: lessonQuestions(lesson.items, ctx, { speakOn: speakOn() }),
    onQuit: render, onOutOfHearts: outOfHearts,
    onFinish: (r) => {
      const wasLast = !level.lessons.every((l) => store.lessonDone(l.id));
      store.completeLesson(lesson.id, r.accuracy);
      store.markLearned(lesson.items.map((i) => i.id));
      const xp = 10 + (r.mistakes === 0 ? 5 : 0);
      const missionNow = wasLast && level.lessons.every((l) => store.lessonDone(l.id));
      resultScreen({ title: 'Lesson complete!', xp, r, extra: missionNow ? `🎬 Mission unlocked: <b>${esc(level.mission.title)}</b>` : (r.mistakes === 0 ? '🌟 Perfect lesson! +5 bonus XP' : '') });
    },
  });
}

function startPractice(lv) {
  const items = lv.lessons.filter((l, i) => store.lessonDone(l.id) || lessonUnlocked(lv, i)).flatMap((l) => l.items);
  const chosen = shuffle(items).slice(0, 8);
  runSession({
    mode: 'practice', questions: lessonQuestions(chosen, { pool: poolFor(lv), levelItems: items }, { intro: 1, total: 10, speakOn: speakOn() }),
    onQuit: render,
    onFinish: (r) => { const gotHeart = store.hearts() < store.MAX_HEARTS; store.gainHeart(1); resultScreen({ title: 'Practice done!', xp: 5, r, extra: gotHeart ? '❤️ +1 heart' : '' }); },
  });
}

function startReview(ids) {
  const due = (ids || store.dueReviewIds()).map((id) => itemById[id]).filter(Boolean);
  if (!due.length) return toast('Nothing to review right now 🎉');
  const lvMax = Math.max(...C.levels.filter(levelUnlocked).map((l) => l.id));
  const pool = poolFor(C.levels.find((l) => l.id === lvMax));
  runSession({
    mode: 'review', questions: reviewQuestions(due, { pool }, { speakOn: speakOn() }),
    onQuit: render,
    onFinish: (r) => { const gotHeart = store.hearts() < store.MAX_HEARTS; store.gainHeart(1); resultScreen({ title: 'Review done!', xp: 5, r, extra: (gotHeart ? '❤️ +1 heart · ' : '') + 'Words you got right come back in 1, 3, then 7 days.' }); },
  });
}

function startMission(lv) {
  runMission({
    level: lv, onQuit: render,
    onPass: (r) => {
      const first = !store.levelPassed(lv.id);
      store.passLevel(lv.id);
      const before = store.todayXP();
      store.addXP(20);
      levelUpScreen(lv, r, first, before);
    },
    onFail: (r) => missionFailScreen(lv, r),
  });
}

// ------------------------------------------------------------------ result screens
function overlay(html, cls = '') {
  const o = $('#overlay');
  o.innerHTML = `<div class="overlay-card ${cls}">${html}</div>`;
  o.hidden = false;
  document.body.classList.add('in-overlay');
  o.scrollTop = 0;
  const close = () => { o.hidden = true; o.innerHTML = ''; document.body.classList.remove('in-overlay'); render(); };
  return { el: o, close };
}

function resultScreen({ title, xp, r, extra }) {
  const before = store.todayXP(), goal = store.state().goal;
  store.addXP(xp);
  const goalHit = before < goal && store.todayXP() >= goal;
  const secs = Math.round(r.ms / 1000);
  const { el, close } = overlay(`
    <div class="result-stork">${storkSVG()}</div>
    <h1 class="result-title">${esc(title)}</h1>
    <div class="result-tiles">
      <div class="rt xp"><small>XP</small><b>+${xp}</b></div>
      <div class="rt acc"><small>Accuracy</small><b>${Math.round(r.accuracy * 100)}%</b></div>
      <div class="rt time"><small>Time</small><b>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</b></div>
    </div>
    ${goalHit ? `<p class="result-extra goal-hit">🎯 Daily goal reached! Streak: 🔥 ${store.currentStreak()}</p>` : ''}
    ${extra ? `<p class="result-extra">${extra}</p>` : ''}
    <button class="btn primary big" data-ok>Continue</button>`, 'result');
  sfx('complete'); confetti(goalHit ? { count: 220 } : {});
  setMood(el, 'happy', 2000);
  el.querySelector('[data-ok]').onclick = close;
}

function levelUpScreen(lv, r, first, xpBefore) {
  const next = C.levels.find((l) => l.id === lv.id + 1);
  const goal = store.state().goal;
  const goalHit = xpBefore < goal && store.todayXP() >= goal;
  const { el, close } = overlay(`
    <div class="levelup-kicker">${first ? 'LEVEL UP!' : 'MISSION COMPLETE!'}</div>
    <div class="badge-big" style="--c:${lv.color}"><span>${lv.badge.emoji}</span></div>
    <h1 class="result-title">${first ? 'New badge:' : 'Badge:'} ${esc(lv.badge.name)}</h1>
    <p>You passed <b>${esc(lv.mission.title)}</b> with ${r.mistakes} mistake${r.mistakes === 1 ? '' : 's'}. ${r.mistakes === 0 ? 'Flawless! 🌟' : ''}</p>
    <div class="result-tiles"><div class="rt xp"><small>XP</small><b>+20</b></div><div class="rt"><small>Level</small><b>${lv.id} ✓</b></div></div>
    ${goalHit ? `<p class="result-extra goal-hit">🎯 Daily goal reached!</p>` : ''}
    ${first && next ? `<div class="unlocked" style="--c:${next.color}"><span>${next.icon}</span><div><small>Unlocked</small><b>Level ${next.id} · ${esc(next.title)}</b></div></div>` : ''}
    ${first && !next ? `<p class="result-extra">🎄 You've completed every level of Labas! Linksmų Kalėdų ir laimingų Naujųjų metų! 💛</p>` : ''}
    <button class="btn primary big" data-ok>${first && next ? 'Continue to Level ' + next.id : 'Continue'}</button>
    <div class="result-stork small">${storkSVG()}</div>`, 'levelup');
  sfx('levelup'); confetti({ count: 260, duration: 3400 }); setTimeout(() => confetti({ count: 120 }), 900);
  setMood(el, 'happy', 3000);
  el.querySelector('[data-ok]').onclick = () => {
    close();
    if (first && next) setTimeout(() => document.getElementById('level-' + next.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
}

function missionFailScreen(lv, r) {
  const { el, close } = overlay(`
    <div class="result-stork">${storkSVG()}</div>
    <h1 class="result-title">So close!</h1>
    <p>You made ${r.mistakes} mistakes – missions allow ${MAX_MISSION_MISTAKES}. Retrying is free, no hearts needed.</p>
    <button class="btn primary big" data-retry>Try again</button>
    <button class="btn" data-practice>🏋️ Practise Level ${lv.id} first</button>
    <button class="btn ghost" data-ok>Back to map</button>`, 'result');
  setMood(el, 'sad', 0);
  el.querySelector('[data-retry]').onclick = () => { close(); startMission(lv); };
  el.querySelector('[data-practice]').onclick = () => { close(); startPractice(lv); };
  el.querySelector('[data-ok]').onclick = close;
}

function outOfHearts() {
  const due = store.dueReviewIds().filter((id) => itemById[id]).length;
  const { el, close } = overlay(`
    <div class="result-stork">${storkSVG()}</div>
    <h1 class="result-title">Out of hearts 💔</h1>
    <p>Mistakes are how we learn! Your next heart comes back in <b>${fmtMs(store.msToNextHeart())}</b>.</p>
    <p>Or earn one now:</p>
    ${due ? `<button class="btn primary big" data-review>🔁 Review ${due} mistake${due > 1 ? 's' : ''} (+1 ❤️)</button>` : ''}
    <button class="btn ${due ? '' : 'primary big'}" data-practice>🏋️ Practice (+1 ❤️)</button>
    <button class="btn ghost" data-ok>Back to map</button>`, 'result');
  setMood(el, 'sad', 0);
  el.querySelector('[data-review]')?.addEventListener('click', () => { close(); startReview(); });
  el.querySelector('[data-practice]').onclick = () => { close(); const lv = C.levels.filter((l) => levelUnlocked(l)).pop(); startPractice(lv); };
  el.querySelector('[data-ok]').onclick = close;
}

// ------------------------------------------------------------------ REVIEW tab
function renderReview(root) {
  const rev = store.allReview();
  const entries = Object.entries(rev).filter(([id]) => itemById[id]).sort((a, b) => a[1].due - b[1].due);
  const due = entries.filter(([, r]) => r.due <= Date.now());
  const when = (t) => {
    const d = Math.ceil((t - Date.now()) / 86400000);
    return t <= Date.now() ? '<span class="due-now">now</span>' : d <= 1 ? 'tomorrow' : `in ${d} days`;
  };
  root.innerHTML = `${topbar()}
  <section class="page">
    <h1 class="page-title">Mistakes review</h1>
    <div class="card review-hero">
      <div class="rh-stork">${storkSVG()}</div>
      <div>
        <p>${due.length ? `<b>${due.length}</b> word${due.length > 1 ? 's are' : ' is'} ready to review.` : entries.length ? 'All caught up! Come back later. 🎉' : 'No mistakes yet. Words you get wrong will appear here.'}</p>
        <p class="small">Get a word right and it comes back in <b>1</b>, then <b>3</b>, then <b>7</b> days – then it's mastered. ⭐</p>
      </div>
    </div>
    ${due.length ? `<button class="btn primary big" data-start>Start review · +5 XP</button>` : ''}
    ${entries.length ? `<h3 class="sec-title">Your review list</h3>
    <ul class="list">${entries.map(([id, r]) => {
      const it = itemById[id];
      return `<li><div class="li-main"><span class="lt">${esc(it.lithuanian)}</span><small>${esc(it.english)}</small></div>
        <div class="li-side"><span class="boxes">${[0, 1, 2].map((b) => `<i class="${b < r.box ? 'on' : ''}"></i>`).join('')}</span><small>${when(r.due)}</small></div>${audioButtons(id)}</li>`;
    }).join('')}</ul>` : ''}
  </section>`;
  wireTopbar(root);
  root.querySelector('[data-start]')?.addEventListener('click', () => startReview());
}

// ------------------------------------------------------------------ STATS tab
function renderStats(root) {
  const S = store.state();
  const days = store.lastDaysXP(7);
  const max = Math.max(S.goal, ...days.map((d) => d.xp));
  const weak = store.weakest(8).filter((w) => itemById[w.id]);
  const dayName = (k) => new Date(k + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
  root.innerHTML = `${topbar()}
  <section class="page">
    <h1 class="page-title">Your progress</h1>
    <div class="stat-grid">
      <div class="stat s-streak"><span>🔥</span><b>${store.currentStreak()}</b><small>day streak${S.streak.best ? ` · best ${S.streak.best}` : ''}</small></div>
      <div class="stat s-xp"><span>⚡</span><b>${S.xp}</b><small>total XP</small></div>
      <div class="stat s-words"><span>📚</span><b>${store.wordsLearned()}</b><small>words & phrases learned</small></div>
      <div class="stat s-level"><span>🏅</span><b>${S.levels.length}/${C.levels.length}</b><small>levels passed</small></div>
    </div>
    <h3 class="sec-title">Last 7 days</h3>
    <div class="card week">
      ${days.map((d) => `<div class="wk"><div class="wk-bar"><div style="height:${Math.round((d.xp / max) * 100)}%" class="${d.xp >= S.goal ? 'hit' : ''}"></div></div><b>${d.xp}</b><small>${dayName(d.key)}</small></div>`).join('')}
    </div>
    <h3 class="sec-title">Badges</h3>
    <div class="badges">${C.levels.map((lv) => {
      const got = store.levelPassed(lv.id);
      return `<div class="badge ${got ? 'got' : ''}" style="--c:${lv.color}"><div class="b-circle">${got ? lv.badge.emoji : '🔒'}</div><small>${esc(lv.badge.name)}</small></div>`;
    }).join('')}</div>
    <h3 class="sec-title">Weakest words</h3>
    ${weak.length ? `<ul class="list">${weak.map((w) => {
      const it = itemById[w.id];
      return `<li><div class="li-main"><span class="lt">${esc(it.lithuanian)}</span><small>${esc(it.english)}</small></div>
        <div class="li-side acc"><div class="acc-bar"><div style="width:${Math.round(w.acc * 100)}%"></div></div><small>${Math.round(w.acc * 100)}% · ✕${w.w}</small></div>${audioButtons(w.id)}</li>`;
    }).join('')}</ul>
    <button class="btn" data-weak>🏋️ Practise these words</button>` : '<p class="card muted">No weak words yet – keep going! 💪</p>'}
  </section>`;
  wireTopbar(root);
  root.querySelector('[data-weak]')?.addEventListener('click', () => startReview(weak.map((w) => w.id)));
}

// ------------------------------------------------------------------ SETTINGS tab
function renderSettings(root) {
  const S = store.state();
  const toggle = (k, label, sub) => `<label class="row toggle"><div><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</div>
    <input type="checkbox" data-set="${k}" ${S.settings[k] ? 'checked' : ''}><span class="sw" aria-hidden="true"></span></label>`;
  const srOK = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  root.innerHTML = `${topbar()}
  <section class="page">
    <h1 class="page-title">Settings</h1>
    <h3 class="sec-title">Daily goal</h3>
    <div class="goal-pick">${[[10, 'Casual'], [20, 'Regular'], [30, 'Serious'], [50, 'Intense']].map(([g, n]) => `<button class="${S.goal === g ? 'sel' : ''}" data-goal="${g}"><b>${g} XP</b><small>${n}</small></button>`).join('')}</div>
    <h3 class="sec-title">Lessons</h3>
    <div class="card rows">
      ${toggle('sound', 'Sound effects')}
      ${toggle('autoplay', 'Play audio automatically', 'Lithuanian audio plays when a question or answer appears')}
      ${toggle('stress', 'Show stress hints', 'e.g. lãbas – marks show which syllable to stress')}
      ${toggle('speak', 'Speaking exercises', 'Say phrases out loud')}
      ${srOK ? `<label class="row toggle"><div><b>Check speaking with the microphone</b><small>Off = self-check: listen, say it, tap “I said it”. Turn off if the mic keeps failing (common on iPhone).</small></div>
        <input type="checkbox" data-mic ${S.settings.speakMode !== 'self' ? 'checked' : ''}><span class="sw" aria-hidden="true"></span></label>` : ''}
    </div>
    <h3 class="sec-title">Backup</h3>
    <div class="card">
      <p class="small">Progress lives on this device. Copy the code and keep it somewhere safe (e.g. Notes), or paste it on another device.</p>
      <button class="btn" data-copy>📋 Copy progress</button>
      <textarea class="backup-in" rows="3" placeholder="Paste a backup code here…" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
      <button class="btn" data-paste>📥 Restore from code</button>
    </div>
    <h3 class="sec-title">About</h3>
    <div class="card">
      <p><b>Labas!</b> – Lithuanian for beginners, made with 💛.</p>
      <p class="small">⚠️ The lesson content is a draft and still <b>needs a native speaker's check</b>. Audio: Microsoft neural voice “Ona”. Works offline once installed (Share → Add to Home Screen).</p>
      <button class="btn ghost danger-text" data-reset>Reset all progress</button>
    </div>
  </section>`;
  wireTopbar(root);
  root.querySelector('[data-mic]')?.addEventListener('change', (e) => { store.setSetting('speakMode', e.target.checked ? 'mic' : 'self'); sfx('tap'); });
  root.querySelectorAll('[data-set]').forEach((c) => (c.onchange = () => { store.setSetting(c.dataset.set, c.checked); sfx('tap'); }));
  root.querySelectorAll('[data-goal]').forEach((b) => (b.onclick = () => { store.setGoal(+b.dataset.goal); sfx('tap'); render(); }));
  root.querySelector('[data-copy]').onclick = async () => {
    const code = store.exportCode();
    try { await navigator.clipboard.writeText(code); toast('Progress code copied 📋'); }
    catch { const ta = root.querySelector('.backup-in'); ta.value = code; ta.select(); toast('Select all and copy the code from the box'); }
  };
  root.querySelector('[data-paste]').onclick = () => {
    const v = root.querySelector('.backup-in').value;
    if (!v.trim()) return toast('Paste a code into the box first');
    if (!confirm('Replace the progress on this device with the pasted backup?')) return;
    try { store.importCode(v); toast('Progress restored ✅'); render(); } catch (e) { toast(e.message); }
  };
  root.querySelector('[data-reset]').onclick = () => {
    if (confirm('Really delete ALL progress? This cannot be undone (unless you have a backup code).')) { store.resetAll(); toast('Progress reset'); go('learn'); }
  };
}

// ------------------------------------------------------------------ PWA
// Updates install by themselves: when a new version takes over, the app reloads
// right away – or, if she's in the middle of a lesson/result screen, as soon as she's back on the map.
let reloadPending = false;
function busy() { return document.body.classList.contains('in-session') || document.body.classList.contains('in-overlay'); }
function reloadIfPending() {
  if (reloadPending && !busy()) { reloadPending = false; location.reload(); }
}
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;   // false on the very first install: no reload then
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    reloadPending = true;
    reloadIfPending();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // iPhone keeps Home Screen apps suspended, so also look for updates whenever the app comes back.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch((e) => console.warn('SW registration failed', e));
}

boot();
