import { tally } from "@/lib/tally";

/** For the host's health check, and to see at a glance whether Gemini is still writing the cards. */
export const GET = () => Response.json({ ok: true, cards: tally }, { headers: { "Cache-Control": "no-store" } });
