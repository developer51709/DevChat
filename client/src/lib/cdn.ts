/**
 * Asset links.
 *
 * Files are stored as relative `/cdn/...` links, so the database never holds a
 * host name. When the CDN has its own public host, the server writes it into a
 * `<meta name="cdn-base">` tag and this helper adds it to those links.
 */
function readBase(): string {
  const el = document.querySelector('meta[name="cdn-base"]');
  return (el?.getAttribute("content") || "").replace(/\/+$/, "");
}

const cdnBase = readBase();

export function assetUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (!cdnBase || !url.startsWith("/cdn/")) return url;
  return `${cdnBase}${url}`;
}
