// Phrase audio (pre-generated MP3s) + synthesized sound effects.
import { state } from './store.js';
import { wordSlug } from './text.js';

const player = new Audio();
player.preload = 'auto';
if ('preservesPitch' in player) player.preservesPitch = true;
let textById = {};
export function registerTexts(map) { textById = map; }

let playToken = 0;
export function play(id, opts = {}) {
  if (!id) return Promise.resolve();
  return playSrc(`audio/${encodeURIComponent(id)}.mp3`, textById[id], opts);
}
// a single Lithuanian word (word tiles)
export function playWord(word, opts = {}) {
  const slug = wordSlug(word);
  if (!slug) return Promise.resolve();
  return playSrc(`audio/w/${encodeURIComponent(slug)}.mp3`, word, opts);
}
function playSrc(src, text, { slow = false } = {}) {
  const token = ++playToken;
  const rate = slow ? 0.75 : 1;
  return new Promise((resolve) => {
    let fellBack = false;
    const fallback = () => {
      if (fellBack || token !== playToken) return;
      fellBack = true;
      speakFallback(text, rate).then(resolve);
    };
    player.onended = () => resolve();
    player.onerror = fallback;
    player.src = src;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    player.onplaying = () => { player.playbackRate = rate; };
    const p = player.play();
    if (p && p.catch) p.catch((e) => {
      // autoplay blocked: resolve silently, the user can tap the speaker
      if (e && e.name === 'NotAllowedError') resolve(); else fallback();
    });
  });
}
export function stop() { playToken++; try { player.pause(); } catch {} }

// If an MP3 is missing (new phrase, script not re-run yet) use the device voice if it has Lithuanian.
function speakFallback(text, rate) {
  return new Promise((resolve) => {
    if (!text || !('speechSynthesis' in window)) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'lt-LT';
    u.rate = rate * 0.95;
    const v = speechSynthesis.getVoices().find((x) => x.lang && x.lang.toLowerCase().startsWith('lt'));
    if (v) u.voice = v;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}

// ---------- sound effects (no files needed)
let ctx;
function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// iOS needs a user gesture to unlock audio – do it on the first tap anywhere.
export function unlock() {
  const once = () => {
    ac();
    document.removeEventListener('touchend', once, true);
    document.removeEventListener('click', once, true);
  };
  document.addEventListener('touchend', once, true);
  document.addEventListener('click', once, true);
}

function tone(freq, start, dur, { type = 'sine', vol = 0.18, slide } = {}) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

export function sfx(name) {
  if (!state().settings.sound) return;
  switch (name) {
    case 'correct': tone(784, 0, 0.12, { type: 'triangle' }); tone(1175, 0.09, 0.22, { type: 'triangle' }); break;
    case 'wrong': tone(220, 0, 0.18, { type: 'sawtooth', vol: 0.07, slide: 160 }); tone(180, 0.12, 0.22, { type: 'sawtooth', vol: 0.06, slide: 120 }); break;
    case 'tap': tone(660, 0, 0.05, { type: 'sine', vol: 0.06 }); break;
    case 'match': tone(988, 0, 0.1, { type: 'triangle', vol: 0.12 }); break;
    case 'complete': [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, { type: 'triangle', vol: 0.15 })); tone(1319, 0.48, 0.5, { type: 'triangle', vol: 0.12 }); break;
    case 'levelup': [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.28, { type: 'square', vol: 0.06 })); tone(1568, 0.75, 0.7, { type: 'triangle', vol: 0.14 }); break;
    case 'heart': tone(330, 0, 0.2, { type: 'sine', vol: 0.1, slide: 200 }); break;
  }
}
