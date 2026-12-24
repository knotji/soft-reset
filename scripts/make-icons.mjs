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

/** The soft shape from the home page, eyes closed, holding a heart. */
function hug(context) {
  context.fillStyle = moods[1].page;
  context.fillRect(0, 0, 1, 1);
  context.save();
  context.translate(0.5, 0.85);
  context.scale(0.36, 0.058);
  const shadow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, "#b0602480");
  shadow.addColorStop(1, "#b0602400");
  context.fillStyle = shadow;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
  soft(context, shapes[0], moods[2], 0.5, 0.52, 0.335);
  soft(context, shapes[6], moods[6], 0.5, 0.635, 0.15);
  context.strokeStyle = moods[2].ink;
  context.lineWidth = 0.025;
  context.lineCap = "round";
  for (const [x, y, size] of [[0.385, 0.375, 0.046], [0.615, 0.375, 0.046], [0.5, 0.42, 0.03]]) {
    context.beginPath();
    context.arc(x, y, size, 0.12 * Math.PI, 0.88 * Math.PI);
    context.stroke();
  }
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
  context.scale(size, size);
  hug(context);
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
