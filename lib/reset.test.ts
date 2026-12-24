import { loadImage } from "@napi-rs/canvas";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/card/route";
import manifest from "@/app/manifest";
import { parseAnswer } from "@/lib/gemini";
import { needsPerson } from "@/lib/help";
import { allowed } from "@/lib/limit";
import { moods } from "@/lib/moods";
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
});

describe("someone who needs a person", () => {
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
  it.each(["อยากตาย", "คิดเรื่องฆ่าตัวตาย", "ไม่อยากมีชีวิตอยู่แล้ว", "อยากทำร้ายตัวเอง", "อยากหายไปจากโลกนี้", "ตาย ๆ ไปซะก็ดี", "I want to die", "ไม่อยากอยู่", "ไม่ อยาก อยู่ แล้ว", "อยากหายไปเลย", "ถ้าหลับแล้วไม่ต้องตื่นมาอีกก็ดี", "โดนแฟนทำร้าย"])(
    "hears %s",
    (text) => expect(needsPerson(text)).toBe(true)
  );
  it.each(["เหนื่อยจะตายอยู่แล้ว", "ไม่อยากไปทำงาน", "ไม่อยากอยู่ออฟฟิศดึก", "งานเยอะแทบตาย", "หิวจะตาย", "ไม่อยากตื่นเช้า", "อยากหายไปเที่ยวทะเล", "ซ้อมดนตรีหนัก"])("does not alarm on %s", (text) =>
    expect(needsPerson(text)).toBe(false)
  );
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

it("turns away a tiny step that loses something", () => {
  for (const tiny of ["ย้ายงานที่ค้างไปไว้ในถังขยะ", "เปิดแชตแล้วลบข้อความนั้น"])
    expect(() => parseAnswer(JSON.stringify({ ...good, tiny }))).toThrow();
  expect(parseAnswer(JSON.stringify({ ...good, tiny: "หลบสายตาจากจอสักหนึ่งนาที" }))).not.toBeNull();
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
