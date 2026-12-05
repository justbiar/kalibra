// Renders scenes.html frame by frame into frames/ (JPEG), or a few stills with --stills.
//   node render.mjs --stills 3,12,40     node render.mjs [fps]
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { launch } from "./cdp.mjs";

const url = new URL("./scenes.html", import.meta.url).href;
const tl = JSON.parse(readFileSync(new URL("./timeline.js", import.meta.url), "utf8").replace(/^window\.TL = /, "").replace(/;\s*$/, ""));
const b = await launch({ width: 1920, height: 1080, port: 9334 });
await b.goto(url, 2500);
await b.eval("document.fonts.ready.then(() => true)");
await b.eval(`Promise.all([...document.images].map(i => i.complete ? 1 : new Promise(r => i.onload = r)))`);

const arg = process.argv[2];
if (arg === "--stills") {
  mkdirSync(new URL("./stills/", import.meta.url), { recursive: true });
  for (const t of process.argv[3].split(",").map(Number)) {
    await b.eval(`render(${t})`);
    writeFileSync(new URL(`./stills/t${String(t).padStart(5, "0")}.jpg`, import.meta.url), await b.shot("jpeg", 85));
  }
} else {
  const fps = Number(arg) || 30;
  const dir = new URL("./frames/", import.meta.url);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const n = Math.ceil(tl.total * fps);
  const started = Date.now();
  for (let i = 0; i < n; i++) {
    await b.eval(`render(${i / fps})`);
    writeFileSync(new URL(`./frames/f${String(i).padStart(5, "0")}.jpg`, import.meta.url), await b.shot("jpeg", 92));
    if (i % 300 === 0) console.log(`${i}/${n} ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }
  console.log(`done ${n} frames`);
}
await b.close();
