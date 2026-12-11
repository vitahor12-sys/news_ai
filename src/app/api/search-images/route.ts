import { NextRequest, NextResponse } from "next/server";
import { searchWikimediaImages } from "@/lib/sourceScraper";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (!q) {
    return NextResponse.json({ results: [] });
  }

  try {
    const results = await searchWikimediaImages(q, 8);
    return NextResponse.json({ results });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Image search failed.";
    return NextResponse.json({ error: msg, results: [] }, { status: 500 });
  }
}
