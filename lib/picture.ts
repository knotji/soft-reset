import type { Card } from "@/lib/gemini";
import type { Mood } from "@/lib/moods";
import { drawQr } from "@/lib/qr";
import { outline, round } from "@/lib/shape";
import { siteName, siteUrl } from "@/lib/site";
import { wrapThai } from "@/lib/thai";

const W = 1080;
const H = 1920;
// 216 px gives squares of 6 px with a white edge three and a half squares wide, enough on the dark night card too.
const QR = 216;
// The card ends above the QR code, which itself stays above what Instagram covers at the foot of a story.
const LOWEST = H - 200 - QR - 36;

/** The picture people keep: the calm round shape resting behind the card. 1080x1920. */
export async function drawPicture(mood: Mood, card: Card, date: string): Promise<Blob> {
  await Promise.all(["500 40px Kodchasan", "600 40px Kodchasan"].map((font) => document.fonts.load(font, "ใจ a")));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const x = canvas.getContext("2d")!;
  x.fillStyle = mood.page;
  x.fillRect(0, 0, W, H);

  const lines = (text: string, font: string) => {
    x.font = font;
    const within = (width: number) => wrapThai(text, (line) => x.measureText(line).width <= width);
    let best = within(W - 304);
    // Narrow the lines while their number stays the same, so the last one is never a lonely word.
    for (let width = W - 324; width > 400; width -= 20) {
      const next = within(width);
      if (next.length > best.length) break;
      best = next;
    }
    return best;
  };
  let size = 82;
  let name: string[];
  let words: string[];
  let tiny: string[];
  let small: number;
  let tall: number;
  do {
    size -= 2;
    small = Math.round(size * 0.62);
    name = lines(card.name, `500 ${small}px Kodchasan`);
    words = lines(card.words, `600 ${size}px Kodchasan`);
    tiny = lines(card.tiny, `500 ${small}px Kodchasan`);
    tall = 96 + name.length * small * 1.7 + 10 + words.length * size * 1.55 + 60 + small * 1.7 + tiny.length * small * 1.7 + 70;
  } while (tall > LOWEST - 600 && size > 30);

  // Instagram covers the top and the lowest part of a story, so everything stays between them.
  const top = Math.max(600, Math.min(760, LOWEST - tall));
  const size1 = 300;
  x.save();
  x.translate(W / 2, top - 150);
  x.scale(size1, size1);
  const shade = x.createRadialGradient(-0.28, -0.52, 0, -0.28, -0.52, 1.72);
  shade.addColorStop(0, mood.light);
  shade.addColorStop(0.5, mood.body);
  shade.addColorStop(1, mood.deep);
  x.fillStyle = shade;
  x.fill(new Path2D(outline(round)));
  x.restore();

  x.fillStyle = mood.card;
  x.beginPath();
  // iPhones on iOS 15 have no roundRect. A card with square corners is better than no picture.
  if (typeof x.roundRect === "function") x.roundRect(80, top, W - 160, tall, 72);
  else x.rect(80, top, W - 160, tall);
  x.fill();

  x.fillStyle = mood.ink;
  let at = top + 96 + small * 0.4;
  x.font = `500 ${small}px Kodchasan`;
  for (const line of name) {
    x.fillText(line, 152, at, W - 304);
    at += small * 1.7;
  }
  at += 10 + size * 0.85 - small * 0.4;
  x.font = `600 ${size}px Kodchasan`;
  for (const line of words) {
    x.fillText(line, 152, at, W - 304);
    at += size * 1.55;
  }
  at += 60 - size * 0.85 + small * 0.4;
  x.font = `600 ${small}px Kodchasan`;
  x.fillText("ลองทำตอนนี้", 152, at);
  x.font = `500 ${small}px Kodchasan`;
  for (const line of tiny) {
    at += small * 1.7;
    x.fillText(line, 152, at, W - 304);
  }

  // The way back to the site is a code to scan, since nobody can tap an address inside a picture.
  drawQr(x, siteUrl, W - 96 - QR, H - 200 - QR + 8, QR);
  x.fillStyle = mood.ink;
  x.font = "500 32px Kodchasan";
  x.fillText(date, 96, H - 200);
  x.textAlign = "right";
  x.fillText(new URL(siteUrl).host, W - 96 - QR - 28, H - 200);
  x.font = "600 38px Kodchasan";
  x.fillText(siteName, W - 96 - QR - 28, H - 252);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/jpeg", 0.93)
  );
}
