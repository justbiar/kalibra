// Real screens of the demo site for the video, signed in as the pool's company (the operator wallet) and a test expert.
// Keys are read from ../.env and a local file, placed in a local headless profile, and never printed.
//   node shots2.mjs <expert-key-file> [only,names]
import { readFileSync, writeFileSync } from "node:fs";
import { launch } from "./cdp.mjs";

const DEMO = "https://kalibra-demo.selfbiar.workers.dev";
const env = readFileSync(new URL("../.env", import.meta.url), "utf8");
const company = "0x" + env.match(/^PRIVATE_KEY=\s*['"]?(?:0x)?([0-9a-fA-F]{64})/m)[1];
const expert = readFileSync(process.argv[2], "utf8").trim();
const only = process.argv[3]?.split(",");
const b = await launch({ width: 1600, height: 1000, port: 9335 });
await b.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1.2, mobile: false });
for (const domain of ["kalibra-demo.selfbiar.workers.dev", "kalibra.selfbiar.workers.dev"]) {
  await b.send("Network.setCookie", { name: "kalibra-lang", value: "tr", domain, path: "/" });
}
const MAIN = "https://kalibra.selfbiar.workers.dev";
await b.send("Page.addScriptToEvaluateOnNewDocument", {
  source: `try { const r = sessionStorage.getItem("role") || "company";
    localStorage.setItem("kalibra-demo-wallets", JSON.stringify({ company: "${company}", expert: "${expert}", role: r }));
    localStorage.setItem("kalibra-demo-bar", "folded"); } catch {}`,
});
const save = async (name) => {
  writeFileSync(new URL(`./shots/${name}.png`, import.meta.url), await b.shot());
  console.log(name);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const as = async (role, url, ms = 6000) => {
  await b.goto(`${DEMO}/`, 500);
  await b.eval(`sessionStorage.setItem("role", "${role}")`);
  await b.goto(url, ms);
};
const want = (n) => !only || only.includes(n);

if (want("ai")) {
  // The demo deployment has no AI key; the main site's assistant needs no wallet.
  await b.goto(`${MAIN}/company/new`, 5000);
  await b.click("Görüşmeyi başlat");
  await wait(1500);
  await b.type("form input, form textarea", "Türkçe müşteri destek cevaplarını değerlendirecek uzmanlar arıyorum. Cevaplar uzun, dikkatli okumak gerekiyor.");
  await wait(300);
  await b.eval(`document.querySelector("form button[type=submit]").click()`);
  await wait(30000);
  await save("ai");
}
if (want("form")) {
  await as("company", `${DEMO}/company/new`);
  await b.click("Formu aç");
  await wait(2000);
  await save("form");
  const scrollTo = (text, block = "start") => b.eval(`(() => { const el = [...document.querySelectorAll("h2")].find(e => e.textContent.includes(${JSON.stringify(text)})); el?.closest("div")?.scrollIntoView({block:"${block}"}); return !!el; })()`);
  await b.click("Devam");
  await wait(1500);
  console.log("mcp", await scrollTo("Claude ile MCP", "center"));
  await wait(800);
  await save("form-mcp");
  console.log("quiz", await scrollTo("Yetkinlik testi"));
  await wait(800);
  await save("form-quiz");
}
if (want("company")) {
  await as("company", `${DEMO}/company`, 9000);
  await save("company");
  await b.eval(`(() => { const row = [...document.querySelectorAll("div.rounded-2xl")].find(d => d.textContent.includes("#9 ")); row.scrollIntoView({block:"center"}); [...row.querySelectorAll("button")].find(x => x.textContent.includes("Cevapları indir")).click(); })()`);
  await wait(6000);
  await save("company-export");
}
if (want("expert")) {
  await as("expert", `${DEMO}/explore?pool=9`, 8000);
  await save("pool9-expert");
  await as("expert", `${DEMO}/work/9`, 9000);
  await wait(4000);
  await save("work");
}
if (want("profile")) {
  // Demo site: GitHub and ORCID links are simulated and labelled so on the page.
  await as("expert", `${DEMO}/profile`, 8000);
  for (const label of ["GitHub doğrula (demo)", "ORCID doğrula (demo)"]) {
    try { await b.click(label); await wait(5000); } catch { console.log("already linked:", label); }
  }
  await b.eval(`(() => { const h = [...document.querySelectorAll("h2, h3")].find(e => /GitHub|ORCID/.test(e.textContent)); h?.scrollIntoView({block:"center"}); return !!h; })()`);
  await wait(1200);
  await save("profile");
}
await b.close();
