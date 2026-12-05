# Lays the scene clips on the timeline into narration.wav: each clip starts 0.5 s into its scene,
# levelled per scene, with a light compressor and one loudness pass over the whole track so nothing jumps.
#   python3 video/mix.py
import json, re, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
s = (ROOT / "timeline.js").read_text()
tl = json.loads(s[s.index("{"): s.rindex("}") + 1])
def lufs(p: Path) -> float:
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(p), "-af", "ebur128", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])

ins, f = [], []
for i, c in enumerate(tl["scenes"]):
    clip = ROOT / "audio" / f"{c['id']}.wav"
    gain = -21.0 - lufs(clip)  # every scene at the same level before the shared pass
    ins += ["-i", str(clip)]
    f.append(f"[{i}]aformat=sample_rates=44100:channel_layouts=stereo,volume={gain:.2f}dB,adelay=500|500,apad,atrim=0:{c['dur']}[a{i}]")
n = len(tl["scenes"])
f.append("".join(f"[a{i}]" for i in range(n)) + f"concat=n={n}:v=0:a=1,"
         "acompressor=threshold=0.1:ratio=2:attack=20:release=250,loudnorm=I=-16:TP=-1.5:LRA=7[out]")
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *ins, "-filter_complex", ";".join(f), "-map", "[out]",
                "-ar", "44100", str(ROOT / "narration.wav")], check=True)
print(f"{sum(c['dur'] for c in tl['scenes']):.1f}s")
