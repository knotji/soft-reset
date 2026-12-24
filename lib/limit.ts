const WINDOW = 10 * 60_000;
const DAY = 24 * 60 * 60_000;
const MOST_VISITORS = 5000;
const seen = new Map<string, number[]>();

/** Lets one visitor ask `most` times in ten minutes and `daily` times in a day, so nobody uses up the free quota alone. */
export function allowed(who: string, most = 8, now = Date.now(), daily = 60) {
  for (const [key, times] of seen) if (times[times.length - 1] < now - DAY) seen.delete(key);
  // Under a flood of made-up addresses the oldest are forgotten first, so the list cannot grow without end.
  while (seen.size >= MOST_VISITORS && !seen.has(who)) seen.delete(seen.keys().next().value as string);
  const times = (seen.get(who) ?? []).filter((time) => time > now - DAY);
  if (times.length >= daily || times.filter((time) => time > now - WINDOW).length >= most) return false;
  seen.set(who, [...times, now]);
  return true;
}
