# Builds timeline.js for scenes.html from script.json and the narration timings in audio/.
# Scenes without audio yet get an estimate (15 characters per second) so the page can be previewed.
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
script = json.loads((ROOT / "script.json").read_text())
PAD_IN, PAD_OUT = 0.5, 0.6
t, scenes = 0.0, []
for s in script["scenes"]:
    lines = [sub for _, sub in s["lines"]]
    f = ROOT / "audio" / f"{s['id']}.json"
    if f.exists():
        a = json.loads(f.read_text())
        spans, end = a["spans"], a["end"]
    else:
        spans, pos = [], 0.0
        for l in lines:
            spans.append([pos, pos + len(l) / 15]); pos += len(l) / 15 + 0.35
        end = pos
    spans = [[x + PAD_IN, y + PAD_IN] for x, y in spans]
    dur = end + PAD_IN + PAD_OUT + (4.0 if s is script["scenes"][-1] else 0)
    scenes.append({"id": s["id"], "start": round(t, 3), "dur": round(dur, 3), "spans": spans, "lines": lines})
    t += dur
(ROOT / "timeline.js").write_text("window.TL = " + json.dumps({"scenes": scenes, "total": round(t, 3)}, ensure_ascii=False) + ";\n")
print(f"total {t:.1f}s", [f"{s['id']}={s['dur']:.1f}" for s in scenes])
