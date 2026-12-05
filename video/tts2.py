# Narration in one ElevenLabs request, so tone and loudness stay the same from start to end.
# Character timestamps split it into per-scene clips and give each subtitle line its exact span.
# Reads ELEVENLABS_API_KEY from ../.env and never prints it.
#   python3 video/tts2.py            generate, then cut
#   python3 video/tts2.py --cut      cut again from the saved take
import base64, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / "audio"
AUDIO.mkdir(exist_ok=True)
#   python3 video/tts2.py --only s2-problem,s7-payout   only those scenes, in their own take
ONLY = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None
TAKE = AUDIO / ("take-part.json" if ONLY else "take.json")
script = json.loads((ROOT / "script.json").read_text())
if ONLY:
    script["scenes"] = [s for s in script["scenes"] if s["id"] in ONLY]
sys.path.insert(0, str(ROOT))
from tts_say import spoken  # noqa: E402

# Audio tags such as [excited] make single lines jump in volume; the full take reads better without them.
def clean(t: str) -> str:
    return re.sub(r"\[[^\]]*\]\s*", "", t)

# The text sent, and where each line sits in it.
text, where = "", []
for si, scene in enumerate(script["scenes"]):
    if si:
        text += "\n\n"
    for li, (say, _) in enumerate(scene["lines"]):
        if li:
            text += " "
        s = spoken(clean(say))
        where.append((si, li, len(text), len(text) + len(s)))
        text += s

if "--cut" not in sys.argv:
    key = re.search(r"^ELEVENLABS_API_KEY=\s*['\"]?([^'\"\s]+)", (ROOT.parent / ".env").read_text(), re.M).group(1)
    body = AUDIO / "body.json"
    body.write_text(json.dumps({"text": text, "model_id": script["model"], "language_code": "tr",
                                "voice_settings": {"stability": 0.5}}, ensure_ascii=False))
    cfg = f'header = "xi-api-key: {key}"\nheader = "content-type: application/json"\n'
    r = subprocess.run(["curl", "-sS", "--fail-with-body", "--config", "-", "--data-binary", f"@{body}", "-o", str(TAKE),
                        f"https://api.elevenlabs.io/v1/text-to-speech/{script['voice']}/with-timestamps?output_format=mp3_44100_128"],
                       input=cfg.encode(), capture_output=True, timeout=300)
    body.unlink()
    if r.returncode != 0:
        sys.exit(f"tts failed: {TAKE.read_text(errors='ignore')[:300] if TAKE.exists() else r.stderr.decode()[:300]}")

take = json.loads(TAKE.read_text())
(AUDIO / TAKE.with_suffix(".mp3").name).write_bytes(base64.b64decode(take["audio_base64"]))
al = take["alignment"]
chars, t0s, t1s = al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"]
assert "".join(chars) == text, "alignment does not match the text sent"

def span(a: int, b: int):
    idx = [i for i in range(a, b) if not chars[i].isspace()]
    return t0s[idx[0]], t1s[idx[-1]]

for si, scene in enumerate(script["scenes"]):
    lines = [span(a, b) for s, _, a, b in where if s == si]
    start = max(0.0, lines[0][0] - 0.06)
    end = lines[-1][1] + 0.25
    spans = [[round(a - start, 3), round(b - start, 3)] for a, b in lines]
    dur = end - start
    out = AUDIO / f"{scene['id']}.wav"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(TAKE.with_suffix(".mp3")),
                    "-af", f"aformat=sample_rates=44100:channel_layouts=stereo,afade=t=in:d=0.03,afade=t=out:st={dur - 0.12:.3f}:d=0.12",
                    str(out)], check=True)
    (AUDIO / f"{scene['id']}.json").write_text(json.dumps({"spans": spans, "end": round(dur, 3)}))
    print(scene["id"], f"{dur:.1f}s")
