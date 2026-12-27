"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import Blob from "@/components/Blob";
import { useDraft } from "@/components/Draft";
import Install, { useOffline } from "@/components/Install";
import Leave, { useInApp } from "@/components/Leave";
import { openDialog } from "@/lib/dialog";
import type { Card } from "@/lib/gemini";
import { mayNeedPerson, needsPerson } from "@/lib/help";
import { asData } from "@/lib/inapp";
import { moods } from "@/lib/moods";
import { drawPicture } from "@/lib/picture";
import { round, shapes } from "@/lib/shape";
import { spare } from "@/lib/spare";
import { th } from "@/lib/thai";

/** `unread` marks a ready-made card given to someone who had typed a story that nobody could read. */
type Told = Card & { why?: "busy" | "often" | "offline"; unread?: boolean };
type Kept = { mood: number; told: Told; day: number };
type Story = { mood: number; text: string };
type Phase = "home" | "breath" | "card" | "person";

const LAST = "softreset.last";
const IN = 3000;
const OUT = 4000;
const MOST = 200;
// The server gives up after 20 seconds. A connection that stalls must not leave someone breathing in circles.
const LONGEST = 25_000;
// Marks the history entries this page added, so "home" can go back instead of piling up more.
// Pass only our own fields. Copying Next's private history state would bypass its URL update.
const enter = (hash: "#breath" | "#person" | "#card", temporary = false) => {
  const state = { ours: !location.hash || history.state?.ours === true, temporary };
  if (location.hash) history.replaceState(state, "", hash);
  else history.pushState(state, "", hash);
};
const WHY = {
  busy: "ตอนนี้ยังเขียนการ์ดใบใหม่ให้ไม่ได้ เลยหยิบใบที่เราเขียนไว้มาให้ก่อน",
  often: "ขอพักเขียนการ์ดสักครู่นะ ระหว่างนี้หยิบใบที่เราเขียนไว้มาให้ก่อน",
  offline: "ตอนนี้ไม่มีเน็ต เลยหยิบใบที่เราเขียนไว้มาให้ก่อน"
};

const read = (): Kept | null => {
  try {
    const last = JSON.parse(localStorage.getItem(LAST) ?? "null") as Kept | null;
    const lines = [last?.told?.name, last?.told?.words, last?.told?.tiny];
    // Even a finite number can be outside the range Intl.DateTimeFormat can display.
    if (!last || !Number.isFinite(last.day) || !Number.isFinite(new Date(last.day).getTime())) return null;
    return Number.isInteger(last.mood) && last.mood in moods && lines.every((line) => typeof line === "string" && line) ? last : null;
  } catch {
    return null;
  }
};
/** Only the card is kept on this device. What the visitor typed is never stored. */
const keep = (last: Kept) => {
  try {
    localStorage.setItem(LAST, JSON.stringify(last));
    return true;
  } catch {
    return false;
  }
};
const dateOf = (day: number) => new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "long", year: "numeric" }).format(day);
const wait = (time: number) => new Promise<void>((resolve) => setTimeout(resolve, time));

const parts = (text: string) => th(text).split(" ");
const turn = (n: number) => ({ "--n": n }) as CSSProperties;
/** Breaks lines only between phrases, never inside one. With `from`, each phrase arrives in its turn. */
const Phrases = ({ children, from }: { children: string; from?: number }) =>
  parts(children).map((phrase, index) => (
    <span key={index}>
      <span className="phrase" style={from === undefined ? undefined : turn(from + index)}>
        {phrase}
      </span>{" "}
    </span>
  ));

/** Tells the server that something happened, as a number only. `once` keeps it to one per browser tab. */
const tell = (what: string, once = true) => {
  try {
    if (once && sessionStorage.getItem(`told.${what}`)) return;
    if (once) sessionStorage.setItem(`told.${what}`, "1");
  } catch {
    return;
  }
  void fetch(`/api/count?what=${what}`, { method: "POST", keepalive: true }).catch(() => {});
};

export default function Reset() {
  const [phase, setPhase] = useState<Phase>("home");
  const { mood, setMood, text, setText, grave } = useDraft();
  // A draft belongs to the home screen. Only an explicitly submitted story may be repeated from a new card.
  const [active, setActive] = useState<Story | null>(null);
  const [kept, setKept] = useState<Kept | null>(null);
  const [last, setLast] = useState<Kept | null>(null);
  const [missing, setMissing] = useState(false);
  const [temporary, setTemporary] = useState<Kept | null>(null);
  const [ready, setReady] = useState(false);
  const asking = useRef<AbortController | null>(null);
  const hurry = useRef<() => void>(() => {});
  const main = useRef<HTMLElement>(null);
  const fresh = useRef(false);
  const moved = useRef(false);
  const closingPicture = useRef(false);
  useOffline();

  /** The shape glides to its new place where the browser can do that, and simply appears there where it cannot. */
  const go = useCallback((change: () => void) => {
    if (!document.startViewTransition || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
    // The browser drops the glide when the tab is hidden or another one starts. The change itself still happens.
    document.startViewTransition(() => flushSync(change)).ready.catch(() => {});
  }, []);

  const [slow, setSlow] = useState(false);
  const show = (next: Kept, isNew = false) => {
    if (!isNew) setActive({ mood: next.mood, text: "" });
    setSlow(isNew);
    setKept(next);
    setPhase("card");
  };

  useEffect(() => tell("open"), []);

  // A failed write leaves the previous card in storage. Keep the newer one available in this tab.
  const latest = () => {
    const saved = read();
    return temporary && (!saved || temporary.day >= saved.day) ? temporary : saved;
  };
  const openLast = () => {
    const card = latest();
    setLast(card);
    setMissing(!card);
    if (!card) return;
    enter("#card", card === temporary);
    go(() => { if (location.hash === "#card") show(card); });
  };
  const syncLast = useEffectEvent(() => setLast(latest()));

  // The address says which screen is open, so the phone's back button leads home and a refresh stays put.
  const follow = useEffectEvent(() => {
    asking.current?.abort();
    asking.current = null;
    // Reload or Forward can land on a picture whose in-memory dialog no longer exists.
    // Return to its card before "another" can overwrite this extra step in history.
    if (location.hash === "#card" && history.state?.sheet) {
      if (!closingPicture.current) history.back();
      closingPicture.current = true;
      return;
    }
    closingPicture.current = false;
    // Closing the picture stays on the same card, even if a different tab has saved a newer one.
    if (location.hash === "#card" && phase === "card") return;
    const card = latest();
    setLast(card);
    setMissing(location.hash === "#card" && !card);
    // Reloading a temporary card loses its in-memory copy. Never substitute the previous card for it.
    if (location.hash === "#card" && card && (!history.state?.temporary || temporary)) return show(card);
    setActive(null);
    if (location.hash === "#person") return setPhase("person");
    // Restart an interrupted breath on its existing home entry. A direct link has no such entry.
    if (location.hash === "#breath" && history.state?.ours && history.length > 1) return history.back();
    if (location.hash) history.replaceState(null, "", "/");
    if (!fresh.current) return setPhase("home");
    fresh.current = false;
    grave.current = "";
    go(() => {
      setText("");
      setMood(0);
      setPhase("home");
    });
  });
  useEffect(() => {
    const navigate = () => follow();
    const changed = (event: StorageEvent) => {
      if (event.key === LAST || event.key === null) syncLast();
    };
    const refresh = () => syncLast();
    // The parent router installs its History wrappers after child effects. Wait until then
    // so normalising a broken bookmark keeps the route that Back from /about must restore.
    let mounted = true;
    queueMicrotask(() => { if (mounted) navigate(); });
    addEventListener("popstate", navigate);
    addEventListener("storage", changed);
    addEventListener("pageshow", refresh);
    return () => {
      mounted = false;
      removeEventListener("popstate", navigate);
      removeEventListener("storage", changed);
      removeEventListener("pageshow", refresh);
      asking.current?.abort();
      asking.current = null;
    };
  }, []);

  useEffect(() => {
    scrollTo(0, 0);
    // Not on arrival: the first screen leaves the keyboard where the visitor put it.
    if (phase !== "home" || moved.current) main.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    if (phase !== "home") moved.current = true;
  }, [phase]);

  const look = moods[active?.mood ?? mood];
  useEffect(() => {
    document.documentElement.style.background = look.page;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", look.page);
    // Another page of the site, the about page for one, must not inherit a feeling's colours.
    return () => {
      document.documentElement.style.background = "";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", moods[0].page);
    };
  }, [look]);

  const press = async (story: Story) => {
    const { mood, text } = story;
    setActive(story);
    asking.current?.abort();
    const stop = (asking.current = new AbortController());
    // Back or another request replaces the controller. A timeout only aborts the fetch, even without signal.reason.
    const left = () => asking.current !== stop;
    const person = () => {
      enter("#person");
      go(() => { if (!left()) setPhase("person"); });
    };
    if (needsPerson(text) || (grave.current && text.includes(grave.current))) return person();
    enter("#breath");
    setReady(false);
    go(() => { if (!left()) setPhase("breath"); });

    const instead = (why: Told["why"]): Told => {
      const cards = spare[mood].filter(({ words }) => words !== kept?.told.words);
      return { ...cards[Math.floor(Math.random() * cards.length)], why };
    };
    const breath = Promise.race([wait(IN + OUT), new Promise<void>((resolve) => (hurry.current = resolve))]);
    let told: Told | null;
    const late = setTimeout(() => stop.abort(), LONGEST);
    try {
      const response = await fetch("/api/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mood, text }),
        signal: stop.signal
      });
      const body = await response.json();
      told = response.ok ? (body.needsPerson ? null : body) : instead(response.status === 429 ? "often" : "busy");
      if (!left() && !told) grave.current = text.trim();
    } catch {
      if (left()) return;
      told = instead(navigator.onLine ? "busy" : "offline");
    } finally {
      clearTimeout(late);
    }
    if (left()) return;
    // Nobody read the story, so a ready-made card must not answer words that may be grave.
    if (told?.why && text.trim()) told = mayNeedPerson(text) ? null : { ...told, unread: true };
    if (!told) return person();
    setReady(true);
    await breath;
    if (left()) return;
    const next = { mood, told, day: Date.now() };
    const saved = keep(next);
    setTemporary(saved ? null : next);
    enter("#card", !saved);
    go(() => { if (!left()) show(next, true); });
  };

  const home = () => {
    fresh.current = true;
    // Our own entry sits on top of the first screen, so going back is going home. Opened straight on a card, there is nothing to go back to.
    if (history.state?.ours) return history.go(history.state.sheet ? -2 : -1);
    history.replaceState(null, "", "/");
    dispatchEvent(new PopStateEvent("popstate"));
  };

  const able = mood > 0 || text.trim() !== "";
  // The card's words arrive phrase by phrase: its name, the message, then the small thing to try. All within about three seconds.
  // Only a card that has just been written arrives slowly. One opened again is simply there.
  const tinyAt = kept ? 3 + parts(kept.told.words).length : 0;
  const turns = kept && slow ? tinyAt + parts(kept.told.tiny).length : 0;
  const at = (n: number) => (slow ? turn(n) : undefined);
  const late = slow ? " late" : "";
  return (
    <main
      ref={main}
      className={phase}
      style={{ "--page": look.page, "--card": look.card, "--ink": look.ink, "--body": look.body, "--end": turns, "--step": `${Math.min(0.42, 3 / Math.max(turns, 1)).toFixed(3)}s` } as CSSProperties}
    >
      {phase === "home" && (
        <div className="ask">
          <Leave />
          <h1 tabIndex={-1}>วันนี้ใจเป็นยังไง</h1>
          <p className="lead">
            <Phrases>เลือกหนึ่งอย่าง แล้วรับการ์ดหนึ่งใบ</Phrases>
          </p>
          <div className="moods" role="group" aria-label="เลือกความรู้สึก">
            {moods.slice(1).map(({ name }, index) => (
              <button key={name} aria-pressed={mood === index + 1} onClick={() => setMood(mood === index + 1 ? 0 : index + 1)}>
                {name}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={MOST}
            rows={1}
            aria-label="เล่าเพิ่มได้ ไม่เล่าก็ได้"
            aria-describedby="where"
            placeholder="เล่าเพิ่มได้ ไม่เล่าก็ได้"
          />
          {text.length > MOST - 50 && <p className="note count" role="status">{text.length < MOST ? `พิมพ์ได้อีก ${MOST - text.length} ตัว` : "เต็มแล้ว เท่านี้ก็พอเข้าใจแล้วนะ"}</p>}
          <p className="note" id="where" data-picked={mood > 0}>
            {th("Gemini ของ Google จะอ่านอารมณ์และข้อความที่ส่ง Google อาจเก็บไว้ ไม่ต้องใส่ชื่อใครนะ")}
          </p>
        </div>
      )}

      <button className="soft" disabled={phase !== "home" || !able} aria-describedby={phase === "home" ? "where" : undefined} onClick={() => void press({ mood, text })} aria-hidden={phase !== "home"}>
        <Blob shape={phase === "home" ? shapes[mood] : round} mood={look} slow={phase === "breath"} />
        {phase === "home" && <span style={{ color: look.label }}>{able ? "กดลงมาเบา ๆ".replace(" ๆ", "\u00a0ๆ") : "เลือกที่ใกล้ใจที่สุด"}</span>}
      </button>

      {phase === "home" && (
        <div className="under">
          {missing && !last && <p className="note" role="status">เปิดการ์ดใบล่าสุดไม่ได้ ลองเริ่มใหม่อีกครั้งนะ</p>}
          {last && (
            <button className="quiet" onClick={openLast}>
              ดูการ์ดใบล่าสุด
            </button>
          )}
          <p className="tiny">
            <Link href="/about">Soft Reset คืออะไร</Link>
          </p>
        </div>
      )}

      {phase === "breath" && <Breath ready={ready} skip={() => hurry.current()} />}

      {phase === "card" && kept && (
        <>
          <article>
            <h1 tabIndex={-1}>
              <span className="name phrase" style={at(0)}>
                {th(kept.told.name)}
              </span>
              <Phrases from={slow ? 1 : undefined}>{kept.told.words}</Phrases>
            </h1>
            <h2 className="phrase" style={at(tinyAt - 1)}>
              ลองทำตอนนี้ ถ้าพอมีแรง
            </h2>
            <p>
              <Phrases from={slow ? tinyAt : undefined}>{kept.told.tiny}</Phrases>
            </p>
          </article>
          {kept === temporary && (
            <p className="note" role="status">เก็บการ์ดใบนี้ลงเครื่องไม่ได้ ถ้าอยากเก็บไว้ให้บันทึกภาพก่อนปิดหรือโหลดหน้าใหม่นะ</p>
          )}
          {kept.told.why && (
            <p className={kept.told.unread ? "note unread" : "note"}>
              <Phrases>{WHY[kept.told.why]}</Phrases>
              {kept.told.unread && (
                <>
                  {" "}
                  <Phrases>ใบนี้ยังไม่ได้อ่านเรื่องที่คุณเล่ามานะ ถ้าเรื่องนั้นหนักเกินจะถือไว้คนเดียว</Phrases>
                  <span className="phrase">
                    โทร <a href="tel:1323">1323</a> ได้เลย
                  </span>
                </>
              )}
            </p>
          )}
          <Keep key={kept.day} kept={kept} late={late}>
            {active && (active.mood > 0 || active.text.trim() !== "") && (
              <button className="quiet" onClick={() => void press(active)}>
                ขออีกใบ
              </button>
            )}
            <button className="quiet" onClick={home}>
              เลือกใหม่
            </button>
          </Keep>
          <div className={`foot${late}`}>
            <Install />
            <p className="tiny">{kept.told.why ? "การ์ดใบนี้เราเขียนเอง" : "Gemini ของ Google เขียนการ์ดใบนี้"}</p>
            <p className="tiny">
              <Phrases>ถ้าใจหนักจนอยากมีคนฟัง</Phrases>
              <span className="phrase">
                สายด่วนสุขภาพจิต <a href="tel:1323">1323</a>
              </span>{" "}
              <Phrases>ฟรี ทั้งวันทั้งคืน</Phrases>
            </p>
          </div>
        </>
      )}

      {phase === "person" && (
        <article>
          <h1 tabIndex={-1}>
            <Phrases>ขอบคุณที่บอกนะ เรื่องนี้สำคัญเกินกว่าจะตอบด้วยการ์ด</Phrases>
          </h1>
          <p>
            <Phrases>มีคนรอฟังคุณอยู่ที่สายด่วนสุขภาพจิต โทรฟรี ทั้งวันทั้งคืน ไม่ต้องเตรียมคำพูดก็ได้</Phrases>
          </p>
          <a className="go" href="tel:1323">
            โทร 1323
          </a>
          <p>
            <Phrases>ถ้าตอนนี้ไม่ปลอดภัย</Phrases>
            <span className="contacts">
              <a href="tel:1669">โทร 1669 (ฉุกเฉิน)</a>
              <a href="tel:191">โทร 191 (ตำรวจ)</a>
            </span>
            <Phrases>หรือโทรหาคนที่คุณไว้ใจสักคน ให้เขามาอยู่ด้วย</Phrases>
          </p>
          <button className="quiet" onClick={home}>
            กลับหน้าแรก
          </button>
        </article>
      )}
    </main>
  );
}

function Breath({ ready, skip }: { ready: boolean; skip: () => void }) {
  // Even turns breathe in, odd turns breathe out.
  const [turn, setTurn] = useState(0);
  const out = turn % 2 === 1;
  useEffect(() => {
    const timer = setTimeout(() => setTurn(turn + 1), out ? OUT : IN);
    return () => clearTimeout(timer);
  }, [turn, out]);
  return (
    <div className="pace">
      <h1 tabIndex={-1} aria-live="polite">
        <span key={turn}>{out ? "หายใจออก" : "หายใจเข้า"}</span>
      </h1>
      {/* The way past the breath waits until the first breath in is done. */}
      {ready && turn > 0 ? (
        <button className="quiet" onClick={skip}>
          เปิดการ์ดเลย
        </button>
      ) : (
        <p className="quiet">{turn > 1 && "การ์ดกำลังมา หายใจด้วยกันอีกรอบนะ"}</p>
      )}
    </div>
  );
}

function Keep({ kept, late, children }: { kept: Kept; late: string; children: React.ReactNode }) {
  const [file, setFile] = useState<File | null>(null);
  const [showing, setShowing] = useState("");
  const [failed, setFailed] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const inside = useInApp();
  const { name, words, tiny } = kept.told;

  // Ready before the tap: phones only open the share sheet straight after one.
  useEffect(() => {
    let here = true;
    drawPicture(moods[kept.mood], kept.told, dateOf(kept.day))
      .then((picture) => here && setFile(new File([picture], "soft-reset.jpg", { type: "image/jpeg" })))
      .catch(() => here && setFailed(true));
    return () => {
      here = false;
    };
  }, [kept]);
  // The picture is a screen of its own: the phone's back button and Escape close it, and focus returns to the button.
  useEffect(() => {
    if (!showing) return;
    if (sheet.current) openDialog(sheet.current);
    if (!history.state?.sheet) history.pushState({ ...history.state, sheet: true }, "");
    const close = () => setShowing("");
    addEventListener("popstate", close);
    return () => {
      removeEventListener("popstate", close);
      // Phones do not focus a button on a tap, so the browser would not know where to return.
      opener.current?.focus({ preventScroll: true });
    };
  }, [showing]);
  const closeSheet = () => (history.state?.sheet ? history.back() : setShowing(""));

  const save = async () => {
    if (!file) return;
    const touch = matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    // Browsers inside LINE and Instagram ignore downloads, so show the picture to press and hold.
    // As text rather than a "blob:" address: browsers inside other apps can save that from a long press more often.
    if (touch) return setShowing(await asData(file));
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <>
      <div className={`row${late}`}>
        <button ref={opener} className="go" onClick={() => void save()} disabled={!file}>
          เก็บการ์ดไว้
        </button>
        {children}
      </div>
      {failed && (
        <p className="note" role="alert">
          ทำภาพการ์ดไม่สำเร็จ แต่การ์ดยังอยู่ตรงนี้นะ แคปหน้าจอเก็บไว้แทนได้
        </p>
      )}
      {showing && (
        <dialog ref={sheet} className="sheet" aria-label="ภาพการ์ดของคุณ" onClose={closeSheet}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={showing} width={1080} height={1920} alt={`${name} ${words} ลองทำตอนนี้ ${tiny}`} />
          <p>{inside ? "กดค้างที่ภาพเพื่อบันทึก ถ้าเก็บไม่ได้ แคปหน้าจอนี้ไว้แทนได้นะ" : "กดค้างที่ภาพเพื่อบันทึกหรือส่งต่อ"}</p>
          <button className="go" autoFocus onClick={closeSheet}>
            กลับไปที่การ์ด
          </button>
        </dialog>
      )}
    </>
  );
}
