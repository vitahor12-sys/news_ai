import { NextRequest, NextResponse } from "next/server";
import { isSafePublicUrl } from "@/lib/sourceScraper";

export async function GET(req: NextRequest) {
  const targetUrl = req.nextUrl.searchParams.get("url");
  if (!targetUrl || !isSafePublicUrl(targetUrl)) {
    return NextResponse.json({ error: "Invalid or blocked image URL." }, { status: 400 });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const upstream = await fetch(targetUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; NewsSlideStudio/1.0)",
        Accept: "image/avif,image/webp,image/apng,image/jpeg,image/png,*/*;q=0.8",
      },
    });
    clearTimeout(timeoutId);

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Upstream image returned ${upstream.status}` },
        { status: 502 }
      );
    }

    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json({ error: "Upstream response is not an image." }, { status: 415 });
    }

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "Image exceeds 10MB limit." }, { status: 413 });
    }

    return new NextResponse(arrayBuf, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (err) {
    clearTimeout(timeoutId);
    const msg = err instanceof Error ? err.message : "Failed to fetch image.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
