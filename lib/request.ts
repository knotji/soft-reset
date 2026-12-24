/** Reads at most `most` bytes. null means the sender went past that, whatever its Content-Length said. */
export async function readUpTo(request: Request, most: number) {
  if (Number(request.headers.get("content-length")) > most) return null;
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  for (let size = 0; reader; ) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** True when a page on another site made the browser send this. Programs that are not browsers send neither header, and the visit limit covers them. */
export function fromElsewhere(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return true;
  }
}

/** Railway puts the visitor's address in x-real-ip, replacing anything the visitor sent. The last forwarded entry is the one a proxy added. */
export const visitor = (request: Request) =>
  request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown";
