#!/usr/bin/env python3
"""Generate an MP3 for every Lithuanian word/phrase in data/content.json.

Every JSON object that has both an "id" and a "lithuanian" field gets
audio/<id>.mp3 (lesson items AND mission dialogue lines). Files that already
exist are skipped, so re-running only creates audio for new phrases.

    pip install edge-tts
    python3 scripts/make_audio.py            # create missing files
    python3 scripts/make_audio.py --force    # re-create everything
    python3 scripts/make_audio.py --only l1-labas l1-sveiki   # re-create some ids

Uses the Microsoft Edge neural voice "lt-LT-OnaNeural" and falls back to
"lt-LT-LeonasNeural" if Ona fails.
"""
import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

try:
    import edge_tts
except ImportError:
    sys.exit("edge-tts is not installed. Run:  pip install edge-tts")

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "data" / "content.json"
AUDIO_DIR = ROOT / "audio"
VOICES = ["lt-LT-OnaNeural", "lt-LT-LeonasNeural"]


def collect(node, out):
    """Walk the JSON tree and collect {id: lithuanian} pairs."""
    if isinstance(node, dict):
        if "id" in node and "lithuanian" in node:
            text = node["lithuanian"].replace("…", "").strip()
            if node["id"] in out and out[node["id"]] != text:
                print(f"WARNING: duplicate id {node['id']!r} with different text", file=sys.stderr)
            out[node["id"]] = text
        for k, v in node.items():
            if k != "meta":
                collect(v, out)
    elif isinstance(node, list):
        for v in node:
            collect(v, out)
    return out


async def synth(text, path, rate, proxy):
    last_err = None
    for voice in VOICES:
        for attempt in range(3):
            try:
                tmp = path.with_suffix(".part")
                comm = edge_tts.Communicate(text, voice, rate=rate, proxy=proxy)
                await comm.save(str(tmp))
                if tmp.stat().st_size < 500:
                    raise RuntimeError("audio file suspiciously small")
                tmp.replace(path)
                return voice
            except Exception as e:  # network hiccups, voice unavailable…
                last_err = e
                await asyncio.sleep(1 + attempt)
    raise RuntimeError(f"all voices failed: {last_err}")


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--force", action="store_true", help="re-create files that already exist")
    ap.add_argument("--only", nargs="*", help="only these ids (always re-created)")
    ap.add_argument("--rate", default="-5%", help="speaking rate, e.g. -10%% (default -5%%)")
    ap.add_argument("--jobs", type=int, default=4, help="parallel downloads (default 4)")
    ap.add_argument("--prune", action="store_true", help="delete MP3s whose id is no longer in content.json")
    args = ap.parse_args()

    data = json.loads(CONTENT.read_text(encoding="utf-8"))
    phrases = collect(data, {})
    bad = [i for i in phrases if not all(c.isalnum() or c in "-_" for c in i)]
    if bad:
        sys.exit(f"ids may only use letters, digits, - and _: {bad}")
    AUDIO_DIR.mkdir(exist_ok=True)
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy") or None

    if args.only:
        todo = {i: phrases[i] for i in args.only if i in phrases}
        missing = set(args.only) - set(todo)
        if missing:
            print("Unknown ids:", ", ".join(sorted(missing)))
    else:
        todo = {i: t for i, t in phrases.items() if args.force or not (AUDIO_DIR / f"{i}.mp3").exists()}

    print(f"{len(phrases)} phrases in content.json, {len(todo)} to generate.")
    sem = asyncio.Semaphore(args.jobs)
    failed, done = [], 0

    async def one(pid, text):
        nonlocal done
        async with sem:
            try:
                voice = await synth(text, AUDIO_DIR / f"{pid}.mp3", args.rate, proxy)
                done += 1
                tag = "" if voice == VOICES[0] else f"  ({voice})"
                print(f"[{done}/{len(todo)}] {pid}: {text}{tag}")
            except Exception as e:
                failed.append(pid)
                print(f"FAILED {pid}: {e}", file=sys.stderr)

    await asyncio.gather(*(one(p, t) for p, t in todo.items()))

    if args.prune:
        for f in AUDIO_DIR.glob("*.mp3"):
            if f.stem not in phrases:
                f.unlink()
                print("pruned", f.name)

    if failed:
        sys.exit(f"{len(failed)} failed: {', '.join(failed)}")
    print("Done.")


if __name__ == "__main__":
    asyncio.run(main())
