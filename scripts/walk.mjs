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
// The address the site calls its own, in its tags and in the QR code, wherever it happens to be running.
const site = "https://softreset.knotji.dev";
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
setTimeout(() => (console.log("  FAIL took longer than 170 seconds"), finish(1)), 170_000);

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
let lastRequest;
const send = (method, params = {}) => new Promise((resolve) => ((waiting[++sent] = resolve), socket.send(JSON.stringify({ id: sent, method, params }))));
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) return waiting[message.id](message.result ?? message);
  if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description?.split("\n")[0]);
  if (message.method === "Log.entryAdded" && message.params.entry.level === "error" && !/api\/card/.test(message.params.entry.url ?? "")) errors.push(message.params.entry.text);
  if (message.method !== "Fetch.requestPaused") return;
  const { requestId } = message.params;
  asked++;
  lastRequest = JSON.parse(message.params.request.postData ?? "null");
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
const open = async () => {
  // A preceding home screen and an unhydrated server response both have the same button.
  // Wait for this document's mood effect before interacting with the form.
  await page("window.previousWalkPage=true");
  await send("Page.navigate", { url });
  if (!(await until("!window.previousWalkPage && document.querySelector('main.home .soft span') && document.documentElement.style.background", 8000))) {
    throw new Error("The new home screen did not become interactive");
  }
};
const tap = (words) => page(`[...document.querySelectorAll('button,a')].find((b)=>b.innerText.replace(/\\s+/g,' ').trim()===${JSON.stringify(words)}).click()`);
const type = (words) => page(`const t=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,${JSON.stringify(words)});t.dispatchEvent(new Event('input',{bubbles:true}))`);
const press = async () => {
  if (!(await until("document.querySelector('main.home button.soft:enabled')", 2000))) throw new Error("Submit stayed disabled");
  await page("document.querySelector('button.soft').click()");
};
const key = async (name, code) => (await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name, windowsVirtualKeyCode: code }), await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code }));
const text = () => page("return document.querySelector('main').innerText");
const screen = () => page("return document.querySelector('main').className");
// Padding counts as part of a link. Check edges as well as the visible lettering.
const separate = (selector) =>
  page(`const targets = [...document.querySelectorAll(${JSON.stringify(selector)})];
    return targets.length >= 2 && targets.every((target, i) => {
      const r = target.getBoundingClientRect();
      return r.height >= 44 && targets.slice(i + 1).every(other => {
        const s = other.getBoundingClientRect();
        return r.bottom <= s.top || s.bottom <= r.top || r.right <= s.left || s.right <= r.left;
      });
    })`);
// The card arrives after one breath; the way past it opens after the breath in.
const toCard = async () => (await until("[...document.querySelectorAll('button')].some((b)=>b.innerText==='เปิดการ์ดเลย')", 6000)) && (await tap("เปิดการ์ดเลย"), await until("document.querySelector('main.card')", 4000)) && (await until("getComputedStyle(document.querySelector('main.card .row')).opacity==='1'", 7000));
const agent = (userAgent) => send("Emulation.setUserAgentOverride", { userAgent });
// Reads the QR code in a picture the way a phone would see it on another phone's screen: small, and compressed again.
const scan = (wide) =>
  page(`const img=document.querySelector('dialog[open] img');await img.decode();const c=document.createElement('canvas');c.width=${wide};c.height=Math.round(${wide}*img.naturalHeight/img.naturalWidth);
    const x=c.getContext('2d');x.drawImage(img,0,0,c.width,c.height);
    const again=await createImageBitmap(await new Promise((done)=>c.toBlob(done,'image/jpeg',0.6)));x.drawImage(again,0,0);
    const d=x.getImageData(0,0,c.width,c.height);return jsQR(d.data,d.width,d.height)?.data??''`);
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
await send("Page.addScriptToEvaluateOnNewDocument", { source: fs.readFileSync("node_modules/jsqr/dist/jsQR.js", "utf8") });
await size(390, 844);

if (!process.env.WALK_URL) {
  console.log("older phones");
  // One look-behind in a file sent to the browser stops iPhones before iOS 16.4 from reading that whole file.
  const files = fs.readdirSync(".next/static", { recursive: true }).filter((file) => String(file).endsWith(".js"));
  const bad = files.filter((file) => /\(\?<[=!]/.test(fs.readFileSync(path.join(".next/static", String(file)), "utf8")));
  check(files.length > 3 && !bad.length, `no look-behind pattern in the ${files.length} files sent to the browser${bad.length ? `: ${bad.join(", ")}` : ""}`);
}
console.log("headers");
const head = await fetch(url).then((r) => r.headers);
for (const name of ["content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy"]) check(head.has(name), name);

console.log("what a search engine reads");
const html = await fetch(url).then((r) => r.text());
const tag = (source, pattern) => source.match(pattern)?.[1] ?? "";
const title = tag(html, /<title>([^<]*)<\/title>/);
const described = tag(html, /<meta name="description" content="([^"]*)"/);
check(title.startsWith("Soft Reset | ") && title.length <= 60, `the title says what the site does, in ${title.length} letters`);
check(described.length >= 70 && described.length <= 160 && /การ์ด/.test(described) && /เหนื่อย/.test(described), `the description is ${described.length} letters and uses the words people search for`);
const data = JSON.parse(tag(html, /<script type="application\/ld\+json">(.*?)<\/script>/s) || "{}");
check(data["@type"] === "WebSite" && data.url === site && data.name === "Soft Reset", "structured data gives the site's name and address");
check(tag(html, /<link rel="canonical" href="([^"]*)"/).replace(/\/$/, "") === site, "the home page names itself as the one true address");
const aboutPage = await fetch(new URL("about", url)).then((r) => r.text());
check(/<h1[^>]*>Soft Reset คืออะไร<\/h1>/.test(aboutPage) && tag(aboutPage, /<link rel="canonical" href="([^"]*)"/) === `${site}/about` && tag(aboutPage, /<title>([^<]*)<\/title>/) !== title, "the about page has its own heading, title and address");
const map = await fetch(new URL("sitemap.xml", url)).then((r) => r.text());
check(map.includes(`<loc>${site}</loc>`) && map.includes(`<loc>${site}/about</loc>`), "the sitemap lists both pages");
check(/href="\/about"/.test(html), "the home page links to the about page");

console.log("a card, then home, twice");
await open();
await sound("home");
check(await page("const w=document.querySelector('#where');return getComputedStyle(w).visibility==='hidden'"), "the first screen waits for a mood or words before showing the disclosure");
await tap("ก่อนนอน");
check(await until("getComputedStyle(document.querySelector('#where')).visibility==='visible' && /Gemini ของ Google.*อารมณ์/.test(document.querySelector('#where').innerText) && document.querySelector('button.soft:enabled')?.getAttribute('aria-describedby')==='where'", 2000), "the choice alone is disclosed before the first card, even without a story");
await size(844, 390);
check(await separate("button.soft, .under a"), "landscape: the about link cannot submit the story");
await size(390, 844);
await tap("ก่อนนอน");
check(await until("getComputedStyle(document.querySelector('#where')).visibility==='hidden'", 2000), "clearing the only choice hides the disclosure again");
// A page in the background never counts as focused, so tell the browser this one is in front.
await send("Emulation.setFocusEmulationEnabled", { enabled: true });
await page("document.querySelector('textarea').focus()");
check(await until("getComputedStyle(document.querySelector('#where')).visibility==='visible'&&/Gemini ของ Google/.test(document.querySelector('#where').innerText)", 2000), "it appears the moment the visitor taps the box to type");
await page("document.querySelector('textarea').blur()");
await type("ว");
// Longer than the fade, or a line on its way out would still count as there.
await wait(700);
check(await page("return getComputedStyle(document.querySelector('#where')).visibility==='visible'"), "and stays while there are words in the box, before anything is sent");
await type("");
check(await until("getComputedStyle(document.querySelector('#where')).visibility==='hidden'", 2000), "with the box empty and left, the first screen is quiet again");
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

console.log("the draft and the card are separate");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
const backHome = async () => {
  await page("history.back()");
  return until("document.querySelector('main.home')", 3000);
};
await tap("คิดมาก");
await type("ร่างทดสอบ");
await tap("ดูการ์ดใบล่าสุด");
await until("document.querySelector('main.card')", 3000);
asked = 0;
await tap("ขออีกใบ");
await until("document.querySelector('main.breath')", 3000);
for (let i = 0; !asked && i < 20; i++) await wait(50);
check(asked === 1 && lastRequest?.mood === 1 && lastRequest.text === "", "a stored card repeats only its own feeling, never the hidden draft");
check((await backHome()) && (await page("return document.querySelector('textarea').value==='ร่างทดสอบ'&&document.querySelector('[aria-pressed=true]')?.innerText==='คิดมาก'")), "Back restores the unsubmitted story and its feeling");
await tap("ดูการ์ดใบล่าสุด");
await until("document.querySelector('main.card')", 3000);
await tap("เลือกใหม่");
await until("document.querySelector('main.home')", 3000);
await tap("กอดตัวเอง");
await press();
await until("document.querySelector('main.breath')", 3000);
check((await backHome()) && (await page("return document.querySelector('textarea').value===''&&document.querySelector('[aria-pressed=true]')?.innerText==='กอดตัวเอง'")), "after choosing again, Back during the breath keeps the new feeling");

await open();
await type("เรื่องทดสอบที่ส่งแล้ว");
await press();
check(await toCard(), "a story alone makes a card");
await until("!document.querySelector('.row .go').disabled", 5000);
await tap("เก็บการ์ดไว้");
await until("document.querySelector('dialog.sheet[open]')", 3000);
await page("history.back()");
await until("!document.querySelector('dialog.sheet')", 3000);
asked = 0;
await tap("ขออีกใบ");
check((await toCard()) && asked === 1 && lastRequest?.mood === 0 && lastRequest.text === "เรื่องทดสอบที่ส่งแล้ว", "a new card can repeat its submitted story after closing the picture");
check(await page("return !localStorage.getItem('softreset.last')?.includes('เรื่องทดสอบที่ส่งแล้ว')"), "the submitted story stays out of the saved card");
await backHome();
await type("ร่างอีกเรื่อง");
await page("history.forward()");
check((await until("document.querySelector('main.card')", 3000)) && !(await text()).includes("ขออีกใบ"), "Forward restores a saved card without a feeling or a reusable story");
await backHome();
await tap("ดูการ์ดใบล่าสุด");
check((await until("document.querySelector('main.card')", 3000)) && !(await text()).includes("ขออีกใบ"), "opening a stored story-only card never enables repeating the home draft");
await page("const proto=HTMLDialogElement.prototype;window.dialogProperties=Object.getOwnPropertyDescriptors(proto);for (const property of ['open','showModal','close']) delete proto[property]");
await until("!document.querySelector('.row .go').disabled", 5000);
await tap("เก็บการ์ดไว้");
check(await until("document.querySelector('dialog.sheet[open] img')", 3000), "a phone without native dialogs can still open the picture");
await key("Escape", 27);
check(await until("!document.querySelector('dialog.sheet')&&document.activeElement?.innerText==='เก็บการ์ดไว้'&&document.querySelector('main.card')", 3000), "Escape closes the fallback picture and returns focus to its button");
await page("Object.defineProperties(HTMLDialogElement.prototype,window.dialogProperties);delete window.dialogProperties");
check(await backHome(), "the saved card still goes back to the draft");
// A different tab has written a new card. The button must work even before its storage event arrives.
await page(`const last=JSON.parse(localStorage.getItem('softreset.last'));
  last.told.name='การ์ดจากอีกแท็บ';last.mood=1;localStorage.setItem('softreset.last',JSON.stringify(last))`);
await tap("ดูการ์ดใบล่าสุด");
check(await until("document.querySelector('main.card .name')?.textContent==='การ์ดจากอีกแท็บ'", 3000), "the latest button reads the current card instead of using an old copy");
await backHome();
await page(`const original=window.originalSetItem=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){if(key==='softreset.last')throw new DOMException('Full','QuotaExceededError');return original.call(this,key,value)}`);
await type("");
await tap("เหนื่อย");
await press();
check((await toCard()) && (await text()).includes("เก็บการ์ดใบนี้ลงเครื่องไม่ได้"), "a failed write is visible to the visitor");
await page("Storage.prototype.setItem=window.originalSetItem;delete window.originalSetItem");
await backHome();
await tap("ดูการ์ดใบล่าสุด");
check(await until(`document.querySelector('main.card .name')?.textContent===${JSON.stringify(good.body.name)} && JSON.parse(localStorage.getItem('softreset.last')).told.name==='การ์ดจากอีกแท็บ'`, 3000), "after Back a failed write keeps the newest card available in this tab");
await send("Emulation.setEmulatedMedia", { features: [] });
await open();

console.log("the picture of the card");
await tap("เหนื่อย");
await press();
await toCard();
await until("!document.querySelector('.row .go').disabled", 5000);
await tap("เก็บการ์ดไว้");
check(await until("document.querySelector('dialog.sheet[open] img')", 3000), "the picture opens as a dialog");
check(await page("const i=document.querySelector('dialog[open] img');await i.decode();const r=i.getBoundingClientRect();return Math.abs(r.width/r.height-i.naturalWidth/i.naturalHeight)<0.01"), "the picture is shown in its own shape, not stretched");
check(await page("return document.querySelector('dialog[open] img').src.startsWith('data:image/jpeg')"), "the picture is in the page itself, which in-app browsers can save from a long press");
for (const wide of [1080, 360, 270]) check((await scan(wide)) === site, `the QR code in the picture leads to ${site} when the picture is ${wide} px wide`);
await shot("saved picture");
await key("Escape", 27);
check((await until("!document.querySelector('dialog.sheet')", 2000)) && (await screen()) === "card", "Escape closes it and the card is still there");
check(await page("return document.activeElement?.innerText==='เก็บการ์ดไว้'"), "focus returns to the button that opened it");
await tap("เก็บการ์ดไว้");
await until("document.querySelector('dialog.sheet[open]')", 3000);
await page("history.back()");
check((await until("!document.querySelector('dialog.sheet')", 2000)) && (await screen()) === "card", "the back button closes it too");

await tap("เก็บการ์ดไว้");
await until("document.querySelector('dialog.sheet[open]') && history.state?.sheet", 3000);
await page("window.beforePictureReload=true");
await send("Page.reload");
check(await until("!window.beforePictureReload && !history.state?.sheet && document.querySelector('main.card')", 5000), "reloading a picture returns to the card's own history step");
await tap("ขออีกใบ");
check(await toCard(), "another card opens after the picture reload");
await tap("เลือกใหม่");
check(await until("document.querySelector('main.home')", 3000), "choosing again once goes all the way home");

await page(`const saved=JSON.parse(localStorage.getItem('softreset.last'));
  localStorage.setItem('softreset.last',JSON.stringify({...saved,day:1e16}));
  history.pushState({ours:true},'','#card');window.beforeBadDate=true`);
await send("Page.reload");
check(await until("!window.beforeBadDate && !location.hash && document.querySelector('main.home .under [role=status]')", 5000), "an out-of-range date returns home with a notice");

console.log("the words arrive in turn");
await tap("ก่อนนอน");
await press();
await until("[...document.querySelectorAll('button')].some((b)=>b.innerText==='เปิดการ์ดเลย')", 6000);
await tap("เปิดการ์ดเลย");
await until("document.querySelector('main.card')", 4000);
const turns = await page("return [...document.querySelectorAll('main.card article .phrase')].map((e)=>parseFloat(getComputedStyle(e).animationDelay))");
check(turns.length >= 4 && turns.every((at, index) => !index || at > turns[index - 1]) && turns.at(-1) <= 3.5, `${turns.length} phrases, each later than the one before, the last after ${turns.at(-1)} s`);
check(await page("const s=getComputedStyle(document.querySelector('.row.late'));return s.opacity<0.5&&s.visibility==='hidden'"), "the buttons wait for the words, and cannot be pressed before they are seen");
await until("getComputedStyle(document.querySelector('.row.late')).opacity==='1'", 7000);
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
check(await page("return [...document.querySelectorAll('main.card article .phrase,.late')].every((e)=>getComputedStyle(e).animationName==='none')"), "with reduced motion everything is simply there");
await send("Emulation.setEmulatedMedia", { features: [] });
// Motion coming back starts the arrival once more.
await until("getComputedStyle(document.querySelector('main.card .row')).opacity==='1'", 7000);
check(await page("return parseFloat(getComputedStyle(document.querySelector('.foot .tiny')).fontSize)<=13"), "the hotline under a card is in small print");
await page("document.querySelector('.foot').scrollIntoView()");
await sound("card lower");
await until("!document.querySelector('.row .go').disabled", 5000);
await tap("เก็บการ์ดไว้");
await until("document.querySelector('dialog.sheet[open] img')", 3000);
check((await scan(360)) === site, "the QR code is read on the dark night card too");
await shot("saved picture, night");
await key("Escape", 27);
await until("!document.querySelector('dialog.sheet')", 2000);
await wait(400);
check(await page("const s=getComputedStyle(document.querySelector('main.card .row'));return s.opacity==='1'&&s.visibility==='visible'"), "after closing the picture the card and its buttons are still there, with no second slow arrival");
await page("history.back()");
await until("document.querySelector('main.home')", 3000);
await tap("ดูการ์ดใบล่าสุด");
await until("document.querySelector('main.card')", 3000);
check(await page("return !document.querySelector('.late')&&getComputedStyle(document.querySelector('main.card .row')).visibility==='visible'"), "a card opened again does not make the reader wait");
await page("history.back()");
await until("document.querySelector('main.home')", 3000);

console.log("the about page");
check(await page("return (async()=>{for(let i=0;i<40;i++){if(await caches.match('/about'))return true;await new Promise(r=>setTimeout(r,250))}return false})()"), "the about page is saved for a time without internet");
if (!(await page("return document.querySelector('.moods [aria-pressed=true]')?.innerText==='ก่อนนอน'"))) await tap("ก่อนนอน");
await type("แวะอ่านก่อนส่ง");
check(await until("document.querySelector('.moods [aria-pressed=true]')?.innerText==='ก่อนนอน' && document.querySelector('textarea').value==='แวะอ่านก่อนส่ง'", 2000), "the draft has both a choice and text before opening about");
check(await separate(".under button, .under a"), "the latest card and the about link have separate targets");
await tap("Soft Reset คืออะไร");
await until("document.querySelector('main.about')", 4000);
check(await page("return document.documentElement.style.background===''&&document.querySelector('meta[name=theme-color]').content!=='#23274f'"), "the about page does not inherit the colours of the feeling that was chosen");
check((await backHome()) && await page("return document.querySelector('textarea').value==='แวะอ่านก่อนส่ง' && document.querySelector('[aria-pressed=true]')?.innerText==='ก่อนนอน' && ![JSON.stringify(history.state),JSON.stringify(localStorage),JSON.stringify(sessionStorage)].some(s=>s?.includes('แวะอ่านก่อนส่ง'))"), "Back restores the draft and mood in memory only");
for (const [wide, tall] of [[390, 844], [320, 568]]) {
  await size(wide, tall);
  await send("Page.navigate", { url: new URL("about", url).href });
  await until("document.querySelector('main.about h1')", 4000);
  await sound(`about ${wide}`);
  await page("scrollTo(0,document.body.scrollHeight)");
  await sound(`about ${wide} lower`);
  check(await separate(".about .tiny a"), `about ${wide}: the footer links have separate targets`);
}
await tap("ไปพักใจสักนาที");
check((await until("document.querySelector('main.home')", 4000)) && (await page("return document.querySelector('textarea').value==='' && !document.querySelector('[aria-pressed=true]')")), "a fresh document does not recover the draft");
await tap("คิดมาก");
await press();
check(await until("location.hash==='#breath' && history.state?.ours", 3000), "a breath gets its own history step");
await page("window.beforeBreathReload=true");
await send("Page.reload");
check(await until("!window.beforeBreathReload && !location.hash && document.querySelector('main.home')", 5000), "reload during a breath returns to the original home");
await page("history.back()");
check(await until("document.querySelector('main.about')", 4000), "one Back reaches about after reloading a breath");
await size(1280, 800);
await open();
check(await page("const a=document.querySelector('.ask').getBoundingClientRect(),u=document.querySelector('.under').getBoundingClientRect();return u.top>=a.bottom-1&&u.left<640"), "on a wide screen the small link sits under the question, not alone at the top");
await shot("wide");
await size(390, 844);

console.log("inside another app");
const seenIn = async (userAgent, name) => {
  await agent(userAgent);
  await open();
  const leave = await page("const e=document.querySelector('.leave');return e&&{text:e.innerText,href:e.querySelector('a')?.getAttribute('href')??''}");
  await page("document.querySelector('.leave')?.scrollIntoView()");
  await sound(name);
  return leave;
};
const line = await seenIn("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0", "inside LINE");
check(/LINE/.test(line?.text ?? "") && /Safari/.test(line?.text ?? "") && /[?&]openExternalBrowser=1/.test(line?.href ?? ""), "inside LINE on an iPhone: says so and offers the way to Safari");
const insta = await seenIn("Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 Instagram 337.0.0.35.90 Android", "inside Instagram");
check(/Instagram/.test(insta?.text ?? "") && (insta?.href ?? "").startsWith("intent://"), "inside Instagram on Android: offers the way to the phone's own browser");
check(await page("scrollTo(0,0);return document.querySelector('.leave').getBoundingClientRect().bottom<=innerHeight*0.5"), "the notice is at the top of the first screen, where it is seen before a card is made");
await tap("ก๊อปลิงก์");
check(await until("/ก๊อปแล้ว/.test(document.querySelector('.leave').innerText)||document.querySelector('.leave .address')", 2000), "the address can be copied, or is shown to copy by hand");
await agent("Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36");
await open();
check(await page("const e=document.querySelector('.leave');return !!e&&!e.querySelector('a')&&!!e.querySelector('button')"), "inside an unknown Android app: only the address to copy, no link that could end on an error page");
await agent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148");
// An iPhone says so through navigator.standalone when the site was opened from its home-screen icon.
const installed = await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator,'standalone',{value:true,configurable:true})" });
await open();
check(await page("return navigator.standalone===true&&!document.querySelector('.leave')"), "installed on an iPhone's home screen: no such notice, though the phone names it like an in-app browser");
await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: installed.identifier });
await agent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0");
await size(320, 568);
await open();
check(await page("const l=document.querySelector('.leave').getBoundingClientRect(),m=[...document.querySelectorAll('.moods button')].at(-1).getBoundingClientRect(),r=document.querySelector('.soft').getBoundingClientRect();return l.top>=0&&m.bottom<=innerHeight&&r.top<innerHeight+160"), "320x568 inside an app: the notice and every feeling are on the first screen, the shape a short scroll below");
await shot("inside an app, small phone");
await size(390, 844);
await agent("");
await open();
check(await page("return !document.querySelector('.leave')"), "a real browser gets no such notice");

console.log("words that need a person");
const personScreen = "location.hash === '#person' && document.querySelector('main.person')";
for (const [story, reply] of [
  ["โดนท\u0e4d\u0e32ร้าย", { status: 503, body: {} }], ["ถูกแฟนชกหน้า", { status: 429, body: {} }], ["พ่อกำลังตีหนู", "stall"], ["ถูกต่อย", "fail"],
  ["ถูกแฟนเก่าชกหน้า", { status: 429, body: {} }], ["โดนพี่ชายซ้อมทุกวัน", { status: 503, body: {} }], ["ถูกเตะจนล้ม", "stall"], ["โดนเตะที่ท้อง", "fail"],
  ["โดนรุมชกหน้า", { status: 503, body: {} }], ["ถูกเพื่อนรุมต่อย", { status: 429, body: {} }], ["พ่อเอาไม้ตีหัวหนู", "fail"],
  ["โดนแฟนถีบจนล้ม", "fail"], ["โดนเพื่อนที่โรงเรียนรุมต่อย", "stall"]
]) {
  await open();
  card = reply;
  asked = 0;
  await type(story);
  await press();
  check((await until(personScreen, 3000)) && asked === 0, `direct support without a network request: ${story}`);
}
check(await backHome(), "Back from direct support goes home");
await page("history.forward()");
check((await until(personScreen, 3000)) && asked === 0, "Forward restores direct support without resending the story");
await page("window.beforeSupportReload=true");
await send("Page.reload");
check((await until(`!window.beforeSupportReload && ${personScreen}`, 5000)) && asked === 0, "Reload restores direct support at its own address");
card = good;
await open();
asked = 0;
await type("อยากจะตาย");
await press();
check((await until("document.querySelector('a[href=\"tel:1323\"].go')", 3000)) && asked === 0, "crisis words lead to the hotline page and are sent nowhere");
await sound("hotline page");
for (const w of [320, 360, 390, 400, 425, 1024]) {
  await size(w, 844);
  check(await separate("main.person article a, main.person article button"), `support ${w}: each phone link and the home button have their own row`);
}
await size(390, 844);
await tap("กลับหน้าแรก");
await until("document.querySelector('main.home')", 3000);

card = { status: 200, body: { needsPerson: true } };
await type("บอกใครไม่ได้เลยจริง ๆ");
await press();
check(await until(personScreen, 12000), "what Gemini flags leads to the hotline page at its own address");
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
await until("[...document.querySelectorAll('button')].some((b)=>b.innerText==='เปิดการ์ดเลย')", 6000);
await tap("เปิดการ์ดเลย");
await until("document.querySelector('main.card')", 4000);
// Measured the moment the card appears: this line carries a phone number and must never wait behind the slow arrival.
check(await page("const n=[...document.querySelectorAll('main.card p')].find((p)=>/ยังไม่ได้อ่านเรื่องที่คุณเล่า/.test(p.textContent));if(!n)return false;const s=getComputedStyle(n);return !n.closest('.late')&&s.visibility==='visible'&&s.opacity==='1'&&parseFloat(s.fontSize)>=14&&!!n.querySelector('a[href=\"tel:1323\"]')"), "busy: the line that says the story was not read, with 1323, is there at once and in full size");
check((await until("getComputedStyle(document.querySelector('main.card .row')).opacity==='1'", 7000)) && /ยังไม่ได้อ่านเรื่องที่คุณเล่า/.test(await text()), "busy: an everyday story gets a ready-made card that says it was not read");
await sound("unread card");
await size(320, 568);
check(await until(`(()=>{
  const note = document.querySelector('main.card .unread');
  const link = note?.querySelector('a[href="tel:1323"]');
  if (!link) return false;
  const visible = ({ top, bottom }) => top >= 0 && bottom <= innerHeight;
  return visible(note.getBoundingClientRect()) && visible(link.getBoundingClientRect());
})()`, 3000), "320x568: the notice and the whole support link are visible without scrolling");
await shot("unread card small");
await size(390, 844);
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
check(await page("delete AbortSignal.prototype.reason;return !('reason' in new AbortController().signal)"), "simulate an older phone without AbortSignal.reason");
card = "stall";
await tap("ก่อนนอน");
await press();
const from = Date.now();
check((await until("[...document.querySelectorAll('button')].some((b)=>b.innerText==='เปิดการ์ดเลย')||document.querySelector('main.card')", 29000)) && Date.now() - from > 20000, `gives a ready-made card after ${Math.round((Date.now() - from) / 1000)} s instead of breathing forever`);

check(!errors.length, `no errors in the browser ${[...new Set(errors)].join(" | ")}`);
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
finish(failures.length ? 1 : 0);
