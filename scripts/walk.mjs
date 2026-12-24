// Walks the real screens in Chrome and fails on anything a visitor would trip over.
// Usage: npm run build && npm run walk            (starts the built site on port 3413)
//        WALK_URL=https://softreset.knotji.dev npm run walk
// Gemini is never called: the browser's requests to /api/card are answered here.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 3413;
const DEBUG = 9413;
const url = process.env.WALK_URL ?? `http://127.0.0.1:${PORT}/`;
const chrome =
  process.env.CHROME ??
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/opt/pw-browsers/chromium"].find((file) => fs.existsSync(file));
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "walk-"));
const started = [];
const failures = [];
const check = (ok, what) => (ok ? console.log("  ok  ", what) : (failures.push(what), console.log("  FAIL", what)));
const finish = (code) => {
  for (const child of started) child.kill();
  setTimeout(() => {
    // Chrome may still hold its folder for a moment on Windows; a leftover temp folder is not a failure.
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
    } catch {}
    process.exit(code);
  }, 500);
};
setTimeout(() => (console.log("  FAIL took longer than 110 seconds"), finish(1)), 110_000);

if (!process.env.WALK_URL) {
  // A server left over from an earlier run would be walked in place of this build, with nobody noticing.
  if (await fetch(url).then(() => true, () => false)) {
    console.log(`  FAIL something already answers on port ${PORT}: stop it first`);
    fs.rmSync(profile, { recursive: true, force: true });
    process.exit(1);
  }
  started.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { stdio: "ignore", env: { ...process.env, GEMINI_API_KEY: "" } }));
  for (let i = 0; i < 80 && !(await fetch(url).then((r) => r.ok, () => false)); i++) await wait(250);
}
// The runners of GitHub do not let Chrome build its sandbox.
started.push(spawn(chrome, [...(process.env.CI ? ["--no-sandbox"] : []), "--headless=new", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" }));
let pages;
for (let i = 0; i < 80 && !pages?.length; i++) pages = await fetch(`http://127.0.0.1:${DEBUG}/json`).then((r) => r.json(), () => wait(250));
const socket = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
await new Promise((resolve) => (socket.onopen = resolve));

let sent = 0;
const waiting = {};
const errors = [];
// What the next request for a card gets: a status and a body, "fail" for no network, "stall" for no answer at all.
let card = { status: 200, body: { name: "ใจที่ขอนั่งพักก่อน", words: "เหนื่อยก็คือเหนื่อย นั่งตรงนี้ก่อนนะ", tiny: "ปล่อยไหล่ลง แล้ววางมือถือคว่ำไว้หนึ่งนาที" } };
const good = card;
let asked = 0;
const send = (method, params = {}) => new Promise((resolve) => ((waiting[++sent] = resolve), socket.send(JSON.stringify({ id: sent, method, params }))));
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) return waiting[message.id](message.result ?? message);
  if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description?.split("\n")[0]);
  if (message.method === "Log.entryAdded" && message.params.entry.level === "error" && !/api\/card/.test(message.params.entry.url ?? "")) errors.push(message.params.entry.text);
  if (message.method !== "Fetch.requestPaused") return;
  const { requestId } = message.params;
  asked++;
  if (card === "stall") return;
  if (card === "fail") return send("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" });
  send("Fetch.fulfillRequest", { requestId, responseCode: card.status, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(card.body)).toString("base64") });
};
const page = async (code) => {
  const result = await send("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) errors.push(result.exceptionDetails.exception?.description?.split("\n")[0]);
  return result.result?.value;
};
const until = async (code, most = 9000) => {
  for (const from = Date.now(); Date.now() - from < most; await wait(100)) if (await page(`return !!(${code})`)) return true;
  return false;
};
const size = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true }).then(() => send("Emulation.setTouchEmulationEnabled", { enabled: true }));
const open = async () => (await send("Page.navigate", { url }), await until("document.querySelector('.soft span')"), await wait(400));
const tap = (words) => page(`[...document.querySelectorAll('button,a')].find((b)=>b.innerText.replace(/\\s+/g,' ').trim()===${JSON.stringify(words)}).click()`);
const type = (words) => page(`const t=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,${JSON.stringify(words)});t.dispatchEvent(new Event('input',{bubbles:true}))`);
const press = () => page("document.querySelector('.soft').click()");
const key = async (name, code) => (await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name, windowsVirtualKeyCode: code }), await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code }));
const text = () => page("return document.querySelector('main').innerText");
const screen = () => page("return document.querySelector('main').className");
// The card arrives after one breath; the way past it opens after the breath in.
const toCard = async () => (await until("[...document.querySelectorAll('button')].some((b)=>b.innerText==='เปิดการ์ดเลย')", 6000)) && (await tap("เปิดการ์ดเลย"), await until("document.querySelector('main.card')", 4000));
// WALK_SHOTS=folder keeps a picture of each screen for a person to look at.
const shot = async (name) => {
  if (!process.env.WALK_SHOTS) return;
  await wait(800); // let the glide between screens finish
  fs.mkdirSync(process.env.WALK_SHOTS, { recursive: true });
  fs.writeFileSync(path.join(process.env.WALK_SHOTS, `${name.replace(/\W+/g, "-")}.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
};
// Everything a finger must hit is at least 44 px, nothing runs off the side, and there is exactly one heading for screen readers.
const sound = async (name) => {
  await shot(name);
  const found = await page(`const seen=(e)=>{const r=e.getBoundingClientRect();return r.width>1&&r.bottom>0&&r.top<innerHeight&&e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})};
    return {small:[...document.querySelectorAll('button,a[href],textarea')].filter((e)=>seen(e)&&!e.disabled).map((e)=>[e.innerText.trim().slice(0,16)||e.tagName,e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([t,r])=>t+' '+Math.round(r.width)+'x'+Math.round(r.height)),
      sideways:document.documentElement.scrollWidth>innerWidth,h1:document.querySelectorAll('h1').length,ai:/\\bAI\\b|เอไอ/.test(document.body.innerText)}`);
  check(!found.small.length, `${name}: touch targets at least 44 px ${found.small.join(", ")}`);
  check(!found.sideways && found.h1 === 1 && !found.ai, `${name}: no sideways scroll, one heading, the word AI nowhere`);
};

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/card" }] });
// As inside LINE or Instagram, where sharing a file is not offered and the picture is shown instead.
await send("Page.addScriptToEvaluateOnNewDocument", { source: "navigator.canShare = () => false" });
await size(390, 844);

console.log("headers");
const head = await fetch(url).then((r) => r.headers);
for (const name of ["content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy"]) check(head.has(name), name);

console.log("a card, then home, twice");
await open();
await sound("home");
const long = await page("return history.length");
for (const round of [1, 2]) {
  await tap("เหนื่อย");
  await press();
  check(await toCard(), `round ${round}: the card opens`);
  if (round === 1) await sound("card");
  await tap("เลือกใหม่");
  check((await until("document.querySelector('main.home')", 3000)) && (await page("return document.querySelector('textarea').value===''&&!document.querySelector('[aria-pressed=true]')")), `round ${round}: back home with nothing chosen`);
}
check((await page("return history.length")) <= long + 1, "two cards add one step to the back button, not four");
check(await page("return document.activeElement?.tagName==='H1'"), "focus moves to the heading on coming home");

console.log("the picture of the card");
await tap("เหนื่อย");
await press();
await toCard();
await until("!document.querySelector('.row .go').disabled", 5000);
await tap("เก็บการ์ดไว้");
check(await until("document.querySelector('dialog.sheet[open] img')", 3000), "the picture opens as a dialog");
await key("Escape", 27);
check((await until("!document.querySelector('dialog.sheet')", 2000)) && (await screen()) === "card", "Escape closes it and the card is still there");
check(await page("return document.activeElement?.innerText==='เก็บการ์ดไว้'"), "focus returns to the button that opened it");
await tap("เก็บการ์ดไว้");
await until("document.querySelector('dialog.sheet[open]')", 3000);
await page("history.back()");
check((await until("!document.querySelector('dialog.sheet')", 2000)) && (await screen()) === "card", "the back button closes it too");

console.log("words that need a person");
await open();
asked = 0;
await type("อยากจะตาย");
await press();
check((await until("document.querySelector('a[href=\"tel:1323\"].go')", 3000)) && asked === 0, "crisis words lead to the hotline page and are sent nowhere");
await sound("hotline page");
await tap("กลับหน้าแรก");
await until("document.querySelector('main.home')", 3000);

card = { status: 200, body: { needsPerson: true } };
await type("บอกใครไม่ได้เลยจริง ๆ");
await press();
check(await until("document.querySelector('a[href=\"tel:1323\"].go')", 12000), "what Gemini flags leads to the hotline page");
await page("history.back()");
await until("document.querySelector('main.home')", 3000);
card = good;
asked = 0;
await press();
check((await until("document.querySelector('a[href=\"tel:1323\"].go')", 3000)) && asked === 0, "pressing again with the same words leads there again, without another try");

console.log("when Gemini cannot read the story");
for (const [how, answer] of [["busy", { status: 503, body: { problem: "busy" } }], ["pressed too often", { status: 429, body: { problem: "often" } }], ["offline", "fail"]]) {
  await open();
  card = answer;
  await tap("เหนื่อย");
  await type("รู้สึกไร้ค่ามาก");
  await press();
  check(await until("document.querySelector('a[href=\"tel:1323\"].go')", 12000), `${how}: heavy words get the hotline page, not a ready-made card`);
}
await open();
card = { status: 503, body: { problem: "busy" } };
await tap("คิดมาก");
await type("พรุ่งนี้มีพรีเซนต์ กลัวพลาด");
await press();
check((await toCard()) && /ยังไม่ได้อ่านเรื่องที่คุณเล่า/.test(await text()), "busy: an everyday story gets a ready-made card that says it was not read");
await sound("unread card");
await open();
await tap("คิดมาก");
await press();
check((await toCard()) && !/ยังไม่ได้อ่าน/.test(await text()), "busy with nothing typed: a ready-made card without that line");

console.log("small phone");
await size(320, 568);
await open();
check(await page("const r=document.querySelector('.soft').getBoundingClientRect();return r.bottom<=innerHeight&&r.top>=0"), "320x568: the shape is on the first screen");
await sound("small phone");
await size(390, 844);

console.log("a connection that never answers");
await open();
card = "stall";
await tap("ก่อนนอน");
await press();
const from = Date.now();
check((await until("[...document.querySelectorAll('button')].some((b)=>b.innerText==='เปิดการ์ดเลย')||document.querySelector('main.card')", 29000)) && Date.now() - from > 20000, `gives a ready-made card after ${Math.round((Date.now() - from) / 1000)} s instead of breathing forever`);

check(!errors.length, `no errors in the browser ${[...new Set(errors)].join(" | ")}`);
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
finish(failures.length ? 1 : 0);
