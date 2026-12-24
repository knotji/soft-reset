/** A closed outline around 0,0, about one unit in radius: x0, y0, x1, y1 and so on. */
export type Shape = number[];

const POINTS = 72;
const UP = -Math.PI / 2;

const draw = (at: (x: number, y: number, angle: number) => [number, number]): Shape =>
  Array.from({ length: POINTS }, (_, i) => {
    const angle = (i / POINTS) * Math.PI * 2;
    return at(Math.cos(angle), Math.sin(angle), angle);
  }).flat();

/** 1 at `centre`, fading to 0 at about twice `width` on both sides. */
const near = (angle: number, centre: number, width: number) => {
  const gap = Math.atan2(Math.sin(angle - centre), Math.cos(angle - centre));
  return Math.exp(-((gap / width) ** 2));
};
const radius = (at: (angle: number) => number) => draw((x, y, angle) => [x * at(angle), y * at(angle)]);

export const round = draw((x, y) => [x, y]);

/** What each feeling does to the soft shape, in the same order as `moods`. */
export const shapes: Shape[] = [
  draw((x, y) => [x * 1.03, y * 0.95]),
  // Tired: sunk under its own weight.
  draw((x, y) => [x * (1.13 + 0.2 * y), y * 0.62 + 0.3]),
  // Thinking too much: bumps everywhere.
  radius((angle) => 0.95 + 0.085 * Math.sin(8 * angle) + 0.045 * Math.sin(3 * angle + 1)),
  // Starting again: a tip pushing up.
  radius((angle) => 0.88 + 0.36 * near(angle, UP + 0.12, 0.42)),
  // Letting go: slack, drifting to one side.
  draw((x, y) => [x * 1.2, y * 0.72 + 0.2 * Math.sin(x * 2.5)]),
  // Before sleep: a thick crescent.
  radius((angle) => 1.02 - 0.5 * near(angle, -0.7, 0.62)),
  // Hugging yourself: a plump heart.
  draw((_, __, angle) => {
    const turn = angle - UP;
    const heart = 13 * Math.cos(turn) - 5 * Math.cos(2 * turn) - 2 * Math.cos(3 * turn) - Math.cos(4 * turn);
    return [Math.sin(turn) ** 3 * 0.62 + Math.sin(turn) * 0.5, -heart * 0.047 - Math.cos(turn) * 0.24 + 0.02];
  })
];

/** Smooth SVG path through the outline. */
export function outline(shape: Shape): string {
  const at = (i: number) => [shape[(i * 2) % shape.length], shape[(i * 2 + 1) % shape.length]];
  const middle = (i: number) => {
    const [a, b] = [at(i), at(i + 1)];
    return `${((a[0] + b[0]) / 2).toFixed(4)} ${((a[1] + b[1]) / 2).toFixed(4)}`;
  };
  let path = `M${middle(shape.length / 2 - 1)}`;
  for (let i = 0; i < shape.length / 2; i++) path += `Q${at(i)[0].toFixed(4)} ${at(i)[1].toFixed(4)} ${middle(i)}`;
  return `${path}Z`;
}
