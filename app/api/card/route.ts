import { writeCard } from "@/lib/gemini";
import { needsPerson } from "@/lib/help";
import { count } from "@/lib/count";
import { allowed } from "@/lib/limit";
import { moods } from "@/lib/moods";
import { fromElsewhere, readUpTo, visitor } from "@/lib/request";
import { tally } from "@/lib/tally";

const MOST_LETTERS = 200;
const MOST_BYTES = 2000;
const say = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (fromElsewhere(request)) return say(403, { problem: "origin" });
  const raw = await readUpTo(request, MOST_BYTES);
  if (!raw) return say(413, { problem: "size" });
  let mood: unknown;
  let text: unknown;
  try {
    ({ mood = 0, text = "" } = JSON.parse(new TextDecoder().decode(raw)));
  } catch {
    return say(400, { problem: "form" });
  }
  if (typeof mood !== "number" || !(mood in moods) || typeof text !== "string" || text.length > MOST_LETTERS || (!mood && !text.trim()))
    return say(400, { problem: "form" });
  // Before the limit: these words get the same answer however often someone has pressed.
  if (needsPerson(text)) return (tally.person++, count("person"), say(200, { needsPerson: true }));
  if (!allowed(visitor(request))) return (tally.often++, say(429, { problem: "often" }));

  try {
    const card = await writeCard(mood, text.trim(), request.signal);
    card ? tally.gemini++ : tally.person++;
    tally.streak = 0;
    count(card ? "cards" : "person");
    return say(200, card ?? { needsPerson: true });
  } catch (error) {
    // A visitor who walked away mid-request is not Gemini failing.
    if (request.signal.aborted) return say(503, { problem: "busy" });
    tally.busy++;
    tally.streak++;
    // Lets the watch tell a failure that is still going on from one that ended hours ago with nobody asking since.
    tally.failedAt = Date.now();
    count("ready");
    // Never log what the visitor wrote.
    console.error("[card]", (error as Error).message);
    return say(503, { problem: "busy" });
  }
}
