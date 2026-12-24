import { writeCard } from "@/lib/gemini";
import { needsPerson } from "@/lib/help";
import { allowed } from "@/lib/limit";
import { moods } from "@/lib/moods";

const MOST_LETTERS = 200;
const say = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > 4000) return say(413, { problem: "size" });
  const raw = await request.text();
  if (raw.length > 2000) return say(413, { problem: "size" });
  let mood: unknown;
  let text: unknown;
  try {
    ({ mood = 0, text = "" } = JSON.parse(raw));
  } catch {
    return say(400, { problem: "form" });
  }
  if (typeof mood !== "number" || !(mood in moods) || typeof text !== "string" || text.length > MOST_LETTERS || (!mood && !text.trim()))
    return say(400, { problem: "form" });
  if (needsPerson(text)) return say(200, { needsPerson: true });

  const who = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown";
  if (!allowed(who)) return say(429, { problem: "often" });

  try {
    return say(200, (await writeCard(mood, text.trim())) ?? { needsPerson: true });
  } catch (error) {
    // Never log what the visitor wrote.
    console.error("[card]", (error as Error).message);
    return say(503, { problem: "busy" });
  }
}
