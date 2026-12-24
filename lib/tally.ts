/** How the cards went since this server started. Numbers only, shown at /api/health. */
/** `streak` is how many times in a row Gemini failed just now: the one number that still shows an outage after weeks of good cards. */
export const tally = { since: new Date().toISOString(), gemini: 0, busy: 0, streak: 0, failedAt: 0, person: 0, often: 0 };
