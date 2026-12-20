// Gandras the stork 🇱🇹 – Lithuania's national bird – drawn in SVG.
// Moods: idle (default), 'happy', 'sad', 'wave'. Animations live in CSS.

export function storkSVG(extraClass = '') {
  return `
<svg class="stork ${extraClass}" viewBox="0 0 140 160" role="img" aria-label="Gandras the stork">
  <ellipse class="s-shadow" cx="70" cy="152" rx="30" ry="4.5" fill="#000" opacity=".08"/>
  <g class="s-all">
    <g class="s-legs" stroke="#EF5A2A" stroke-width="4.2" stroke-linecap="round" fill="none">
      <path d="M60 114 L57 131 L60 149"/>
      <path d="M74 114 L76 131 L80 149"/>
      <path d="M60 149 L52 150 M60 149 L66 151"/>
      <path d="M80 149 L72 150 M80 149 L87 151"/>
    </g>
    <g class="s-bodyg">
      <path d="M33 90 Q14 94 6 108 Q22 108 36 103 Z" fill="#1F2A37"/>
      <ellipse cx="62" cy="97" rx="34" ry="23" fill="#fff" stroke="#E6DFCF" stroke-width="2"/>
      <g class="s-wing">
        <path d="M34 90 Q60 76 90 92 Q80 114 52 113 Q36 108 34 90 Z" fill="#fff" stroke="#E6DFCF" stroke-width="2"/>
        <path d="M34 90 Q36 106 50 113 Q42 104 46 96 Q40 96 34 90 Z" fill="#1F2A37"/>
        <path d="M46 96 Q44 106 52 113 Q54 104 58 100 Z" fill="#1F2A37" opacity=".9"/>
      </g>
    </g>
    <g class="s-headg">
      <path d="M80 86 C 87 70, 83 56, 89 42" stroke="#E6DFCF" stroke-width="18" stroke-linecap="round" fill="none"/>
      <path d="M80 86 C 87 70, 83 56, 89 42" stroke="#fff" stroke-width="14" stroke-linecap="round" fill="none"/>
      <circle cx="79" cy="85" r="8" fill="#fff"/>
      <g class="s-scarf">
        <path d="M72 70 Q84 76 96 66" stroke="#FDB913" stroke-width="4.5" fill="none" stroke-linecap="round"/>
        <path d="M72.5 74.5 Q84 80.5 96.5 70.5" stroke="#006A44" stroke-width="4.5" fill="none" stroke-linecap="round"/>
        <path d="M73 79 Q84 85 97 75" stroke="#C1272D" stroke-width="4.5" fill="none" stroke-linecap="round"/>
        <path class="s-scarf-tail" d="M75 76 L68 92 L74 93 L79 79 Z" fill="#C1272D"/>
        <path class="s-scarf-tail" d="M75 76 L70 88 L73 88.5 L77 78 Z" fill="#006A44"/>
      </g>
      <circle cx="90" cy="36" r="15.5" fill="#fff" stroke="#E6DFCF" stroke-width="2"/>
      <g class="s-beak">
        <path d="M102.5 31.5 L134 40 L103.5 40.5 Z" fill="#F26B3A"/>
        <path class="s-jaw" d="M103.5 40 L130 41 L102.5 45.5 Z" fill="#DE4E26"/>
      </g>
      <ellipse cx="93" cy="42" rx="3.6" ry="2.1" fill="#FF8FA0" opacity=".6"/>
      <g class="s-eye">
        <circle cx="95" cy="32" r="3.5" fill="#1F2A37"/>
        <circle cx="96.3" cy="30.7" r="1.15" fill="#fff"/>
      </g>
      <path class="s-eye-happy" d="M91 33.5 Q95 27.5 99 33.5" stroke="#1F2A37" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <path class="s-brow" d="M90 25.5 Q95 24 99.5 26.5" stroke="#1F2A37" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path class="s-tear" d="M96 38 Q93.5 43 96 45 Q98.5 43 96 38 Z" fill="#5AB4F0"/>
    </g>
  </g>
</svg>`;
}

let moodTimer;
export function setMood(el, mood, ms = 1400) {
  if (!el) return;
  const svg = el.classList && el.classList.contains('stork') ? el : el.querySelector('.stork');
  if (!svg) return;
  clearTimeout(moodTimer);
  svg.classList.remove('happy', 'sad', 'wave');
  void svg.getBoundingClientRect(); // restart animation
  if (mood) svg.classList.add(mood);
  if (mood && ms) moodTimer = setTimeout(() => svg.classList.remove(mood), ms);
}
