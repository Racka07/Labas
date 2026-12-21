// The lesson / practice / review runner: renders every question type and the feedback sheet.
import { play, playWord, stop, sfx } from './audio.js';
import { checkTyped, clean, fold, esc, shuffle, pick, hasLtLetters } from './text.js';
import { listen, speechAvailable } from './speech.js';
import { recordingSupported, startRecording, playRecording, discardRecording } from './recorder.js';
import * as store from './store.js';
import { storkSVG, setMood } from './mascot.js';
import { shake, vibrate, toast } from './fx.js';

export const ICON = {
  speaker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.4h2c.7-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.7 4.3 7.2C19.5 16.4 12 21 12 21z" fill="currentColor"/></svg>',
};

export function audioButtons(id, { big = false } = {}) {
  return `<span class="audio-btns${big ? ' big' : ''}">
    <button class="icon-btn speak-btn" data-play="${esc(id)}" aria-label="Play audio">${ICON.speaker}</button>
    <button class="icon-btn slow-btn" data-play="${esc(id)}" data-slow="1" aria-label="Play slowly">🐢<small>0.75×</small></button>
  </span>`;
}
// one delegated listener for every play button in the app
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-play]');
  if (!b) return;
  e.preventDefault();
  b.classList.add('playing');
  play(b.dataset.play, { slow: !!b.dataset.slow }).finally(() => b.classList.remove('playing'));
});

const PRAISE = [['Puiku!', 'Excellent!'], ['Šaunu!', 'Awesome!'], ['Labai gerai!', 'Very good!'], ['Super!', 'Super!'], ['Teisingai!', 'Correct!'], ['Nuostabu!', 'Wonderful!']];
const LABEL = {
  mc_lt_en: 'What does this mean?',
  mc_en_lt: 'How do you say this?',
  listen_pick: 'Tap what you hear',
  listen_type: 'Type what you hear',
  listen_build: 'Build what you hear',
  build_en_lt: 'Translate into Lithuanian',
  build_lt_en: 'Translate into English',
  fill: 'Fill in the blank',
  match: 'Tap the matching pairs',
  speak: 'Say it out loud',
};

const LT_KEYS = ['ą', 'č', 'ę', 'ė', 'į', 'š', 'ų', 'ū', 'ž'];

function stressLine(it) {
  if (!store.state().settings.stress || !it.stressed || it.stressed === it.lithuanian) return '';
  return `<div class="stress" title="Stress marks show which syllable to stress">${esc(it.stressed)}</div>`;
}

function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

/**
 * opts: { mode: 'lesson'|'practice'|'review', title, questions, onFinish(result), onQuit(), onOutOfHearts() }
 */
export function runSession(opts) {
  const root = document.getElementById('session');
  const useHearts = opts.mode === 'lesson';
  root.innerHTML = `
    <div class="session-top">
      <button class="icon-btn quit" aria-label="Quit">${ICON.close}</button>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100"><div class="bar"></div></div>
      ${useHearts ? `<div class="hearts-chip">${ICON.heart}<span>${store.hearts()}</span></div>` : `<div class="mode-chip">${opts.mode === 'review' ? '🔁' : '🏋️'}</div>`}
    </div>
    <div class="session-body"><div class="q"></div></div>
    <div class="session-foot"><button class="btn primary big check" disabled>Check</button></div>
    <div class="feedback" hidden></div>`;
  root.hidden = false;
  document.body.classList.add('in-session');
  root.scrollTop = 0;

  const qEl = root.querySelector('.q');
  const checkBtn = root.querySelector('.check');
  const foot = root.querySelector('.session-foot');
  const fb = root.querySelector('.feedback');
  const bar = root.querySelector('.bar');
  const queue = opts.questions.slice();
  const original = queue.length;
  const requeued = new Set();
  let i = 0, firstTry = 0, mistakes = 0, view = null, busy = false;
  const wrongIds = new Set();
  const started = Date.now();

  root.querySelector('.quit').onclick = () => {
    if (confirm('Quit now? Progress in this session will be lost.')) { cleanup(); opts.onQuit && opts.onQuit(); }
  };
  checkBtn.onclick = () => { if (view && !busy) submit(view.evaluate()); };

  function cleanup() { stop(); discardRecording(); root.hidden = true; root.innerHTML = ''; document.body.classList.remove('in-session'); document.onkeydown = null; }

  function progress() {
    const p = Math.round((i / queue.length) * 100);
    bar.style.width = Math.max(3, p) + '%';
    root.querySelector('.progress').setAttribute('aria-valuenow', p);
  }

  function next() {
    if (i >= queue.length) return finish();
    progress();
    busy = false;
    fb.hidden = true; fb.className = 'feedback';
    foot.hidden = false;
    checkBtn.disabled = true; checkBtn.textContent = 'Check';
    const q = queue[i];
    qEl.innerHTML = '';
    qEl.classList.remove('enter'); void qEl.offsetWidth; qEl.classList.add('enter');
    view = RENDER[q.type](q, {
      ready: (ok) => { checkBtn.disabled = !ok; },
      submit: () => { if (!busy && !checkBtn.disabled) submit(view.evaluate()); },
      done: (r) => submit(r),
      hideCheck: () => { foot.hidden = true; },
    });
    qEl.prepend(el(`<h2 class="q-label">${q.isNew ? '<span class="new-badge">NEW WORD</span>' : ''}${LABEL[q.type]}</h2>`));
    qEl.appendChild(view.el);
    view.onShow && view.onShow();
    document.onkeydown = (e) => {
      if (/^[1-9]$/.test(e.key) && fb.hidden && e.target.tagName !== 'TEXTAREA') {
        const c = qEl.querySelectorAll('.choice')[+e.key - 1];
        if (c && !c.disabled) c.click();
        return;
      }
      if (e.key !== 'Enter') return;
      if (!fb.hidden) { e.preventDefault(); fb.querySelector('.continue')?.click(); }
      else if (!checkBtn.disabled && !foot.hidden && !(e.target.tagName === 'INPUT' && view.typing)) { e.preventDefault(); checkBtn.click(); }
    };
  }

  function submit(r) {
    if (busy) return;
    busy = true;
    const q = queue[i];
    const item = q.item;
    const isRetry = requeued.has(q);

    if (q.type === 'match') {
      if (!isRetry) firstTry++;
      sfx('correct');
      setTimeout(() => { i++; next(); }, 450);
      return;
    }

    if (r.skipped) {
      showSheet(q, r, 'skip');
      return;
    }
    if (r.selfCheck) {
      if (!isRetry) firstTry++;
      sfx('correct');
      showSheet(q, r, 'ok');
      return;
    }

    store.recordAnswer(item.id, r.correct, { fromReview: opts.mode === 'review' });
    if (r.correct) {
      if (!isRetry) firstTry++;
      sfx('correct'); vibrate(15);
      view.markCorrect && view.markCorrect();
    } else {
      mistakes++;
      wrongIds.add(item.id);
      sfx('wrong'); vibrate([40, 40, 40]);
      shake(qEl);
      view.markWrong && view.markWrong();
      if (!isRetry) { const copy = { ...q }; requeued.add(copy); queue.push(copy); }
      if (useHearts) {
        const left = store.loseHeart();
        const chip = root.querySelector('.hearts-chip');
        chip.querySelector('span').textContent = left;
        chip.classList.remove('lost'); void chip.offsetWidth; chip.classList.add('lost');
      }
    }
    showSheet(q, r, r.correct ? 'ok' : 'bad');
  }

  function showSheet(q, r, kind) {
    const it = q.item;
    const [lt, en] = kind === 'ok' ? pick(PRAISE) : kind === 'skip' ? ['Nieko tokio!', 'No problem – let\'s skip this one'] : ['Ne visai…', 'Not quite'];
    const showEnglishFirst = q.type === 'mc_lt_en' || q.type === 'build_lt_en';
    let extra = '';
    if (r.correct && r.accents) extra += `<p class="accent-note">✏️ Watch the accents: <b>${highlightLt(it.lithuanian)}</b></p>`;
    else if (r.correct && r.typo) extra += `<p class="accent-note">✏️ Small typo – it's spelled <b>${esc(it.lithuanian)}</b></p>`;
    if (!r.correct && r.userText) extra += `<p class="you-said">You answered: ${esc(r.userText)}</p>`;
    if (r.heard) extra += `<p class="you-said">I heard: “${esc(r.heard)}”</p>`;
    if (r.message) extra += `<p class="you-said">${esc(r.message)}</p>`;
    const tip = it.note ? `<p class="tip">💡 ${esc(it.note)}</p>` : '';
    fb.innerHTML = `
      <div class="fb-inner">
        <div class="fb-head">
          <div class="fb-stork">${storkSVG('mini')}</div>
          <div><div class="fb-title">${lt}</div><div class="fb-sub">${en}</div></div>
        </div>
        <div class="fb-answer">
          ${kind === 'ok' ? '' : '<div class="fb-label">Correct answer:</div>'}
          ${showEnglishFirst
            ? `<div class="fb-main">${esc(it.english)}</div><div class="fb-lt">${esc(it.lithuanian)} ${audioButtons(it.id)}</div>`
            : `<div class="fb-main lt">${esc(it.lithuanian)} ${audioButtons(it.id)}</div><div class="fb-en">${esc(it.english)}</div>`}
          ${stressLine(it)}
          ${extra}${tip}
        </div>
        <button class="btn big continue ${kind === 'bad' ? 'danger' : 'primary'}">Continue</button>
      </div>`;
    fb.className = 'feedback ' + kind;
    fb.hidden = false;
    foot.hidden = true;
    setMood(fb, kind === 'ok' ? 'happy' : kind === 'bad' ? 'sad' : null, 0);
    if (store.state().settings.autoplay) setTimeout(() => play(it.id), kind === 'ok' ? 350 : 500);
    const cont = fb.querySelector('.continue');
    cont.focus({ preventScroll: true });
    cont.onclick = () => {
      stop(); discardRecording();
      if (useHearts && store.hearts() <= 0) { cleanup(); opts.onOutOfHearts && opts.onOutOfHearts(); return; }
      i++; next();
    };
  }

  function finish() {
    bar.style.width = '100%';
    const result = { accuracy: original ? firstTry / original : 1, mistakes, wrongIds: [...wrongIds], ms: Date.now() - started, total: original };
    setTimeout(() => { cleanup(); opts.onFinish && opts.onFinish(result); }, 250);
  }

  next();
}

function highlightLt(s) {
  return esc(s).replace(/[ąčęėįšųūžĄČĘĖĮŠŲŪŽ]/g, (c) => `<mark>${c}</mark>`);
}

// --------------------------------------------------------------------------- renderers
function promptBubble(it, { lt = true, autoplay = true } = {}) {
  return `<div class="prompt">
    <div class="prompt-stork">${storkSVG('mini')}</div>
    <div class="bubble">
      ${lt ? `<div class="bubble-text lt">${esc(it.lithuanian)} ${audioButtons(it.id)}</div>${stressLine(it)}`
           : `<div class="bubble-text">${esc(it.english)}</div>`}
    </div></div>`;
}

function choiceList(choices, cls = '') {
  return `<div class="choices ${cls}">${choices.map((c, n) => `<button class="choice" data-v="${esc(c)}"><span class="kbd">${n + 1}</span><span>${esc(c)}</span></button>`).join('')}</div>`;
}

function wireChoices(root, api, q) {
  let sel = null;
  root.querySelectorAll('.choice').forEach((b) => {
    b.onclick = () => {
      root.querySelectorAll('.choice').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel'); sel = b.dataset.v; sfx('tap'); api.ready(true);
    };
  });
  return {
    value: () => sel,
    mark(ok) {
      root.querySelectorAll('.choice').forEach((b) => {
        b.disabled = true;
        if (clean(b.dataset.v) === clean(q.answer)) b.classList.add('right');
        else if (b.classList.contains('sel') && !ok) b.classList.add('wrong');
      });
    },
  };
}

function autoPlay(id, delay = 300) {
  if (store.state().settings.autoplay) setTimeout(() => play(id), delay);
}

const RENDER = {
  mc_lt_en(q, api) {
    const v = el(`<div>${promptBubble(q.item)}${choiceList(q.choices)}</div>`);
    const c = wireChoices(v, api, q);
    return { el: v, onShow: () => autoPlay(q.item.id),
      evaluate: () => ({ correct: clean(c.value()) === clean(q.answer), userText: c.value() }),
      markCorrect: () => c.mark(true), markWrong: () => c.mark(false) };
  },
  mc_en_lt(q, api) {
    const v = el(`<div>${promptBubble(q.item, { lt: false })}${choiceList(q.choices, 'lt')}</div>`);
    const c = wireChoices(v, api, q);
    return { el: v, evaluate: () => ({ correct: clean(c.value()) === clean(q.answer), userText: c.value() }),
      markCorrect: () => c.mark(true), markWrong: () => c.mark(false) };
  },
  listen_pick(q, api) {
    const v = el(`<div><div class="listen-box">${audioButtons(q.item.id, { big: true })}</div>${choiceList(q.choices, 'lt')}</div>`);
    const c = wireChoices(v, api, q);
    return { el: v, onShow: () => autoPlay(q.item.id),
      evaluate: () => ({ correct: clean(c.value()) === clean(q.answer), userText: c.value() }),
      markCorrect: () => c.mark(true), markWrong: () => c.mark(false) };
  },
  listen_type(q, api) {
    const v = el(`<div>
      <div class="listen-box">${audioButtons(q.item.id, { big: true })}</div>
      <textarea class="type-in" rows="2" lang="lt" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Type in Lithuanian…"></textarea>
      <div class="lt-keys">${LT_KEYS.map((k) => `<button class="key" data-k="${k}">${k}</button>`).join('')}</div>
      <p class="hint-small">No special letters on your keyboard? It's fine to type without them.</p>
    </div>`);
    const input = v.querySelector('.type-in');
    input.oninput = () => api.ready(input.value.trim().length > 0);
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); api.submit(); } };
    v.querySelectorAll('.key').forEach((k) => {
      k.onmousedown = (e) => e.preventDefault();
      k.onclick = () => {
        const s = input.selectionStart ?? input.value.length, e2 = input.selectionEnd ?? s;
        input.value = input.value.slice(0, s) + k.dataset.k + input.value.slice(e2);
        input.setSelectionRange(s + 1, s + 1); input.focus(); api.ready(true);
      };
    });
    return { el: v, typing: true, onShow: () => autoPlay(q.item.id),
      evaluate: () => { const r = checkTyped(input.value, q.answers); input.disabled = true; return { ...r, correct: r.ok, userText: input.value }; },
      markCorrect: () => input.classList.add('right'), markWrong: () => input.classList.add('wrong') };
  },
  build_en_lt(q, api) { return buildView(q, api, false); },
  listen_build(q, api) { return buildView(q, api, false, true); },
  build_lt_en(q, api) { return buildView(q, api, true); },
  fill(q, api) {
    const sentence = q.parts.map((w, n) => (n === q.blank ? '<span class="blank">&nbsp;</span>' : esc(w))).join(' ');
    const v = el(`<div>
      <div class="fill-sentence lt">${sentence}</div>
      <div class="fill-en">“${esc(q.item.english)}”</div>
      <div class="chips">${q.choices.map((c) => `<button class="chip" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    </div>`);
    const blank = v.querySelector('.blank');
    let sel = null;
    v.querySelectorAll('.chip').forEach((b) => (b.onclick = () => {
      v.querySelectorAll('.chip').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel'); sel = b.dataset.v; blank.textContent = sel; blank.classList.add('filled'); sfx('tap'); api.ready(true);
    }));
    return { el: v,
      evaluate: () => ({ correct: fold(sel) === fold(q.answer) && (clean(sel) === clean(q.answer) || !hasLtLetters(q.answer)), userText: sel }),
      markCorrect: () => blank.classList.add('right'),
      markWrong: () => { blank.classList.add('wrong'); } };
  },
  match(q, api) {
    api.hideCheck();
    const v = el(`<div class="match">
      <div class="col">${q.left.map((it) => `<button class="tile-m lt" data-id="${esc(it.id)}" data-side="l">${esc(it.lithuanian)}</button>`).join('')}</div>
      <div class="col">${q.right.map((it) => `<button class="tile-m" data-id="${esc(it.id)}" data-side="r">${esc(it.english)}</button>`).join('')}</div>
    </div>`);
    let selL = null, selR = null, left = q.items.length;
    const tryPair = () => {
      if (!selL || !selR) return;
      const a = selL, b = selR; selL = selR = null;
      if (a.dataset.id === b.dataset.id) {
        [a, b].forEach((x) => { x.classList.remove('sel'); x.classList.add('matched'); x.disabled = true; });
        sfx('match');
        if (--left === 0) setTimeout(() => api.done({ correct: true }), 350);
      } else {
        [a, b].forEach((x) => { x.classList.remove('sel'); x.classList.add('nope'); setTimeout(() => x.classList.remove('nope'), 500); });
        sfx('wrong'); shake(v); vibrate(30);
        store.recordAnswer(a.dataset.id, false);
      }
    };
    v.querySelectorAll('.tile-m').forEach((b) => (b.onclick = () => {
      if (b.dataset.side === 'l') {
        v.querySelectorAll('[data-side=l]').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel'); selL = b; play(b.dataset.id);
      } else {
        v.querySelectorAll('[data-side=r]').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel'); selR = b; sfx('tap');
      }
      tryPair();
    }));
    return { el: v, evaluate: () => ({ correct: true }) };
  },
  speak(q, api) {
    api.hideCheck();
    const it = q.item;
    const v = el(`<div class="speak">
      ${promptBubble(it)}
      <div class="speak-mic">
        <button class="mic-btn" aria-label="Tap and speak">${ICON.mic}</button>
        <p class="mic-status">Tap the microphone, then say it in Lithuanian</p>
      </div>
      <div class="speak-self" hidden>
        <p class="self-howto">🗣️ Listen, then say it out loud</p>
        <div class="rec-box" hidden>
          <button class="rec-btn" aria-label="Record yourself"><span class="rec-dot"></span><span class="rec-label">Record me</span></button>
          <div class="compare" hidden>
            <button class="cmp-btn mine">▶ My voice</button>
            <button class="cmp-btn native" data-play="${esc(it.id)}">🔊 Native</button>
            <button class="cmp-btn native" data-play="${esc(it.id)}" data-slow="1">🐢 Slow</button>
          </div>
          <p class="rec-hint">Record yourself, then play both and compare.</p>
        </div>
        <button class="btn primary big said-it">I said it! ✓</button>
      </div>
      <div class="speak-links">
        <button class="link-btn said-it-link" hidden>I said it right ✓</button>
        <button class="link-btn mode-switch"></button>
        <button class="link-btn skip-speak">Can't speak now</button>
      </div>
    </div>`);
    const mic = v.querySelector('.mic-btn'), status = v.querySelector('.mic-status');
    const micBox = v.querySelector('.speak-mic'), selfBox = v.querySelector('.speak-self');
    const switchBtn = v.querySelector('.mode-switch'), saidLink = v.querySelector('.said-it-link');
    let tries = 0, quickSilences = 0;
    const skip = (message) => { session && session.stop(); discardRecording(); api.done({ skipped: true, correct: false, message }); };
    const selfDone = () => { session && session.stop(); discardRecording(); api.done({ selfCheck: true, correct: true, message: 'Great – saying it out loud is the best practice!' }); };

    const setMode = (mode, remember) => {
      const self = mode === 'self' || !speechAvailable();
      if (remember) store.setSetting('speakMode', self ? 'self' : 'mic');
      micBox.hidden = self; selfBox.hidden = !self;
      saidLink.hidden = true;
      switchBtn.hidden = !speechAvailable();
      switchBtn.textContent = self ? '🎙️ Try the microphone' : 'Use self-check instead';
    };
    switchBtn.onclick = () => setMode(selfBox.hidden ? 'self' : 'mic', true);
    v.querySelector('.said-it').onclick = selfDone;

    // record & compare (self-check mode)
    const recBox = v.querySelector('.rec-box'), recBtn = v.querySelector('.rec-btn'), recLabel = v.querySelector('.rec-label');
    const compare = v.querySelector('.compare'), recHint = v.querySelector('.rec-hint');
    recBox.hidden = !recordingSupported();
    let session = null;
    recBtn.onclick = async () => {
      if (session) { session.stop(); return; }
      stop();
      try {
        session = await startRecording();
      } catch (e) {
        recBox.hidden = true;
        toast('Microphone access is off – you can still practise out loud 🗣️', 3200);
        return;
      }
      recBtn.classList.add('recording'); recLabel.textContent = 'Stop'; recHint.textContent = 'Recording… say it now (stops after 6 s)';
      const { size } = await session.stopped;
      session = null;
      recBtn.classList.remove('recording'); recLabel.textContent = 'Record again';
      if (!size) { recHint.textContent = 'Nothing was recorded – try again.'; return; }
      compare.hidden = false;
      recHint.textContent = 'Play both – do they sound alike? 🎧';
      await playRecording();
      setTimeout(() => play(it.id), 250);
    };
    v.querySelector('.cmp-btn.mine').onclick = () => { stop(); playRecording(); };
    saidLink.onclick = selfDone;
    v.querySelector('.skip-speak').onclick = () => skip('Skipped – no heart lost.');

    mic.onclick = async () => {
      if (mic.classList.contains('listening')) return;
      stop();
      await new Promise((r) => setTimeout(r, 200));   // let iOS release the audio session first
      mic.classList.add('listening'); status.textContent = 'Listening… speak now 🎙️';
      const r = await listen(it.lithuanian);
      mic.classList.remove('listening');
      if (r.status === 'ok') return api.done({ correct: true, heard: r.heard });
      if (r.status === 'fatal') {
        toast(r.message + ' Switched to self-check.', 3200);
        return setMode('self', false);
      }
      if (r.status === 'silence') {
        if (r.quick && ++quickSilences >= 2) {
          toast('The microphone doesn\'t seem to work here – switched to self-check 🗣️', 3600);
          return setMode('self', true);
        }
        status.textContent = 'I didn\'t hear anything – tap the mic and speak straight away.';
        return;
      }
      // heard something else
      tries++;
      shake(mic);
      saidLink.hidden = false;
      if (tries >= 3) return api.done({ skipped: true, correct: false, heard: r.heard, message: 'Speech recognition can be fussy – keep practising out loud!' });
      status.innerHTML = `I heard “${esc(r.heard)}” – try again (${3 - tries} left)`;
    };
    return { el: v, onShow: () => {
      setMode(store.state().settings.speakMode === 'self' ? 'self' : 'mic', false);
      autoPlay(it.id);
    }, evaluate: () => ({ correct: false }) };
  },
};

function buildView(q, api, toEnglish, listening = false) {
  const it = q.item;
  const prompt = listening
    ? `<div class="listen-box">${audioButtons(it.id, { big: true })}</div><div class="listen-meaning">“${esc(it.english)}”</div>`
    : toEnglish ? promptBubble(it) : promptBubble(it, { lt: false });
  const v = el(`<div class="build">
    ${prompt}
    <div class="answer-line" aria-label="Your answer"></div>
    <div class="bank ${toEnglish ? '' : 'lt'}">${q.tiles.map((t, n) => `<button class="tile" data-n="${n}">${esc(t)}</button>`).join('')}</div>
  </div>`);
  const line = v.querySelector('.answer-line'), bank = v.querySelector('.bank');
  const chosen = [];
  const refresh = () => {
    line.innerHTML = chosen.map((n) => `<button class="tile in" data-n="${n}">${esc(q.tiles[n])}</button>`).join('');
    bank.querySelectorAll('.tile').forEach((b) => b.classList.toggle('used', chosen.includes(+b.dataset.n)));
    line.querySelectorAll('.tile').forEach((b) => (b.onclick = () => { chosen.splice(chosen.indexOf(+b.dataset.n), 1); sfx('tap'); refresh(); }));
    api.ready(chosen.length > 0);
  };
  bank.querySelectorAll('.tile').forEach((b) => (b.onclick = () => {
    const n = +b.dataset.n;
    if (chosen.includes(n)) return;
    chosen.push(n);
    if (toEnglish) sfx('tap'); else playWord(q.tiles[n]);   // Lithuanian tiles say their word
    refresh();
  }));
  const text = () => chosen.map((n) => q.tiles[n]).join(' ');
  return { el: v, onShow: () => (toEnglish || listening) && autoPlay(it.id),
    evaluate: () => {
      v.querySelectorAll('.tile').forEach((b) => (b.disabled = true));
      const t = clean(text());
      return { correct: q.answers.some((a) => clean(a) === t), userText: text() };
    },
    markCorrect: () => line.classList.add('right'), markWrong: () => line.classList.add('wrong') };
}
