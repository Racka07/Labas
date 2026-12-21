// MISSION: a short role-play. The other person speaks (with audio), she picks or builds the reply.
import { play, playWord, stop, sfx } from './audio.js';
import { clean, esc, shuffle, words } from './text.js';
import * as store from './store.js';
import { storkSVG, setMood } from './mascot.js';
import { shake, vibrate } from './fx.js';
import { ICON, audioButtons } from './lesson.js';
import { tileWords } from './questions.js';

export const MAX_MISSION_MISTAKES = 2;

function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** opts: { level, onPass(result), onFail(result), onQuit() } */
export function runMission(opts) {
  const { level } = opts;
  const m = level.mission;
  const root = document.getElementById('session');
  root.innerHTML = `
    <div class="session-top">
      <button class="icon-btn quit" aria-label="Quit">${ICON.close}</button>
      <div class="progress"><div class="bar"></div></div>
      <div class="mistake-chip" aria-label="Mistakes"></div>
    </div>
    <div class="mission-body">
      <div class="mission-intro">
        <div class="mission-tag">MISSION</div>
        <h2>${esc(m.title)}</h2>
        <p>${esc(m.intro)}</p>
        <p class="small">Max ${MAX_MISSION_MISTAKES} mistakes · no hearts needed · tap 🔊 to replay, “EN” to peek at the translation</p>
      </div>
      <div class="chat" aria-live="polite"></div>
    </div>
    <div class="reply-area"></div>
    <div class="feedback" hidden></div>`;
  root.hidden = false;
  document.body.classList.add('in-session');

  const chat = root.querySelector('.chat');
  const body = root.querySelector('.mission-body');
  const area = root.querySelector('.reply-area');
  const fb = root.querySelector('.feedback');
  const bar = root.querySelector('.bar');
  const chip = root.querySelector('.mistake-chip');
  let mistakes = 0, t = 0, alive = true;
  const wrongIds = [];

  const drawMistakes = () => {
    chip.innerHTML = Array.from({ length: MAX_MISSION_MISTAKES + 1 }, (_, n) => `<span class="dot ${n < mistakes ? 'x' : ''}">${n < mistakes ? '✕' : ''}</span>`).join('');
  };
  drawMistakes();

  root.querySelector('.quit').onclick = () => {
    if (confirm('Leave the mission? You can retry any time – no hearts lost.')) { cleanup(); opts.onQuit && opts.onQuit(); }
  };
  function cleanup() { alive = false; stop(); root.hidden = true; root.innerHTML = ''; document.body.classList.remove('in-session'); }
  const scroll = () => requestAnimationFrame(() => body.scrollTo({ top: body.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));

  function themBubble(turn) {
    const who = turn.speaker || m.partner;
    const b = el(`<div class="msg them">
      <div class="avatar" title="${esc(who.name)}">${who.avatar}</div>
      <div class="msg-body">
        <div class="who">${esc(who.name)}</div>
        <div class="msg-text lt">${esc(turn.them.lithuanian)}</div>
        ${store.state().settings.stress ? `<div class="stress">${esc(turn.them.stressed || '')}</div>` : ''}
        <div class="msg-tools">${audioButtons(turn.them.id)}<button class="en-btn" aria-pressed="false">EN</button></div>
        <div class="msg-en" hidden>${esc(turn.them.english)}</div>
      </div></div>`);
    const en = b.querySelector('.en-btn');
    en.onclick = () => { const h = b.querySelector('.msg-en'); h.hidden = !h.hidden; en.setAttribute('aria-pressed', String(!h.hidden)); scroll(); };
    return b;
  }
  function meBubble(turn) {
    return el(`<div class="msg me"><div class="msg-body">
        <div class="msg-text lt">${esc(turn.reply.lithuanian)}</div>
        <div class="msg-en">${esc(turn.reply.english)}</div>
        <div class="msg-tools">${audioButtons(turn.reply.id)}</div>
      </div><div class="avatar me-av">${storkSVG('mini')}</div></div>`);
  }

  async function nextTurn() {
    if (!alive) return;
    bar.style.width = Math.max(3, Math.round((t / m.turns.length) * 100)) + '%';
    if (t >= m.turns.length) return finish();
    const turn = m.turns[t];
    const typing = el(`<div class="msg them typing"><div class="avatar">${(turn.speaker || m.partner).avatar}</div><div class="msg-body"><span class="dots"><i></i><i></i><i></i></span></div></div>`);
    chat.appendChild(typing); scroll();
    await wait(t === 0 ? 900 : 700);
    if (!alive) return;
    typing.replaceWith(themBubble(turn)); scroll();
    if (store.state().settings.autoplay) play(turn.them.id);
    renderReply(turn);
  }

  function renderReply(turn) {
    area.innerHTML = '';
    if (turn.type === 'build') {
      const tiles = shuffle([...tileWords(turn.reply.lithuanian), ...turn.options]);
      area.innerHTML = `
        <div class="reply-prompt">Reply: <b>“${esc(turn.hint || turn.reply.english)}”</b></div>
        <div class="answer-line"></div>
        <div class="bank lt">${tiles.map((w, n) => `<button class="tile" data-n="${n}">${esc(w.replace(/[.,!?]/g, ''))}</button>`).join('')}</div>
        <button class="btn primary big check" disabled>Check</button>`;
      const line = area.querySelector('.answer-line'), bank = area.querySelector('.bank'), check = area.querySelector('.check');
      const chosen = [];
      const refresh = () => {
        line.innerHTML = chosen.map((n) => `<button class="tile in" data-n="${n}">${esc(tiles[n].replace(/[.,!?]/g, ''))}</button>`).join('');
        bank.querySelectorAll('.tile').forEach((b) => b.classList.toggle('used', chosen.includes(+b.dataset.n)));
        line.querySelectorAll('.tile').forEach((b) => (b.onclick = () => { chosen.splice(chosen.indexOf(+b.dataset.n), 1); refresh(); }));
        check.disabled = !chosen.length;
      };
      bank.querySelectorAll('.tile').forEach((b) => (b.onclick = () => { const n = +b.dataset.n; if (!chosen.includes(n)) { chosen.push(n); playWord(tiles[n]); refresh(); } }));
      check.onclick = () => {
        const said = chosen.map((n) => tiles[n]).join(' ');
        answer(turn, clean(said) === clean(turn.reply.lithuanian), said);
      };
    } else {
      const opts2 = shuffle([turn.reply.lithuanian, ...turn.options]);
      area.innerHTML = `<div class="reply-prompt">Choose your reply:</div>
        <div class="choices lt">${opts2.map((o) => `<button class="choice" data-v="${esc(o)}"><span>${esc(o)}</span></button>`).join('')}</div>`;
      area.querySelectorAll('.choice').forEach((b) => (b.onclick = () => {
        area.querySelectorAll('.choice').forEach((x) => (x.disabled = true));
        const ok = clean(b.dataset.v) === clean(turn.reply.lithuanian);
        b.classList.add(ok ? 'right' : 'wrong');
        answer(turn, ok, b.dataset.v);
      }));
    }
    area.classList.remove('enter'); void area.offsetWidth; area.classList.add('enter');
    scroll();
  }

  async function answer(turn, ok, said) {
    store.recordAnswer(turn.reply.id, ok);
    if (ok) {
      sfx('correct'); vibrate(15);
      area.innerHTML = '';
      chat.appendChild(meBubble(turn)); scroll();
      await play(turn.reply.id);
      await wait(250);
      t++; nextTurn();
      return;
    }
    mistakes++; wrongIds.push(turn.reply.id);
    drawMistakes();
    chip.classList.remove('lost'); void chip.offsetWidth; chip.classList.add('lost');
    sfx('wrong'); vibrate([40, 40, 40]); shake(area);
    const failed = mistakes > MAX_MISSION_MISTAKES;
    fb.innerHTML = `<div class="fb-inner">
      <div class="fb-head"><div class="fb-stork">${storkSVG('mini')}</div>
        <div><div class="fb-title">Ne visai…</div><div class="fb-sub">${failed ? 'That was mistake number ' + mistakes + '.' : `Mistake ${mistakes} of ${MAX_MISSION_MISTAKES} allowed`}</div></div></div>
      <div class="fb-answer"><div class="fb-label">A good reply:</div>
        <div class="fb-main lt">${esc(turn.reply.lithuanian)} ${audioButtons(turn.reply.id)}</div>
        <div class="fb-en">${esc(turn.reply.english)}</div>
        ${said ? `<p class="you-said">You said: ${esc(said)}</p>` : ''}
      </div>
      <button class="btn big danger continue">${failed ? 'See result' : 'Continue'}</button></div>`;
    fb.className = 'feedback bad'; fb.hidden = false;
    setMood(fb, 'sad', 0);
    setTimeout(() => play(turn.reply.id), 400);
    fb.querySelector('.continue').onclick = () => {
      stop(); fb.hidden = true;
      if (failed) { cleanup(); opts.onFail && opts.onFail({ mistakes, wrongIds }); return; }
      area.innerHTML = '';
      chat.appendChild(meBubble(turn)); scroll();
      t++; setTimeout(nextTurn, 300);
    };
  }

  function finish() {
    bar.style.width = '100%';
    area.innerHTML = '';
    setTimeout(() => { cleanup(); opts.onPass && opts.onPass({ mistakes, wrongIds }); }, 700);
  }

  setTimeout(nextTurn, 400);
}
