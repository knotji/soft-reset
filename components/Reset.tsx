"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import Blob from "@/components/Blob";
import Install, { useOffline } from "@/components/Install";
import type { Card } from "@/lib/gemini";
import { needsPerson } from "@/lib/help";
import { moods } from "@/lib/moods";
import { drawPicture } from "@/lib/picture";
import { round, shapes } from "@/lib/shape";
import { spare } from "@/lib/spare";
import { th } from "@/lib/thai";

type Told = Card & { why?: "busy" | "often" | "offline" };
type Kept = { mood: number; told: Told; day: number };
type Phase = "home" | "breath" | "card" | "person";

const LAST = "softreset.last";
const IN = 3000;
const OUT = 4000;
const MOST = 200;
const WHY = {
  busy: "ตอนนี้ยังเขียนการ์ดใบใหม่ให้ไม่ได้ เลยหยิบใบที่เราเขียนไว้มาให้ก่อน",
  often: "กดมาหลายใบเลย ขอพักสักสิบนาทีนะ ระหว่างนี้หยิบใบที่เราเขียนไว้มาให้ก่อน",
  offline: "ตอนนี้ไม่มีเน็ต เลยหยิบใบที่เราเขียนไว้มาให้ก่อน"
};

const read = (): Kept | null => {
  try {
    const last = JSON.parse(localStorage.getItem(LAST) ?? "null") as Kept | null;
    return last && last.mood in moods && last.told?.name && last.told.words && last.told.tiny ? last : null;
  } catch {
    return null;
  }
};
/** Only the card is kept on this device. What the visitor typed is never stored. */
const keep = (last: Kept) => {
  try {
    localStorage.setItem(LAST, JSON.stringify(last));
  } catch {
    /* private mode: the card on screen still works */
  }
};
const dateOf = (day: number) => new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "long", year: "numeric" }).format(day);
const wait = (time: number) => new Promise<void>((resolve) => setTimeout(resolve, time));

/** Breaks lines only between phrases, never inside one. */
const Phrases = ({ children }: { children: string }) =>
  th(children)
    .split(" ")
    .map((phrase, index) => (
      <span key={index}>
        <span className="phrase">{phrase}</span>{" "}
      </span>
    ));

export default function Reset() {
  const [phase, setPhase] = useState<Phase>("home");
  const [mood, setMood] = useState(0);
  const [text, setText] = useState("");
  const [kept, setKept] = useState<Kept | null>(null);
  const [last, setLast] = useState<Kept | null>(null);
  const [ready, setReady] = useState(false);
  const asking = useRef<AbortController | null>(null);
  const hurry = useRef<() => void>(() => {});
  const main = useRef<HTMLElement>(null);
  useOffline();

  /** The shape glides to its new place where the browser can do that, and simply appears there where it cannot. */
  const go = useCallback((change: () => void) => {
    if (!document.startViewTransition || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
    // The browser drops the glide when the tab is hidden or another one starts. The change itself still happens.
    document.startViewTransition(() => flushSync(change)).ready.catch(() => {});
  }, []);

  const show = useCallback((next: Kept) => {
    setKept(next);
    setMood(next.mood);
    setPhase("card");
  }, []);

  // The address says which screen is open, so the phone's back button leads home and a refresh stays put.
  useEffect(() => {
    const follow = () => {
      asking.current?.abort();
      const saved = read();
      setLast(saved);
      if (location.hash === "#card" && saved) show(saved);
      else if (location.hash === "#person") setPhase("person");
      else {
        // A refresh in the middle of the breath starts over.
        if (location.hash) history.replaceState(null, "", "/");
        setPhase("home");
      }
    };
    follow();
    addEventListener("popstate", follow);
    return () => removeEventListener("popstate", follow);
  }, [show]);

  useEffect(() => {
    scrollTo(0, 0);
    if (phase !== "home") main.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [phase]);

  const look = moods[mood];
  useEffect(() => {
    document.documentElement.style.background = look.page;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", look.page);
  }, [look]);

  const press = async () => {
    asking.current?.abort();
    const stop = (asking.current = new AbortController());
    const person = () => {
      history.replaceState(null, "", "#person");
      go(() => setPhase("person"));
    };
    if (location.hash) history.replaceState(null, "", "#breath");
    else history.pushState(null, "", "#breath");
    if (needsPerson(text)) return person();
    setReady(false);
    go(() => setPhase("breath"));

    const instead = (why: Told["why"]): Told => {
      const cards = spare[mood].filter(({ words }) => words !== kept?.told.words);
      return { ...cards[Math.floor(Math.random() * cards.length)], why };
    };
    const breath = Promise.race([wait(IN + OUT), new Promise<void>((resolve) => (hurry.current = resolve))]);
    let told: Told | null;
    try {
      const response = await fetch("/api/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mood, text }),
        signal: stop.signal
      });
      const body = await response.json();
      told = response.ok ? (body.needsPerson ? null : body) : instead(response.status === 429 ? "often" : "busy");
    } catch {
      told = instead(navigator.onLine ? "busy" : "offline");
    }
    if (stop.signal.aborted) return;
    if (!told) return person();
    setReady(true);
    await breath;
    if (stop.signal.aborted) return;
    const next = { mood, told, day: Date.now() };
    keep(next);
    history.replaceState(null, "", "#card");
    go(() => show(next));
  };

  const home = () => {
    history.pushState(null, "", "/");
    go(() => {
      setLast(read());
      setText("");
      setMood(0);
      setPhase("home");
    });
  };

  const able = mood > 0 || text.trim() !== "";
  return (
    <main
      ref={main}
      className={phase}
      style={{ "--page": look.page, "--card": look.card, "--ink": look.ink, "--body": look.body } as CSSProperties}
    >
      {phase === "home" && (
        <div className="ask">
          <h1 tabIndex={-1}>วันนี้ใจเป็นยังไง</h1>
          <p className="lead">
            <Phrases>ไม่ต้องตอบให้เก่งก็ได้ เลือกสักอย่าง แล้วรับข้อความเล็ก ๆ ไว้กอดใจ</Phrases>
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
            aria-label="อยากเล่าอะไรเพิ่มไหม ไม่เล่าก็ได้"
            aria-describedby="where"
            placeholder="อยากเล่าอะไรเพิ่มไหม ไม่เล่าก็ได้"
          />
          {text.length > MOST - 50 && <p className="note count">{text.length < MOST ? `พิมพ์ได้อีก ${MOST - text.length} ตัว` : "เต็มแล้ว เท่านี้ก็พอเข้าใจแล้วนะ"}</p>}
          <p className="note" id="where">
            {th("Gemini ของ Google จะอ่านที่คุณพิมพ์แล้วเขียนการ์ด และ Google อาจเก็บไว้พัฒนาบริการ ไม่ต้องใส่ชื่อใครนะ")}
          </p>
        </div>
      )}

      <button className="soft" disabled={phase !== "home" || !able} onClick={() => void press()} aria-hidden={phase !== "home"}>
        <Blob shape={phase === "home" ? shapes[mood] : round} mood={look} slow={phase === "breath"} />
        {phase === "home" && <span style={{ color: look.label }}>{able ? "กดลงมาเบา ๆ".replace(" ๆ", "\u00a0ๆ") : "เลือกที่ใกล้ใจที่สุด"}</span>}
      </button>

      {phase === "home" && last && (
        <button className="quiet last" onClick={() => (history.pushState(null, "", "#card"), go(() => show(last)))}>
          ดูการ์ดใบล่าสุด
        </button>
      )}

      {phase === "breath" && <Breath ready={ready} skip={() => hurry.current()} />}

      {phase === "card" && kept && (
        <>
          <article>
            <h1 tabIndex={-1}>
              <span className="name">{th(kept.told.name)}</span>
              <Phrases>{kept.told.words}</Phrases>
            </h1>
            <h2>ลองทำตอนนี้ ถ้าพอมีแรง</h2>
            <p>
              <Phrases>{kept.told.tiny}</Phrases>
            </p>
          </article>
          {kept.told.why && (
            <p className="note">
              <Phrases>{WHY[kept.told.why]}</Phrases>
            </p>
          )}
          <Keep key={kept.day} kept={kept}>
            {able && (
              <button className="quiet" onClick={() => void press()}>
                ขออีกใบ
              </button>
            )}
            <button className="quiet" onClick={home}>
              เลือกใหม่
            </button>
          </Keep>
          <div className="foot">
            <Install />
            <p className="note">
              <Phrases>ถ้าช่วงนี้ใจหนักจนอยากมีคนฟัง</Phrases>
              <span className="phrase">
                โทร <a href="tel:1323">1323</a> ได้เลยนะ
              </span>{" "}
              <Phrases>สายด่วนสุขภาพจิต ฟรี ทั้งวันทั้งคืน</Phrases>
            </p>
            <p className="note">
              <Phrases>{`${kept.told.why ? "การ์ดใบนี้เราเขียนเอง" : "การ์ดใบนี้ Gemini เขียน"} ตั้งใจให้เป็นเพื่อน ไม่ได้ตัดสินว่าคุณเป็นยังไง`}</Phrases>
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
            <span className="phrase">
              โทร <a href="tel:1669">1669</a> (ฉุกเฉิน)
            </span>{" "}
            <span className="phrase">
              หรือ <a href="tel:191">191</a> (ตำรวจ) ได้ทันที
            </span>{" "}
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

function Keep({ kept, children }: { kept: Kept; children: React.ReactNode }) {
  const [file, setFile] = useState<File | null>(null);
  const [showing, setShowing] = useState("");
  const { name, words, tiny } = kept.told;

  // Ready before the tap: phones only open the share sheet straight after one.
  useEffect(() => {
    let here = true;
    drawPicture(moods[kept.mood], kept.told, dateOf(kept.day))
      .then((picture) => here && setFile(new File([picture], "soft-reset.jpg", { type: "image/jpeg" })))
      .catch(() => {});
    return () => {
      here = false;
    };
  }, [kept]);
  useEffect(() => () => URL.revokeObjectURL(showing), [showing]);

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
    const url = URL.createObjectURL(file);
    // Browsers inside LINE and Instagram ignore downloads, so show the picture to press and hold.
    if (touch) return setShowing(url);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <>
      <div className="row">
        <button className="go" onClick={save} disabled={!file}>
          เก็บการ์ดไว้
        </button>
        {children}
      </div>
      {showing && (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="ภาพการ์ดของคุณ">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={showing} alt={`${name} ${words} ลองทำตอนนี้ ${tiny}`} />
          <p>กดค้างที่ภาพเพื่อบันทึกหรือส่งต่อ</p>
          <button className="go" autoFocus onClick={() => setShowing("")}>
            กลับไปที่การ์ด
          </button>
        </div>
      )}
    </>
  );
}
