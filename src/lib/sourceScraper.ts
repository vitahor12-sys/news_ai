import type { GroundedSource } from "./types";

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^\[?fc/i,
  /^\[?fd/i,
  /^\[?fe80/i,
];

export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || !hostname.includes(".")) {
      return false;
    }
    return !BLOCKED_HOST_PATTERNS.some((pattern) => pattern.test(hostname));
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regexes = [
      new RegExp(
        `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
        "i"
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
        "i"
      ),
    ];
    for (const re of regexes) {
      const m = html.match(re);
      if (m?.[1]?.trim()) {
        return decodeHtmlEntities(m[1].trim());
      }
    }
  }
  return null;
}

function extractHtmlTitle(html: string): string | null {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m?.[1] ? decodeHtmlEntities(m[1]) : null;
}

function extractFirstArticleImage(html: string, baseUrl: string): string | null {
  const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  let checked = 0;
  while ((match = imgRegex.exec(html)) !== null && checked < 25) {
    checked += 1;
    const candidate = match[1]?.trim();
    if (!candidate) continue;
    if (
      candidate.startsWith("data:") ||
      /logo|icon|avatar|sprite|pixel|tracking|badge|1x1|blank/i.test(candidate)
    ) {
      continue;
    }
    try {
      const resolved = new URL(candidate, baseUrl).toString();
      if (isSafePublicUrl(resolved) && /\.(jpe?g|png|webp)(\?|$)/i.test(resolved)) {
        return resolved;
      }
    } catch {
      continue;
    }
  }
  return null;
}

export function toProxiedImageUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !isSafePublicUrl(rawUrl)) return null;
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}

/**
 * Fetches a grounded web source URL (following Gemini grounding redirects),
 * extracts publisher domain, title, excerpt, date, and og:image / lead photo.
 */
export async function enrichGroundedSource(
  rawUrl: string,
  fallbackTitle: string,
  index: number
): Promise<GroundedSource> {
  let domain = "news-source";
  let resolvedUrl = rawUrl;
  let title = fallbackTitle || "Web News Source";
  let description = "";
  let imageUrl: string | null = null;
  let publishedDate: string | null = null;

  try {
    const initialParsed = new URL(rawUrl);
    domain = initialParsed.hostname.replace(/^www\./, "");
  } catch {
    // keep default
  }

  if (isSafePublicUrl(rawUrl)) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(rawUrl, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; NewsSlideStudio/1.0; +https://newsslide.studio)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });
      clearTimeout(timeoutId);

      if (res.url && isSafePublicUrl(res.url)) {
        resolvedUrl = res.url;
        domain = new URL(res.url).hostname.replace(/^www\./, "");
      }

      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("text/html")) {
        const html = (await res.text()).slice(0, 180_000);
        const ogTitle = extractMetaContent(html, [
          "og:title",
          "twitter:title",
        ]);
        const htmlTitle = extractHtmlTitle(html);
        if (ogTitle && ogTitle.length > 6) {
          title = ogTitle;
        } else if (htmlTitle && htmlTitle.length > 6 && !fallbackTitle) {
          title = htmlTitle;
        }

        description =
          extractMetaContent(html, [
            "og:description",
            "twitter:description",
            "description",
          ]) || "";

        publishedDate =
          extractMetaContent(html, [
            "article:published_time",
            "og:updated_time",
            "pubdate",
            "date",
          ]) || null;

        const rawImg =
          extractMetaContent(html, [
            "og:image",
            "og:image:secure_url",
            "twitter:image",
            "twitter:image:src",
          ]) || extractFirstArticleImage(html, resolvedUrl);

        if (rawImg) {
          try {
            const absoluteImg = new URL(rawImg, resolvedUrl).toString();
            if (isSafePublicUrl(absoluteImg)) {
              imageUrl = toProxiedImageUrl(absoluteImg);
            }
          } catch {
            // ignore bad relative image
          }
        }
      }
    } catch {
      clearTimeout(timeoutId);
    }
  }

  return {
    id: `src-${index + 1}`,
    index,
    title: title.slice(0, 160),
    url: rawUrl,
    resolvedUrl,
    domain,
    description: description.slice(0, 260),
    imageUrl,
    publishedDate: publishedDate ? publishedDate.slice(0, 25) : null,
    faviconUrl: isSafePublicUrl(`https://${domain}/favicon.ico`)
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
      : null,
  };
}

export interface WikimediaImageResult {
  title: string;
  thumbUrl: string;
  proxiedUrl: string;
  pageUrl: string;
  credit: string;
}

/**
 * Searches Wikimedia Commons for authentic, freely licensed documentary photography
 * matching a slide's topic query.
 */
export async function searchWikimediaImages(
  query: string,
  limit = 6
): Promise<WikimediaImageResult[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const endpoint = new URL("https://commons.wikimedia.org/w/api.php");
  endpoint.searchParams.set("action", "query");
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("origin", "*");
  endpoint.searchParams.set("generator", "search");
  endpoint.searchParams.set("gsrsearch", `${cleaned} filetype:bitmap`);
  endpoint.searchParams.set("gsrnamespace", "6");
  endpoint.searchParams.set("gsrlimit", String(Math.min(Math.max(limit, 1), 12)));
  endpoint.searchParams.set("prop", "imageinfo");
  endpoint.searchParams.set("iiprop", "url|mime|extmetadata");
  endpoint.searchParams.set("iiurlwidth", "1280");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(endpoint.toString(), {
      signal: controller.signal,
      headers: {
        "User-Agent": "NewsSlideAIStudio/1.0 (https://newsslide.studio)",
      },
    });
    clearTimeout(timeoutId);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              mime?: string;
              descriptionurl?: string;
              extmetadata?: {
                Artist?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {});
    const results: WikimediaImageResult[] = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || "").toLowerCase();
      if (!mime.includes("jpeg") && !mime.includes("png") && !mime.includes("webp")) {
        continue;
      }
      const rawThumb = info.thumburl || info.url;
      if (!rawThumb || !isSafePublicUrl(rawThumb)) continue;

      const artistRaw = info.extmetadata?.Artist?.value || "Wikimedia Commons";
      const credit = artistRaw.replace(/<[^>]*>/g, "").trim().slice(0, 60) || "Wikimedia Commons";

      results.push({
        title: (page.title || "Editorial Photo").replace(/^File:/i, "").replace(/\.[^.]+$/, ""),
        thumbUrl: rawThumb,
        proxiedUrl: `/api/image-proxy?url=${encodeURIComponent(rawThumb)}`,
        pageUrl: info.descriptionurl || "https://commons.wikimedia.org",
        credit,
      });
    }

    return results;
  } catch {
    clearTimeout(timeoutId);
    return [];
  }
}
