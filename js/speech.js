// Speaking practice with the Web Speech API (lt-LT). Fails gracefully.
import { similarity, fold } from './text.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let disabledReason = null;     // set once mic is denied / language unsupported, for this session

export function speechAvailable() { return !!SR && !disabledReason; }
export function speechUnavailableReason() {
  if (!SR) return 'Speech recognition isn\'t supported in this browser.';
  return disabledReason;
}

/** Listen once. Resolves { ok, heard, score } or { error, fatal } */
export function listen(target, { timeoutMs = 7000 } = {}) {
  return new Promise((resolve) => {
    if (!speechAvailable()) return resolve({ error: speechUnavailableReason(), fatal: true });
    let rec;
    try { rec = new SR(); } catch (e) { disabledReason = 'Speech recognition couldn\'t start.'; return resolve({ error: disabledReason, fatal: true }); }
    rec.lang = 'lt-LT';
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    rec.continuous = false;
    let settled = false;
    const done = (r) => { if (settled) return; settled = true; clearTimeout(t); try { rec.abort(); } catch {} resolve(r); };
    const t = setTimeout(() => done({ error: 'I didn\'t hear anything.' }), timeoutMs);

    rec.onresult = (ev) => {
      const alts = [];
      for (const res of ev.results) for (const a of res) alts.push(a.transcript);
      let best = { heard: alts[0] || '', score: 0 };
      for (const a of alts) {
        let s = similarity(a, target);
        // the recogniser sometimes adds/drops a word: accept if every target word is in there
        const tw = fold(target).split(' '), hw = fold(a).split(' ');
        if (tw.every((w) => hw.some((h) => similarity(h, w) >= 0.75))) s = Math.max(s, 0.9);
        if (s > best.score) best = { heard: a, score: s };
      }
      done({ ok: best.score >= 0.7, heard: best.heard, score: best.score });
    };
    rec.onerror = (ev) => {
      const e = ev.error;
      if (e === 'not-allowed' || e === 'service-not-allowed') { disabledReason = 'Microphone access is off.'; return done({ error: disabledReason, fatal: true }); }
      if (e === 'language-not-supported') { disabledReason = 'Lithuanian speech recognition isn\'t available on this device.'; return done({ error: disabledReason, fatal: true }); }
      if (e === 'audio-capture') { disabledReason = 'No microphone found.'; return done({ error: disabledReason, fatal: true }); }
      if (e === 'network') return done({ error: 'Speech recognition needs an internet connection.', fatal: true });
      done({ error: e === 'no-speech' ? 'I didn\'t hear anything.' : 'Couldn\'t understand – try again.' });
    };
    rec.onend = () => done({ error: 'I didn\'t catch that.' });
    try { rec.start(); } catch (e) { done({ error: 'Couldn\'t start the microphone.', fatal: true }); }
  });
}
