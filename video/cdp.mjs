// Minimal Chrome DevTools Protocol driver: no packages, Node 22's fetch and WebSocket only.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export async function launch({ width = 1920, height = 1080, port = 9333, profile } = {}) {
  profile ??= mkdtempSync(join(process.env.TMPDIR || tmpdir(), "kalibra-video-"));
  const proc = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    "--hide-scrollbars", "--disable-gpu", "--mute-audio", `--window-size=${width},${height}`, "about:blank",
  ], { stdio: "ignore" });
  let targets;
  for (let i = 0; i < 50; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      if (targets.some((t) => t.type === "page")) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  const page = targets.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    } else if (m.method) listeners.forEach((f) => f(m));
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const n = ++id;
      pending.set(n, { res, rej });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

  const api = {
    send,
    async goto(url, settleMs = 4000) {
      const loaded = new Promise((r) => {
        const f = (m) => m.method === "Page.loadEventFired" && (listeners.splice(listeners.indexOf(f), 1), r());
        listeners.push(f);
      });
      await send("Page.navigate", { url });
      await loaded;
      await new Promise((r) => setTimeout(r, settleMs));
    },
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    },
    /** Clicks the first visible button or link whose text contains `text`. */
    async click(text) {
      const ok = await api.eval(`(() => { const el = [...document.querySelectorAll("button, a")].find(e => e.offsetParent && e.textContent.includes(${JSON.stringify(text)})); if (el) { el.scrollIntoView({block:"center"}); el.click(); } return !!el; })()`);
      if (!ok) throw new Error(`no button: ${text}`);
    },
    async type(selector, text) {
      await api.eval(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await send("Input.insertText", { text });
    },
    async shot(format = "png", quality) {
      const r = await send("Page.captureScreenshot", { format, ...(quality ? { quality } : {}), captureBeyondViewport: false });
      return Buffer.from(r.data, "base64");
    },
    async close() {
      try { await send("Browser.close"); } catch {}
      proc.kill();
    },
  };
  return api;
}
