import { counts } from "@/lib/count";
import { tally } from "@/lib/tally";

export const dynamic = "force-dynamic";

/** For the host's health check, and to see at a glance whether Gemini is still writing the cards and how many came by each day. */
export const GET = () => Response.json({ ok: true, cards: tally, days: counts() }, { headers: { "Cache-Control": "no-store" } });
