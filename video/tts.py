# Narration with ElevenLabs: one request per line, joined per scene with short gaps, with exact line timings
# for the subtitles. Reads ELEVENLABS_API_KEY from ../.env and never prints it.
#   python3 video/tts.py [scene-id ...]
import json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / "audio"
AUDIO.mkdir(exist_ok=True)
KEY = re.search(r"^ELEVENLABS_API_KEY=\s*['\"]?([^'\"\s]+)", (ROOT.parent / ".env").read_text(), re.M).group(1)
script = json.loads((ROOT / "script.json").read_text())
GAP = 0.22  # seconds between lines

# How the voice should say English terms and abbreviations. Subtitles keep the original spelling.
SAY = [
    ("Kalibra AI", "Kalibra Eyay"), ("Scale AI'ın", "Skeyl Eyay'ın"), ("AI ", "Eyay "),
    ("Outlier'ın", "Autlayır'ın"), ("Mercor'un", "Mörkor'un"), ("Claude'u", "Klod'u"), ("MCP", "Em Si Pi"),
    ("Avalanche'a", "Avalanş'a"), ("Avalanche", "Avalanş"), ("C-Chain'de", "Si Çeyn'de"), ("L1'inde", "El Van'ında"),
    ("Fuji", "Fuci"), ("USDC'sini", "Yu Es Di Si'sini"), ("USDC", "Yu Es Di Si"), ("Circle", "Sörkıl"),
    ("escrow'a", "eskrova"), ("stake'i", "steyki"), ("stake eder", "steyk eder"), ("Merkle", "Mörkıl"),
    ("KALI", "Kali"), ("gas'ı", "gazı"),
]

def spoken(t: str) -> str:
    for a, b in SAY:
        t = t.replace(a, b)
    return t

def duration(p: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)], capture_output=True, text=True)
    return float(out.stdout.strip())

def tts(text: str, out: Path):
    body = AUDIO / "body.json"
    body.write_text(json.dumps({"text": text, "model_id": script["model"], "language_code": "tr", "voice_settings": {"stability": 0.5}}, ensure_ascii=False))
    cfg = f'header = "xi-api-key: {KEY}"\nheader = "content-type: application/json"\n'
    r = subprocess.run(["curl", "-sS", "--fail-with-body", "--config", "-", "--data-binary", f"@{body}", "-o", str(out),
                        f"https://api.elevenlabs.io/v1/text-to-speech/{script['voice']}?output_format=mp3_44100_128"],
                       input=cfg.encode(), capture_output=True, timeout=180)
    body.unlink()
    if r.returncode != 0:
        sys.exit(f"tts failed: {out.read_text(errors='ignore')[:300] if out.exists() else r.stderr.decode()[:300]}")

want = set(sys.argv[1:])
for scene in script["scenes"]:
    if want and scene["id"] not in want:
        continue
    parts, spans, t = [], [], 0.0
    for i, (say, _) in enumerate(scene["lines"]):
        p = AUDIO / f"{scene['id']}-{i}.mp3"
        tts(spoken(say), p)
        d = duration(p)
        spans.append([round(t, 3), round(t + d, 3)])
        parts.append(p)
        t += d + GAP
    # Join the lines with silence between them into one clip per scene.
    ins, f = [], []
    for i, p in enumerate(parts):
        ins += ["-i", str(p)]
        pad = f",apad=pad_dur={GAP}" if i < len(parts) - 1 else ""
        f.append(f"[{i}]aformat=sample_rates=44100:channel_layouts=stereo{pad}[a{i}]")
    f.append("".join(f"[a{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1[out]")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *ins, "-filter_complex", ";".join(f), "-map", "[out]", str(AUDIO / f"{scene['id']}.wav")], check=True)
    end = duration(AUDIO / f"{scene['id']}.wav")
    (AUDIO / f"{scene['id']}.json").write_text(json.dumps({"spans": spans, "end": end}))
    print(scene["id"], f"{end:.1f}s")
