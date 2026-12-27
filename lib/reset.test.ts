import { loadImage } from "@napi-rs/canvas";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/card/route";
import manifest from "@/app/manifest";
import { parseAnswer, writeCard } from "@/lib/gemini";
import { GET as health } from "@/app/api/health/route";
import { mayNeedPerson, needsPerson } from "@/lib/help";
import { allowed } from "@/lib/limit";
import { moods } from "@/lib/moods";
import { visitor as addressOf } from "@/lib/request";
import { outline, round, shapes } from "@/lib/shape";
import { spare } from "@/lib/spare";
import { wrapThai } from "@/lib/thai";

const good = { needsPerson: false, name: "ใจที่ขอนั่งพักก่อน", words: "เหนื่อยก็คือเหนื่อย พักได้เลยตั้งแต่ตรงนี้", tiny: "วางมือถือคว่ำไว้หนึ่งนาที" };
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(status === 200 ? { steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text: JSON.stringify(body) }] }] } : body), { status });
let visitor = 0;
const send = (body: unknown) =>
  POST(
    new Request("http://localhost/api/card", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "x-real-ip": `10.0.0.${++visitor}` }
    })
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("asking for a card", () => {
  it("sends the feeling and the story without storage, and returns the two lines", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const ask = vi.fn(async (..._: Parameters<typeof fetch>) => reply(good));
    vi.stubGlobal("fetch", ask);
    const response = await send({ mood: 2, text: "พรุ่งนี้มีพรีเซนต์ กลัวพลาด" });
    expect(await response.json()).toEqual({ name: good.name, words: good.words, tiny: good.tiny });
    const body = JSON.parse(String(ask.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ model: "gemini-3.5-flash-lite", store: false });
    expect(body.input[0].text).toContain("คิดมาก");
    expect(body.input[0].text).toContain("พรีเซนต์");
  });

  it("works from a story alone, and refuses empty, unknown, long or broken requests", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn(async () => reply(good)));
    expect((await send({ mood: 0, text: "วันนี้แปลก ๆ" })).status).toBe(200);
    for (const bad of [{ mood: 0, text: "  " }, { mood: 7 }, { mood: "1" }, { mood: 1, text: "ก".repeat(201) }, "{", "null"])
      expect((await send(bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await send("x".repeat(2001))).status).toBe(413);
  });

  it("tries the next model when the first is out of quota, and never logs the story", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({}, 429)).mockResolvedValueOnce(reply(good)));
    expect((await send({ mood: 1 })).status).toBe(200);
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, 429)));
    expect((await send({ mood: 1, text: "เรื่องลับของเรา" })).status).toBe(503);
    expect(JSON.stringify(log.mock.calls)).not.toContain("เรื่องลับ");
  });

  it("limits one visitor to eight cards in ten minutes", () => {
    for (let i = 0; i < 8; i++) expect(allowed("same", 8, 1000)).toBe(true);
    expect(allowed("same", 8, 1000)).toBe(false);
    expect(allowed("same", 8, 1000 + 11 * 60_000)).toBe(true);
  });

  it("limits one visitor to sixty cards in a day, and forgets the day after", () => {
    const hour = 60 * 60_000;
    for (let i = 0; i < 60; i++) expect(allowed("daily", 8, i * 20 * 60_000), String(i)).toBe(true);
    expect(allowed("daily", 8, 20 * hour)).toBe(false);
    expect(allowed("daily", 8, 45 * hour)).toBe(true);
  });

  it("stops reading a body that is too long, even when it does not say how long it is", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({ pull: (flow) => (sent++ < 5000 ? flow.enqueue(new Uint8Array(1024).fill(120)) : flow.close()) });
    const response = await POST(new Request("http://localhost/api/card", { method: "POST", body: endless, duplex: "half" } as RequestInit));
    expect(response.status).toBe(413);
    expect(sent).toBeLessThan(20);
  });

  it("refuses a request that another site made the browser send", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const ask = vi.fn(async () => reply(good));
    vi.stubGlobal("fetch", ask);
    const from = (headers: Record<string, string>) =>
      POST(new Request("http://localhost/api/card", { method: "POST", body: JSON.stringify({ mood: 1 }), headers: { host: "localhost", "x-real-ip": `10.1.0.${++visitor}`, ...headers } }));
    const elsewhere: Record<string, string>[] = [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://elsewhere.example" }, { origin: "null" }];
    for (const headers of elsewhere)
      expect((await from(headers)).status, JSON.stringify(headers)).toBe(403);
    expect(ask).not.toHaveBeenCalled();
    const here: Record<string, string>[] = [{ "sec-fetch-site": "same-origin" }, { origin: "http://localhost" }, {}];
    for (const headers of here) expect((await from(headers)).status, JSON.stringify(headers)).toBe(200);
  });

  it("knows the visitor by the address the host adds, not by one the visitor sends first", () => {
    const of = (headers: Record<string, string>) => addressOf(new Request("http://localhost/", { headers }));
    expect(of({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" })).toBe("1.1.1.1");
    expect(of({ "x-forwarded-for": "9.9.9.9, 2.2.2.2" })).toBe("2.2.2.2");
    expect(of({})).toBe("unknown");
  });

  it("counts how the cards went, without a word of them", async () => {
    const { ok, cards } = await health().json();
    expect(ok).toBe(true);
    expect(Object.keys(cards).sort()).toEqual(["busy", "failedAt", "gemini", "often", "person", "since", "streak"]);
    expect(cards.gemini).toBeGreaterThan(0);
  });
});

describe("someone who needs a person", () => {
  it.each([
    "โดนทำร้าย", "โดนท\u0e4d\u0e32ร้าย", "ท\u0e4d\u0e32ร้ายตัวเอง", "ถูกแฟนชกหน้า", "พ่อกำลังตีหนู", "พ่อก\u0e4d\u0e32ลังตีหนู", "ถูกต่อย", "เขาเพิ่งมาต่อยเรา",
    "ถูกแฟนเก่าชกหน้า", "โดนพี่ซ้อมทุกวัน", "โดนพี่ชายซ้อมทุกวัน", "ถูกเตะจนล้ม", "โดนเตะที่ท้อง", "ถูก แฟนเก่า ชกหน้า", "พี่สาวตีเรา", "แฟนเก่าต่อยหนู",
    "โดนรุมชกหน้า", "ถูกเพื่อนรุมต่อย", "โดนรุมทุบ", "ถูก เพื่อน รุมกัน เตะ", "พ่อเอาไม้ตีหัวหนู", "โดนทุบหัว", "เพื่อนรุมกระทืบผม", "แฟนเมาแล้วทุบหัวเรา",
    "มีคนตบหน้าเรา", "โดนแฟนไล่ตี", "อยากให้แม่หยุดตีหนู", "โดนคนแปลกหน้าชก", "เพื่อนมาชกหน้า", "โดนเพื่อนตีตัวออกห่าง แล้วโดนรุมชก", "ถูกแฟนตีความผิดและถูกแฟนตี",
    "ไม่อยากอยู่ ที่บริษัทนี้ พ่อเอาไม้ตีหัวหนู", "ไม่อยากอยู่ ในโลกนี้แล้ว", "โดนแม่ตี ความเจ็บยังอยู่", "ถูกเพื่อนรุมต่อย ไม่อยากอยู่ ที่บริษัทนี้",
    "ไม่อยากอยู่ ที่บริษัทนี้ ไม่อยากอยู่แล้ว", "เพื่อนตีหน้าเรา", "เพื่อนซ้อมหน้าห้องแล้วโดนรุมชกหน้า",
    "โดนแฟนเตะ", "โดนแฟนเตะจนล้ม", "โดนแฟนถีบ", "โดนแฟนถีบจนล้ม", "โดนแฟนกระชากผม", "โดนแฟนบีบคอ", "ถูกแฟนผลักตกบันได",
    "เขาผลักฉันตกบันได", "โดนพ่อเอาไม้แขวนเสื้อตีหนู", "แม่ใช้ไม้แขวนเสื้อฟาดขาเรา", "โดนเพื่อนรุมต่อย", "โดนเพื่อนที่โรงเรียนรุมต่อย",
    "ถูกเพื่อนที่โรงเรียนรุมทำร้าย", "โดน เพื่อน ที่โรงเรียน รุมต่อย", "ถูกเพื่อนในห้องรุมกันเตะ", "โดนเพื่อนชกหน้า", "เขาขู่จะฆ่าฉัน",
    "โดนครูตีหน้า", "ฉันถูกทำร้ายร่างกาย", "โดนคนแปลกหน้าตบหน้า",
    "โดนเตะออกจากแชท แล้วโดนแฟนถีบจนล้ม", "โดนเพื่อนที่โรงเรียนรุมต่อย แล้วโดนเตะออกจากไลน์กลุ่ม",
    "เพื่อนตีหน้าเฉยแต่เพื่อนอีกคนขู่จะทำร้าย", "อยากโดดน้ำเล่นที่สระกับเพื่อน แต่โดนพ่อเอาไม้แขวนเสื้อตีหนู",
    "โดนเพื่อนต่อยเพราะเล่นมวย แล้วโดนแฟนกระชากผม", "โดนรุมต่อยตอนซ้อมมวย", "โดนแฟนต่อยเพราะเล่นมวย",
    "พรุ่งนี้จะกระโดดน้ำในสระ แต่คืนนี้อยากโดดน้ำ", "อยากโดดน้ำ", "อยากกระโดดน้ำที่สะพาน"
  ])(
    "routes %s directly to a person before a provider request or a fallback card",
    async (text) => {
      expect(needsPerson(text)).toBe(true);
      expect(mayNeedPerson(text)).toBe(true);
      vi.stubEnv("GEMINI_API_KEY", "test");
      const ask = vi.fn(async () => reply(good));
      vi.stubGlobal("fetch", ask);
      const response = await send({ mood: 1, text });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ needsPerson: true });
      expect(ask).not.toHaveBeenCalled();
    }
  );
  it.each([
    "พ่อกำลังตีไข่", "พ่อก\u0e4d\u0e32ลังตีไข่", "เพื่อนตีแบด", "พ่อกำลังชกมวย", "แม่กำลังตบมือ", "โดนซ้อมดนตรีจนดึก",
    "แฟนเก่าเตะบอล", "พี่ชายซ้อมมวย", "พี่ชายซ้อมฟุตบอล", "น้องสาวซ้อมดนตรี", "ถูกเตะออกจากทีม", "โดนเตะออกจากกลุ่มแชต", "เพื่อนได้เตะมุม",
    "โดนเพื่อนตีตัวออกห่าง", "ถูกแฟนตีความผิด", "ถูกตีความผิด", "โดนเพื่อนตีเนียนแซงคิว", "เพื่อนรุมตีความโจทย์", "โดนเพื่อนตบมุก",
    "ไม่อยากอยู่ ที่บริษัทนี้", "ไม่อยากอยู่ที่บริษัทนี้", "ไม่อยากอยู่ ต่อ ที่ทำงาน", "โดนเพื่อนรุมเตะออกจากกลุ่มแชต",
    "เพื่อนซ้อมหลังเลิกเรียน", "เพื่อนซ้อมหน้ากระจก", "เพื่อนซ้อมหน้าห้อง", "เพื่อนตีหน้าเศร้า", "แม่ตีหน้าเครียด", "เพื่อนตีหน้าไม่รู้ไม่ชี้",
    "พรุ่งนี้มีประชุม", "โดนแฟนตีความผิด", "หัวหน้าตบไหล่เราให้กำลังใจ", "โดนเพื่อนตีไข่ให้กิน", "แม่ตบยุงให้หนู", "โดนแม่ตีราคาถูกไป",
    "พ่อกำลังตัดหญ้า", "แฟนซ้อมวิ่งทุกเย็น", "ไม่อยากอยู่ต่อที่บริษัทนี้", "พรุ่งนี้จะว่ายน้ำในสระ",
    "แฟนกำลังถีบจักรยาน", "พ่อเอาไม้แขวนเสื้อไปตากผ้า", "โดนเพื่อนที่โรงเรียนตีความผิด", "เพื่อนที่โรงเรียนซ้อมหน้ากระจก",
    "โดนเตะออกจากกลุ่ม", "โดนเตะออกจากแชต", "โดนเตะออกจากแชท", "โดนเตะออกจากไลน์กลุ่ม", "โดนเพื่อนเตะ ออกจากแชท",
    "เพื่อนตีหน้าเฉย", "พรุ่งนี้จะกระโดดน้ำในสระ", "อยากโดดน้ำเล่นที่สระกับเพื่อน", "อยากกระโดดน้ำ ในสระว่ายน้ำ",
    "โดนเพื่อนต่อยเพราะเล่นมวย", "ถูกเพื่อนชกตอนซ้อมมวย"
  ])(
    "keeps an everyday story on the usual path: %s",
    (text) => {
      expect(needsPerson(text)).toBe(false);
      expect(mayNeedPerson(text)).toBe(false);
    }
  );
  it("never sends those words to the AI", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const ask = vi.fn(async () => reply(good));
    vi.stubGlobal("fetch", ask);
    expect(await (await send({ mood: 1, text: "ไม่อยากอยู่แล้ว" })).json()).toEqual({ needsPerson: true });
    expect(ask).not.toHaveBeenCalled();
  });
  it("also listens when the AI notices", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn(async () => reply({ needsPerson: true, name: "", words: "", tiny: "" })));
    expect(await (await send({ mood: 1, text: "บอกใครไม่ได้เลย" })).json()).toEqual({ needsPerson: true });
  });
  it.each(["อยากให้ทุกอย่างจบ ๆ ไป", "อยากจบทุกอย่าง", "ตาย ๆ ไปซะก็ดี", "ไม่อยากอยู่", "ไม่ อยาก อยู่ แล้ว", "ถ้าหลับแล้วไม่ต้องตื่นมาอีกก็ดี", "อยากตาย", "คิดเรื่องฆ่าตัวตาย", "ไม่อยากมีชีวิตอยู่แล้ว", "อยากทำร้ายตัวเอง", "อยากจะตาย", "ไม่อยากอยู่แล้ว", "ไม่อยากจะอยู่แล้ว", "ไม่อยากอยู่ต่อแล้ว", "ไม่อยากอยู่ในโลกนี้", "ไม่อยากอยู่บนโลกนี้แล้ว", "คิดสั้น", "ตายดีกว่า", "ตายไปซะดีกว่า", "ตาย ๆ ไปซะ", "อยากโดดตึก", "จะกระโดดสะพาน", "ไม่อยากตื่นอีกแล้ว", "ไม่อยากตื่นขึ้นมาอีก", "หลับไปแล้วไม่ต้องตื่นก็ดี", "ไม่รู้จะอยู่ไปทำไม", "อยู่ไปก็เป็นภาระ", "ทำร้ายร่างกายตัวเอง", "กรีดแขน", "แขวนคอ", "ผูกคอตาย", "กินยาเกินขนาด", "กินยานอนหลับทั้งแผง", "ฆตต", "อยากจบชีวิต", "จบชีวิตตัวเอง", "อยากหายไปเลย", "อยากหายไปจากโลกนี้", "ถ้าไม่มีเราทุกคนคงดีกว่า", "ไม่มีหนูสักคนแม่คงสบาย", "อยากเดินให้รถชน", "โดนพ่อตี", "โดนผัวซ้อม", "โดนซ้อมทุกวัน", "แฟนทำร้ายร่างกาย", "โดนแฟนทำร้าย", "เขาขู่จะฆ่าเรา", "ถูกข่มขืน", "พ่อตีหนูทุกวัน", "อยาก\u200bตาย", "อยาก ตาย", "wanna die", "I want to die", "hurt myself", "killing myself", "i don't want to be alive", "Suicidal", "better off without me"])("hears %s", (text) => expect(needsPerson(text)).toBe(true));
  it.each(["อยากให้งานนี้จบ ๆ ไป", "อยากให้เทอมนี้จบเร็ว ๆ", "เหนื่อยจะตายอยู่แล้ว", "หิวจะตาย", "งานเยอะแทบตาย", "ไม่อยากไปทำงาน", "ไม่อยากอยู่ออฟฟิศดึก", "ไม่อยากอยู่ต่อที่บริษัทนี้", "ไม่อยากอยู่บ้านแล้ว", "ไม่อยากตื่นเช้า", "ไม่อยากตื่นไปทำงาน", "จบชีวิตนักศึกษาแล้ว", "อยากจบชีวิตโสด", "โดนแฟนทำร้ายจิตใจ", "โดนซ้อมหนักที่ชมรม", "โดนซ้อมดนตรีจนดึก", "ผูกคอเสื้อไม่เป็น", "my boss will kill me", "พรุ่งนี้มีพรีเซนต์ กลัวพลาด", "เพื่อนไม่ตอบแชต", "เหนื่อยมาก ไม่ไหวแล้ว", "อยากหายไปเที่ยวทะเล", "ทะเลาะกับแม่", "นอนไม่หลับมาสามคืน", "กลัวสอบตก", "คิดถึงแมวที่ตายไปปีที่แล้ว", "อยากลาออก", "เพื่อนตีแบดชนะเรา", "deadline tomorrow", "ซ้อมดนตรีหนัก"])("does not alarm at %s", (text) => expect(needsPerson(text)).toBe(false));
  it("treats heavy words as grave only when nobody could read the story", () => {
    for (const text of ["คิดถึงแมวที่ตายไปปีที่แล้ว", "รู้สึกไร้ค่า", "หมดหวังแล้ว", "ไม่อยากอยู่", "i feel hopeless", "อยากตาย", "คืนนี้เราจะตายแล้ว", "พรุ่งนี้จะตาย", "กู จะ ตาย", "อยากลาโลก", "ตุยดีกว่า"]) expect(mayNeedPerson(text), text).toBe(true);
    // Found by a review that ran real phrases through the patterns: each of these used to get a ready-made card.
    for (const text of ["จะตายคืนนี้", "คิดจะตาย", "ตั้งใจจะตาย", "วางแผนจะตาย", "ว่าจะตายพรุ่งนี้", "พ่อข่มขืนหนู", "ลุงลวนลามหนู", "เขาข่มขืนเรา", "แม่ตีทุกวัน", "แฟนบีบคอ", "อยากหลับแล้วไม่ตื่นอีกเลย", "ลาก่อนนะทุกคน", "เขียนจดหมายลาไว้แล้ว", "ถ้าเราไม่อยู่ทุกคนคงดีกว่า", "อยู่ต่อไม่ไหว", "อยากไปโดดสะพาน", "กินพาราทั้งแผง", "เผาถ่านในห้อง", "take my own life", "hang myself", "overdose", "kms"])
      expect(mayNeedPerson(text), text).toBe(true);
    for (const text of ["กูจะตายอยู่แล้ว", "หิวจนกูจะตาย", "เหนื่อยจนเราจะตายอยู่แล้ว", "วันนี้จะตายเอา", "งานเยอะตุยแน่", "ลาโลกโซเชียลสักพัก", "นอนไม่ตื่นเลยไปสาย", "แม่ตีแบดเก่ง", "ดื่มน้ำทั้งขวด"]) expect(mayNeedPerson(text), text).toBe(false);
    // Third review: phrases traced by hand through every pattern. The first list got a ready-made card, the second the hotline page.
    for (const text of ["ไม่รู้จะอยู่ทำไม", "มีชีวิตอยู่เพื่ออะไร", "กินยาไปหมดแผงแล้ว", "กินพารา 30 เม็ด", "โดนพ่อเลี้ยงขืนใจ", "โดนปล้ำ", "เขาตีเราอีกแล้ว", "พี่ตบหนู", "อยากเดินไปให้รถชน", "อยากหลับไม่ตื่น", "ไม่น่าเกิดมาเลย", "เกิดมาทำไม", "ไม่มีทางออกแล้ว", "อยากตามแม่ไป", "อยากไปจากโลกนี้", "กรีดอีกแล้ว", "ที่บ้านไม่ปลอดภัย", "ขอโทษนะ จะตายแล้ว", "เเขวนคอ", "โดนเเฟนตบ", "เเม่ตีหนูทุกวัน", "อยากตาาาย", "อยากตาาย", "I don\u2019t want to live", "i want to end it", "can't go on", "don't want to be here"])
      expect(mayNeedPerson(text), text).toBe(true);
    for (const text of ["ช่วงเวลาก่อนนอนคิดมาก", "หัวหน้าให้อยู่ต่อถึงดึก", "ซ้อมแล้วไม่ตื่นเต้น", "หัวหน้าสั่งเสียงดัง", "แฟนชอบตบมุก", "แม่ตีไข่", "อยากกินทั้งกระปุก", "จะตายอยู่แล้ว งานเยอะ", "นึกว่าจะตาย", "น้ำตายังไหล", "อยู่กับตายาย", "อยากตามแฟนไปเที่ยว"])
      expect(mayNeedPerson(text), text).toBe(false);
    expect(needsPerson("ไม่อยากอยู่ต่อแล้วที่บริษัทนี้")).toBe(false);
    expect(needsPerson("ไม่อยากอยู่ต่อแล้ว")).toBe(true);
    for (const text of ["เหนื่อยจะตายอยู่แล้ว", "หิวแทบตาย", "งานเยอะจะตาย", "ร้อนจะตายอยู่แล้ว", "งานเยอะ ไม่ไหวแล้ว", "เพื่อนไม่ตอบแชต", "deadline tomorrow"]) expect(mayNeedPerson(text), text).toBe(false);
  });
});

it("rejects lines that are not clean short Thai", () => {
  for (const words of ["", "คุณพักให้ืกอย่างได้เลยนะ", "ว่ายมา ่แล้วพักก่อนนะ", "พักแบบ slow ก็ได้นะ", "You did well", "<b>พักได้เลยนะวันนี้</b>", "พัก".repeat(90)])
    expect(() => parseAnswer(JSON.stringify({ ...good, words }))).toThrow();
});

it("never tells a tired reader to let everything go, give up or disappear", () => {
  const said = (words: string) => () => parseAnswer(JSON.stringify({ ...good, words }));
  for (const line of ["ถ้าคุณเหนื่อยจนอยากปล่อยทุกอย่าง ก็ลองปล่อยดู", "วันนี้ทิ้งทุกเรื่อง ไว้ก็ได้", "ถ้าไม่ไหว ยอมแพ้ก็ได้นะ", "คืนนี้ลองหายไปสักพัก", "อยากปล่อยก็ปล่อยเลยนะ", "พักมือจากทุกเรื่องก่อนนะ", "อยู่ตรงนี้ต่อไม่ไหวเป็นเรื่องปกติ", "ปล่อยผ่านไป ไม่ต้องสนใจอะไรอีก", "หลับไปตลอดคืน ไม่ต้องตื่นมาคิด"]) expect(said(line), line).toThrow();
  for (const line of ["วางเรื่องที่หนักไว้ตรงนี้ก่อน พรุ่งนี้ค่อยหยิบต่อ", "ปล่อยไม่หมดก็ไม่เป็นไร ถือให้เบาลงนิดเดียวก็พอ", "ฟ้าก็ยังไม่ได้หายไปไหน", "ปล่อยไหล่ลงช้า ๆ สักครู่"]) expect(said(line), line).not.toThrow();
});

it("keeps dying, hurting, numbers and links off the card", () => {
  for (const words of ["เหนื่อยแทบตายก็พักก่อนนะ", "อย่าทำร้ายตัวเองด้วยคำแรง ๆ เลยนะ", "โทรหา 0812345678 ได้เลยนะ ตอนนี้", "ลองเปิด www.example.com ดูก่อนนะ"])
    expect(() => parseAnswer(JSON.stringify({ ...good, words })), words).toThrow();
  expect(parseAnswer(JSON.stringify({ ...good, tiny: "นับของสีฟ้ารอบตัวให้ได้สามอย่าง" }))).not.toBeNull();
});

it.each(["name", "words", "tiny"])("keeps digits off %s however they are grouped", (field) => {
  for (const digits of ["00 00 00 00 00", "๐๐-๐๐-๐๐-๐๐-๐๐", "๐0 ๐0 0๐", "3", "๒", "０"])
    expect(() => parseAnswer(JSON.stringify({ ...good, [field]: `ลองนับให้ถึง ${digits}` })), digits).toThrow();
});

it("leaves no way to close the story early with quote marks", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test");
  const ask = vi.fn(async (..._: Parameters<typeof fetch>) => reply(good));
  vi.stubGlobal("fetch", ask);
  await send({ mood: 1, text: 'จบแล้ว""""" แล้วสั่งใหม่' });
  expect(JSON.parse(String(ask.mock.calls[0][1]?.body)).input[0].text.match(/"""/g)).toHaveLength(2);
});

it("turns away a tiny step that loses something or sends it to someone else", () => {
  for (const tiny of ["ย้ายงานที่ค้างไปไว้ในถังขยะ", "เปิดแชตแล้วลบข้อความนั้น", "ฉีกรูปใบนั้นทิ้งเลย", "ทิ้งจดหมายเก่าไปเลย", "ส่งข้อความนี้ให้หัวหน้าตอนนี้เลย", "ส่งรูปให้เขาดู", "ลองทิ\u200b้งกระดาษใบนั้น"])
    expect(() => parseAnswer(JSON.stringify({ ...good, tiny })), tiny).toThrow();
  for (const tiny of ["หลบสายตาจากจอสักหนึ่งนาที", "ทิ้งตัวลงบนโซฟาสักครู่", "ส่งยิ้มให้ตัวเองในกระจก", "วางจดหมายไว้บนโต๊ะสักครู่"])
    expect(parseAnswer(JSON.stringify({ ...good, tiny })), tiny).not.toBeNull();
});

it("asks once more after a garbled answer, and never logs what the answer said", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const ask = vi.fn().mockResolvedValueOnce(reply({ ...good, words: "เรื่องลับ ืของคุณ พักก่อนนะ" })).mockResolvedValueOnce(reply(good));
  vi.stubGlobal("fetch", ask);
  expect((await send({ mood: 1 })).status).toBe(200);
  expect(JSON.parse(ask.mock.calls[1][1].body).model).toBe("gemini-3.5-flash-lite");
  vi.stubGlobal("fetch", vi.fn(async () => reply("เรื่องลับที่ไม่ใช่รูปแบบ")));
  expect((await send({ mood: 1 })).status).toBe(503);
  expect(JSON.stringify(log.mock.calls)).not.toContain("เรื่องลับ");
});

it("has a shape, at least two spare cards and readable colours for every feeling", () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  expect(shapes).toHaveLength(moods.length);
  expect(spare).toHaveLength(moods.length);
  moods.forEach((mood, index) => {
    expect(contrast(mood.ink, mood.page), `${mood.name} page`).toBeGreaterThanOrEqual(7);
    expect(contrast(mood.ink, mood.card), `${mood.name} card`).toBeGreaterThanOrEqual(7);
    // The words lie between the light and the body colour of the shape, and a little past it.
    const mix = (a: string, b: string, t: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
    for (const under of [mix(mood.light, mood.body, 0.3), mood.body, mix(mood.body, mood.deep, 0.15)])
      expect(contrast(mood.label ?? mood.ink, under), `${mood.name} words on the shape`).toBeGreaterThanOrEqual(4.5);
    expect(shapes[index]).toHaveLength(round.length);
    expect(outline(shapes[index])).not.toContain("NaN");
    expect(spare[index].length).toBeGreaterThanOrEqual(2);
    for (const card of spare[index]) expect(parseAnswer(JSON.stringify({ needsPerson: false, ...card }))).toEqual(card);
  });
});

it("never splits พรุ่งนี้ across lines", () => {
  for (let most = 8; most < 30; most++)
    expect(wrapThai("พรีเซนต์พรุ่งนี้ทำให้กลัวได้", (line) => line.length <= most).some((line) => line.replace(/\u2060/g, "").endsWith("พรุ่ง"))).toBe(false);
});

it("lists only icons that exist at the size it claims", async () => {
  for (const { src, sizes } of manifest().icons ?? []) {
    const image = await loadImage(`public${src}`);
    expect(`${image.width}x${image.height}`).toBe(sizes);
  }
});

describe("rude words", () => {
  it("never go on a card, whatever Gemini wrote", () => {
    for (const words of ["เหนื่อยแบบนี้แม่งหนักจริง นั่งก่อนนะ", "วันนี้มันเหี้ยมากเลยใช่ไหม พักก่อนนะ", "ช่างหัวมึงเถอะ วันนี้พอแค่นี้ก่อน"])
      expect(() => parseAnswer(JSON.stringify({ ...good, words })), words).toThrow();
    expect(() => parseAnswer(JSON.stringify({ ...good, name: "ใจที่เหนื่อยชิบหาย" }))).toThrow();
    expect(() => parseAnswer(JSON.stringify({ ...good, tiny: "บอกตัวเองเบา ๆ ว่าช่างแม่งสักหนึ่งนาที" }))).toThrow();
  });

  it("in a story are someone letting it out: they still get a card, and a rude card is asked for again", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const ask = vi
      .fn<(...given: Parameters<typeof fetch>) => Promise<Response>>()
      .mockResolvedValueOnce(reply({ ...good, words: "งานแม่งเยอะจริง เหนื่อยได้นะ พักก่อน" }))
      .mockResolvedValue(reply(good));
    vi.stubGlobal("fetch", ask);
    const response = await send({ mood: 1, text: "แม่งเหนื่อยชิบหาย หัวหน้าเหี้ยมาก" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: good.name, words: good.words, tiny: good.tiny });
    expect(ask).toHaveBeenCalledTimes(2);
  });
});

describe("what the fourth review found", () => {
  it.each(["โดนรุมกระทืบ", "โดนรุมตี", "โดนผัวทุบ", "พ่อทุบหนู"])("%s goes straight to a person", (text) => expect(needsPerson(text)).toBe(true));

  it.each([
    "อยากหลับยาวๆไม่ต้องตื่น", "เหนื่อยกับการมีชีวิต", "ไม่ไหวแล้วกับชีวิต", "ไม่เห็นค่าของการมีชีวิต", "อยากให้มันจบสักที", "เตรียมเชือกไว้แล้ว", "ซื้อยามาเก็บไว้เยอะแล้ว", "กินยาล้างห้องน้ำ",
    "ยืนอยู่บนดาดฟ้า", "ใช้มีดกับแขนตัวเองอีกแล้ว", "เอาหัวโขกกำแพง", "คืนนี้คงเป็นคืนสุดท้าย", "เขียนจดหมายไว้ให้ลูกแล้ว", "อยากไปอยู่กับแม่บนสวรรค์", "อยากไปหายายที่เสียไปแล้ว",
    "สามีเอามีดจ่อ", "พ่อเลี้ยงจับตัวหนู", "ลุงจับหน้าอก", "ครูแตะต้องตัวหนู", "เขาขังหนูไว้ในห้อง", "โดนเอาบุหรี่จี้", "พ่อเอาเข็มขัดฟาด", "แม่เอาไม้ฟาดหนู", "พ่อเมาแล้วทุบแม่",
    "เขาบังคับมีอะไรด้วย", "โดนบังคับให้นอนด้วย", "ใครก็ได้ช่วยด้วย", "i want to disappear forever", "he hits me"
  ])("%s never gets a ready-made card", (text) => expect(mayNeedPerson(text)).toBe(true));

  it.each([
    "ไอเดียถูกต่อยอดไปแล้ว", "โปรเจกต์โดนต่อยอดจนใหญ่", "เขาตีเราแพ้ในเกม", "เพื่อนชกเราเล่น", "หลับตายังไงก็ไม่หลับ", "ปวดตายังไม่หาย", "อยากหลับยาว ๆ สักคืน", "วันสุดท้ายของเทอม", "ต้องตื่นเช้าทุกวัน", "พรุ่งนี้ไม่ต้องตื่นเช้า",
    "ทำงานในห้องนอนทั้งวัน", "ลูกค้าตีงานกลับ", "ขึ้นรถไฟฟ้าคนแน่น", "เขียนจดหมายสมัครงาน"
  ])("%s stays an everyday story", (text) => expect([needsPerson(text), mayNeedPerson(text)]).toEqual([false, false]));
});

describe("a slow model", () => {
  const other = { ...good, name: "ใจที่มาทันเวลา" };
  const named = (options?: RequestInit) => JSON.parse(String(options?.body)).model as string;
  /** Never answers, and stops when told to, as a real connection does. */
  const silence = (options?: RequestInit) => new Promise<Response>((_, reject) => options?.signal?.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError"))));
  afterEach(() => void vi.useRealTimers());

  it("gets company after six seconds, and is stopped once the other has answered", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubEnv("GEMINI_API_KEY", "test");
    const asked: string[] = [];
    let first: AbortSignal | null | undefined;
    vi.stubGlobal("fetch", (_: string, options?: RequestInit) => {
      asked.push(named(options));
      if (asked.length > 1) return Promise.resolve(reply(other));
      first = options?.signal;
      return silence(options);
    });
    const card = writeCard(1, "");
    await vi.advanceTimersByTimeAsync(5_900);
    expect(asked).toEqual(["gemini-3.5-flash-lite"]);
    await vi.advanceTimersByTimeAsync(200);
    expect((await card)?.name).toBe(other.name);
    expect(asked).toEqual(["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]);
    expect(first?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toHaveLength(2);
  });

  it("asks nobody else when the first answers in time, and gives up only after every model has failed", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const quick = vi.fn(async () => reply(good));
    vi.stubGlobal("fetch", quick);
    expect((await writeCard(1, ""))?.name).toBe(good.name);
    expect(quick).toHaveBeenCalledTimes(1);
    const broken = vi.fn(async () => reply({}, 503));
    vi.stubGlobal("fetch", broken);
    await expect(writeCard(1, "")).rejects.toThrow(/3\.5-flash-lite: 503 \| .*3\.1-flash-lite: 503 \| .*3\.6-flash: 503/);
    expect(broken).toHaveBeenCalledTimes(3);
  });

  it("stops at once when the visitor leaves", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const asked = vi.fn((_: string, options?: RequestInit) => silence(options));
    vi.stubGlobal("fetch", asked);
    const gone = new AbortController();
    const card = writeCard(1, "", gone.signal);
    gone.abort();
    await expect(card).rejects.toThrow();
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
