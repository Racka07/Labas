// Speaking practice with the Web Speech API (lt-LT). Fails gracefully.
// iPhone note: Safari's recogniser often ends instantly (especially in Home Screen mode)
// or doesn't know Lithuanian. We treat "heard nothing" as silence, never as a wrong answer.
import { similarity, fold } from './text.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let disabledReason = null;     // set once mic is denied / language unsupported, for this session

export const speechSupported = () => !!SR;
export function speechAvailable() { return !!SR && !disabledReason; }
export function speechUnavailableReason() {
  if (!SR) return 'Speech recognition isn\'t supported in this browser.';
  return disabledReason;
}

/**
 * Listen once. Resolves one of:
 *   { status: 'ok', heard, score }        – matched
 *   { status: 'mismatch', heard, score }  – heard something different
 *   { status: 'silence', quick, message } – heard nothing (quick = recogniser gave up almost at once)
 *   { status: 'fatal', message }          – can't work on this device
 */
export function listen(target, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    if (!speechAvailable()) return resolve({ status: 'fatal', message: speechUnavailableReason() });
    let rec;
    try { rec = new SR(); } catch { disabledReason = 'Speech recognition couldn\'t start.'; return resolve({ status: 'fatal', message: disabledReason }); }
    rec.lang = 'lt-LT';
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    rec.continuous = false;
    const t0 = Date.now();
    let settled = false, gotSound = false;
    const done = (r) => { if (settled) return; settled = true; clearTimeout(timer); try { rec.abort(); } catch {} resolve(r); };
    const silence = (message = 'I didn\'t hear anything.') => done({ status: 'silence', message, quick: !gotSound && Date.now() - t0 < 1500 });
    const timer = setTimeout(() => silence(), timeoutMs);

    rec.onsoundstart = rec.onspeechstart = () => { gotSound = true; };
    rec.onresult = (ev) => {
      const alts = [];
      for (const res of ev.results) for (const a of res) if (a.transcript && a.transcript.trim()) alts.push(a.transcript.trim());
      if (!alts.length) return silence();
      let best = { heard: alts[0], score: 0 };
      for (const a of alts) {
        let s = similarity(a, target);
        // the recogniser sometimes adds/drops a word: accept if every target word is in there
        const tw = fold(target).split(' '), hw = fold(a).split(' ');
        if (tw.every((w) => hw.some((h) => similarity(h, w) >= 0.75))) s = Math.max(s, 0.9);
        if (s > best.score) best = { heard: a, score: s };
      }
      done({ status: best.score >= 0.7 ? 'ok' : 'mismatch', ...best });
    };
    rec.onerror = (ev) => {
      const e = ev.error;
      if (e === 'not-allowed' || e === 'service-not-allowed') { disabledReason = 'Microphone access is off.'; return done({ status: 'fatal', message: disabledReason }); }
      if (e === 'language-not-supported') { disabledReason = 'Lithuanian speech recognition isn\'t available on this device.'; return done({ status: 'fatal', message: disabledReason }); }
      if (e === 'audio-capture') { disabledReason = 'No microphone found.'; return done({ status: 'fatal', message: disabledReason }); }
      if (e === 'network') return done({ status: 'fatal', message: 'Speech recognition needs an internet connection.' });
      silence(); // no-speech, aborted, anything else: not her fault
    };
    rec.onend = () => silence();
    try { rec.start(); } catch { done({ status: 'fatal', message: 'Couldn\'t start the microphone.' }); }
  });
}
