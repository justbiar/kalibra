// Screenshots of the live demo site in Turkish, for the video.
import { writeFileSync } from "node:fs";
import { launch } from "./cdp.mjs";

const DEMO = "https://kalibra-demo.selfbiar.workers.dev";
const b = await launch({ width: 1600, height: 1000 });
await b.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1.2, mobile: false });
for (const host of ["kalibra-demo.selfbiar.workers.dev", "kalibra-l1.selfbiar.workers.dev"]) {
  await b.send("Network.setCookie", { name: "kalibra-lang", value: "tr", domain: host, path: "/" });
}
const pages = [
  ["landing", `${DEMO}/`],
  ["explore", `${DEMO}/explore`],
  ["pool9", `${DEMO}/explore?pool=9`],
  ["new", `${DEMO}/company/new`],
  ["deck", `${DEMO}/deck`],
  ["l1", "https://kalibra-l1.selfbiar.workers.dev/explore"],
];
for (const [name, url] of pages) {
  await b.goto(url, 6000);
  writeFileSync(new URL(`./shots/${name}.png`, import.meta.url), await b.shot());
  console.log(name);
}
await b.close();
