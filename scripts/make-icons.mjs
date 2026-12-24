// Draws every app icon and the link preview from the app's own shape and colours. Run `npm run icons`.
import { writeFile } from "node:fs/promises";
import { createCanvas, GlobalFonts, Path2D } from "@napi-rs/canvas";
import { moods } from "../lib/moods.ts";
import { outline, shapes } from "../lib/shape.ts";

function soft(context, shape, mood, cx, cy, size) {
  context.save();
  context.translate(cx, cy);
  context.scale(size, size);
  const shade = context.createRadialGradient(-0.28, -0.52, 0, -0.28, -0.52, 1.72);
  shade.addColorStop(0, mood.light);
  shade.addColorStop(0.5, mood.body);
  shade.addColorStop(1, mood.deep);
  context.fillStyle = shade;
  context.fill(new Path2D(outline(shape)));
  context.restore();
}

// Phones cut their own shape out of the full-bleed files. The rounded ones are shown as they are.
for (const [file, size, rounded] of [
  ["public/icons/icon-192.png", 192, true],
  ["public/icons/icon-512.png", 512, true],
  ["public/icons/maskable-192.png", 192, false],
  ["public/icons/maskable-512.png", 512, false],
  ["app/icon.png", 96, true],
  ["app/apple-icon.png", 180, false]
]) {
  const canvas = createCanvas(size, size);
  const context = canvas.getContext("2d");
  if (rounded) {
    context.roundRect(0, 0, size, size, size * 0.225);
    context.clip();
  }
  context.fillStyle = moods[2].page;
  context.fillRect(0, 0, size, size);
  soft(context, shapes[6], moods[6], size / 2, size * 0.5, size * 0.3);
  await writeFile(file, canvas.toBuffer("image/png"));
}

// The picture chats show when someone sends the link.
for (const [subset, family] of [["thai", "Thai"], ["latin", "Latin"]])
  for (const weight of [500, 600])
    GlobalFonts.registerFromPath(`node_modules/@fontsource/kodchasan/files/kodchasan-${subset}-${weight}-normal.woff2`, family);
const preview = createCanvas(1200, 630);
const x = preview.getContext("2d");
x.fillStyle = moods[0].page;
x.fillRect(0, 0, 1200, 630);
[1, 2, 3, 4, 5, 6].forEach((mood, index) => soft(x, shapes[mood], moods[mood], 150 + (index % 3) * 190, 215 + Math.floor(index / 3) * 200, 78));
x.fillStyle = moods[0].ink;
x.font = "600 62px Thai, Latin";
x.fillText("วันนี้ใจ", 700, 258);
x.fillText("เป็นยังไง", 700, 344);
x.font = "500 30px Thai, Latin";
x.fillText("กดเบา ๆ แล้วรับการ์ดหนึ่งใบ", 702, 416);
await writeFile("public/preview.jpg", preview.toBuffer("image/jpeg", 92));
