# Labas! 🇱🇹

A friendly, Duolingo-style web app for learning Lithuanian from zero. Made for an English speaker who's a total beginner.

> ⚠️ **NEEDS NATIVE CHECK.** All Lithuanian content in `data/content.json` (translations, stress marks, notes, grammar tips and mission dialogues) is a first draft. A native speaker should check it before relying on it. The stress marks especially are a best-effort pronunciation hint.

- Plain HTML/CSS/JS, no build step. Runs on GitHub Pages.
- Mobile-first (iPhone), installable as an app (PWA), works offline.
- **10 levels**, each one a real-life situation. Every level has 5 lessons (about 10 questions each), then a **MISSION**: a role-play conversation. Pass it with no more than 2 mistakes to LEVEL UP. You get a badge and the next level unlocks.
- Gandras the stork 🐦 (Lithuania's national bird) reacts to right and wrong answers.
- Streak, XP, adjustable daily goal, 5 hearts (one comes back every 30 minutes), confetti and sounds, and a shake on wrong answers. Respects `prefers-reduced-motion`.
- Mistakes review with spaced repetition (1 → 3 → 7 days), plus a stats page (streak, XP, words learned, weakest words, badges).
- 7 question types: multiple choice, build the sentence (EN→LT and LT→EN), listen & pick, listen & build (sentences: hear it, see the English meaning, rebuild it from Lithuanian tiles) or listen & type (single words), match pairs, fill the blank, and speak it (microphone or record-and-compare).
- Lithuanian word tiles say their word when tapped (one MP3 per word in `audio/w/`).
- Real Lithuanian neural-voice audio for every phrase, with a 🐢 0.75× slow button.

| Level | Situation |
|---|---|
| 1 | First words: hello, bye, yes/no, please, thank you, 0–10 |
| 2 | Café: coffee & cake, prices, paying, numbers to 100 |
| 3 | Introduce yourself: name, where you're from, job, languages |
| 4 | Meeting the family: polite greetings, compliments, "it's delicious!", the dinner table |
| 5 | Shop & market: food, quantities, sizes, colours, "how much is it?" |
| 6 | Getting around: places, directions, bus/taxi, train tickets |
| 7 | Restaurant: cepelinai, kibinai, šaltibarščiai, ordering, the bill |
| 8 | Small talk: weather, days, time, weekend plans |
| 9 | Love & feelings: sweet words, feelings, texting |
| 10 | Christmas & traditions: Kūčios, wishes, gifts, toasts |

## Files

```
index.html               app shell
css/style.css            all styles (flag colours in :root)
js/app.js                screens: map, review, stats, settings, results, level up
js/lesson.js             lesson runner + all question types + feedback
js/mission.js            mission (role-play) runner
js/questions.js          builds the ~10 questions for each lesson / review
js/store.js              progress in localStorage, XP, streak, hearts, spaced repetition
js/audio.js              MP3 playback (normal + 0.75×), sound effects
js/speech.js             speaking practice (Web Speech API, lt-LT)
js/mascot.js             the stork SVG
js/fx.js                 confetti, shake, toast
data/content.json        ALL lessons, missions and grammar tips. Edit this file.
audio/<id>.mp3           one MP3 per phrase (generated)
audio/w/<word>.mp3       one MP3 per single word, for word tiles (generated)
audio/words.json         list of word files (generated, used by the offline cache)
scripts/make_audio.py    generates the MP3s
sw.js                    service worker (offline + audio cache)
manifest.webmanifest     PWA manifest
icons/                   app icons
```

## Editing content (`data/content.json`)

Each level looks like this (shortened):

```jsonc
{
  "id": 2, "title": "Café", "situation": "…", "icon": "☕", "color": "#006A44",
  "badge": { "name": "Café Regular", "emoji": "☕" },
  "grammar": { "title": "…", "sections": [ { "h": "Heading", "p": "Text", "examples": [["kava", "coffee"]] } ] },
  "lessons": [
    { "id": "L2-1", "title": "In the café", "items": [
      { "id": "l2-kava", "lithuanian": "kava", "english": "coffee", "stressed": "kavà",
        "note": "optional tip shown after answering", "alt": ["optional other accepted English answers"] }
    ] }
  ],
  "mission": {
    "id": "M2", "title": "Coffee & cake", "intro": "…", "partner": { "name": "Barista", "avatar": "🧑‍🍳" },
    "turns": [
      { "them":  { "id": "m2-1a-…", "lithuanian": "Su pienu?", "english": "With milk?", "stressed": "…" },
        "reply": { "id": "m2-1b-…", "lithuanian": "Taip, su pienu.", "english": "Yes, with milk.", "stressed": "…" },
        "type": "choose",                     // "choose" = pick from 3, "build" = word tiles
        "options": ["Dvidešimt.", "Labanakt!"], // wrong replies (choose) or extra distractor words (build)
        "hint": "Yes, with milk.",            // optional, shown for "build"
        "speaker": { "name": "His dad", "avatar": "👨‍🦳" } }  // optional, overrides partner for this line
    ]
  }
}
```

### Add a phrase

1. Add an item to a lesson's `items`. Give it a **unique `id`**. Use only lowercase letters, digits and `-`, because the id is also the audio file name. The convention is `l<level>-<words-without-accents>`, e.g. `l4-labai-skanu`.
2. Fill in `lithuanian`, `english` and `stressed`. `note` and `alt` are optional.
3. Generate its audio (next section).
4. Bump `VERSION` in `sw.js` (e.g. `labas-v1` → `labas-v2`) so installed phones fetch the new content.

Tips:
- Lessons work best with 5 to 7 items, mixing single words and short phrases. Phrases of 2 or more words feed the "build the sentence" and "fill the blank" questions.
- Words that are capitalised in the middle of a sentence (Lietuva, Kalėdų, I'm…) are treated as proper nouns and keep their capital letter on word tiles.
- To personalise: level 3 uses the name **Ema** and **England / London** as placeholders. Change them to her real name and home town, then re-generate those audio files with `--only <id> …`.
- Several phrases use feminine forms (`studentė`, `laiminga`, `pavargusi`, `soti`) because she is the speaker. Phrases said *to him* use masculine forms (`nuostabus`, `gražus`).

## Audio: `scripts/make_audio.py`

The script uses [edge-tts](https://github.com/rany2/edge-tts) with the Lithuanian neural voice `lt-LT-OnaNeural`, falling back to `lt-LT-LeonasNeural`. It finds **every** object in `content.json` that has an `id` and a `lithuanian` field (lesson items and mission lines) and writes `audio/<id>.mp3`. It also makes one MP3 per individual word in `audio/w/` (for the tappable word tiles) and lists them in `audio/words.json`. Files that already exist are skipped.

```bash
pip install edge-tts
python3 scripts/make_audio.py                     # create missing MP3s only
python3 scripts/make_audio.py --only l1-labas     # re-create specific ids (e.g. after fixing the text)
python3 scripts/make_audio.py --force             # re-create everything
python3 scripts/make_audio.py --prune             # also delete MP3s whose id no longer exists
python3 scripts/make_audio.py --rate=-15%         # speak a bit slower
```

If you change the Lithuanian text of an existing item, re-create its audio with `--only <id>`. Otherwise the old recording is kept.

If an MP3 is missing, the app falls back to the device's own Lithuanian voice, if it has one.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. It must be served over http(s), not opened as a file.

## Deploy to GitHub Pages

1. Push to GitHub (this repo).
2. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, Branch: `main`, folder `/ (root)`, then **Save**.
3. After a minute the app is live at **https://racka07.github.io/Labas/**.
4. On her iPhone: open that link in **Safari → Share → Add to Home Screen**. It opens full-screen like an app. The first launch downloads all lessons and audio (~8 MB), and after that it works offline.

After an update: bump `VERSION` in `sw.js` and push. Installed apps check for updates whenever they're opened or brought back to the front, download the new version in the background and reload themselves (never in the middle of a lesson). GitHub Pages can take up to ~10 minutes to serve new files.

## Speaking practice

"Say it out loud" questions use the browser's speech recognition with `lang = "lt-LT"`. The answer is compared ignoring case, punctuation and accents, and close matches are accepted. Silence never counts as wrong. If speech recognition isn't supported, the mic is denied, or it keeps giving up instantly (common on iPhone, which may not recognise Lithuanian), the app switches to **self-check**: listen, **record yourself and play it back next to the native audio**, then tap "I said it!". No heart is ever lost on speaking. Speaking questions can also be turned off in Settings. On iPhone this works best in Safari itself, because some iOS versions block the microphone for Home Screen apps.

## Progress & backup

Progress is saved in `localStorage` on the device. In **Settings → Backup**, "Copy progress" copies a code (keep it in Notes). "Restore from code" loads it on another device or after reinstalling.

## Game rules (quick reference)

- Lesson: +10 XP, +5 for a perfect lesson. Practice / review: +5 XP and +1 ❤️. Mission: +20 XP.
- Hearts: 5 max. You lose one per mistake in lessons only. They refill 1 every 30 minutes. Practice, review and missions never cost hearts.
- Streak: any XP earned on a day counts.
- Review: a wrong answer puts the word in review (due now). Each correct review pushes it to 1 day, then 3, then 7, and then it's mastered.
- Missions: no more than 2 mistakes allowed. Retrying is free.
