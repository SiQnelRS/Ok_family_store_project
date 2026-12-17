/** Reject cross-site writes while accepting the host Next.js sees behind the proxy. */
export function isSameOrigin(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  try {
    const origin = new URL(request.headers.get("origin") || "");
    return (
      ["http:", "https:"].includes(origin.protocol) &&
      origin.host === request.headers.get("host")?.toLowerCase() &&
      origin.protocol === new URL(request.url).protocol
    );
  } catch {
    return false;
  }
}
