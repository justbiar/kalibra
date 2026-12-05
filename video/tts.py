# Generates one narration clip per scene with ElevenLabs and saves character timings for subtitles.
# Reads ELEVENLABS_API_KEY from ../.env and never prints it.
#   python3 video/tts.py [scene-id ...]
import base64, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
env = (ROOT.parent / ".env").read_text()
KEY = re.search(r"^ELEVENLABS_API_KEY=\s*['\"]?([^'\"\s]+)", env, re.M).group(1)
script = json.loads((ROOT / "script.json").read_text())

# How the Turkish voice should say English terms. Subtitles keep the original spelling.
SAY = [
    ("Avalanche", "Avalanş"), ("C-Chain'de", "Si Çeyn'de"), ("L1'de", "El Van'da"), ("Fuji", "Fuci"),
    ("USDC'yi", "Yu Es Di Si'yi"), ("USDC'sini", "Yu Es Di Si'sini"), ("USDC", "Yu Es Di Si"),
    ("ICTT", "Ay Si Ti Ti"), ("MCP", "Em Si Pi"), ("Claude", "Klod"), ("Merkle", "Mörkıl"),
    ("escrow'a", "eskrova"), ("stake'i", "steyki"), ("stake eder", "steyk eder"), ("KALI", "Kali"),
    ("Kalibra AI", "Kalibra Ey Ay"), ("Gas'ı", "Gazı"), ("Circle", "Sörkıl"),
]

def spoken(t: str) -> str:
    for a, b in SAY:
        t = t.replace(a, b)
    return t

want = set(sys.argv[1:])
for scene in script["scenes"]:
    if want and scene["id"] not in want:
        continue
    parts = [spoken(tr) for tr, _ in scene["lines"]]
    text = " ".join(parts)
    body = json.dumps({
        "text": text,
        "model_id": script["model"],
        "voice_settings": {"stability": 0.5, "similarity_boost": 0.8, "style": 0.15, "use_speaker_boost": True},
    }).encode()
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{script['voice']}/with-timestamps?output_format=mp3_44100_128"
    cfg = f'header = "xi-api-key: {KEY}"\nheader = "content-type: application/json"\n'
    (ROOT / "audio" / "body.json").write_bytes(body)
    out = subprocess.run(["curl", "-sS", "--fail-with-body", "--config", "-", "--data-binary", f"@{ROOT / 'audio' / 'body.json'}", url],
                         input=cfg.encode(), capture_output=True, timeout=180)
    if out.returncode != 0:
        sys.exit(f"{scene['id']}: {out.stdout[:300]!r} {out.stderr[:300]!r}")
    res = json.loads(out.stdout)
    (ROOT / "audio" / f"{scene['id']}.mp3").write_bytes(base64.b64decode(res["audio_base64"]))
    al = res["alignment"]
    # Start and end time of each line, from the character timings.
    spans, pos = [], 0
    for p in parts:
        a, b = pos, pos + len(p) - 1
        spans.append([al["character_start_times_seconds"][a], al["character_end_times_seconds"][b]])
        pos += len(p) + 1
    (ROOT / "audio" / f"{scene['id']}.json").write_text(json.dumps({"spans": spans, "end": al["character_end_times_seconds"][-1]}))
    print(scene["id"], f"{len(text)} chars", f"{spans[-1][1]:.1f}s")
