/**
 * `page`, `card` and `ink` colour the screen; `light`, `body` and `deep` shade the soft shape, and `label` is
 * the colour of the words on it where `ink` would be too faint.
 */
export type Mood = { name: string; page: string; card: string; ink: string; light: string; body: string; deep: string; label?: string };

/** The first one is for people who only write. The other six are the ones to choose from. */
export const moods: Mood[] = [
  { name: "", page: "#d5d0e8", card: "#ebe8f6", ink: "#2b2547", light: "#fbf9ff", body: "#c3badf", deep: "#8f84bd" },
  { name: "เหนื่อย", page: "#f6c391", card: "#fde3c6", ink: "#42230a", light: "#fff0dc", body: "#f0a35c", deep: "#cf7430" },
  { name: "คิดมาก", page: "#bcc3f2", card: "#dfe3fb", ink: "#1c2054", light: "#f1f3ff", body: "#8f98e6", deep: "#5d65c4" },
  { name: "อยากเริ่มใหม่", page: "#c0dd93", card: "#e0f0c5", ink: "#1e330c", light: "#f6fde2", body: "#93c052", deep: "#64912c" },
  { name: "อยากปล่อยวาง", page: "#a3d9d3", card: "#d0eeea", ink: "#0b3435", light: "#ecfbf9", body: "#5fb5af", deep: "#318682" },
  { name: "ก่อนนอน", page: "#23274f", card: "#343a70", ink: "#efedff", light: "#ebe9ff", body: "#a9a9f0", deep: "#5a5db6", label: "#1b1e42" },
  { name: "กอดตัวเอง", page: "#f5b2c8", card: "#fcd9e4", ink: "#470f2c", light: "#ffedf3", body: "#ea7ea2", deep: "#c54c77" }
];
