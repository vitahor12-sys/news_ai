import { NextRequest, NextResponse } from "next/server";
import { ThinkingLevel, Type } from "@google/genai";
import {
  formatGeminiError,
  getGeminiClient,
  withGeminiRetry,
} from "@/lib/gemini";
import { enrichGroundedSource, searchWikimediaImages } from "@/lib/sourceScraper";
import type {
  BroadcastLanguage,
  BroadcastProject,
  GroundedSource,
  SlideItem,
  SlideVisualMode,
} from "@/lib/types";

export const maxDuration = 120;

interface ResearchRequestBody {
  imageBase64?: string;
  imageMimeType?: string;
  prompt: string;
  language?: BroadcastLanguage;
  targetMinutes?: number;
  voiceId?: string;
}

interface RawSlidePayload {
  slideNumber: number;
  sectionLabel: string;
  headline: string;
  narration: string;
  caption: string;
  bulletPoints: string[];
  keyStat: string;
  durationSec: number;
  visualMode: string;
  sourceIndex: number;
  imageSearchQuery: string;
}

interface RawStoryboardPayload {
  broadcastTitle: string;
  executiveSummary: string;
  detectedImageTopic: string;
  fullArticle: string;
  slides: RawSlidePayload[];
}

function getLanguageInstruction(language: BroadcastLanguage): string {
  if (language === "en") {
    return "Write the broadcastTitle, executiveSummary, detectedImageTopic, fullArticle, headlines, narration, captions, and bulletPoints in clear, authoritative broadcast English.";
  }
  if (language === "bilingual") {
    return "Write the narration, headlines, and fullArticle primarily in natural, fluent Khmer (ភាសាខ្មែរ) with concise English key terms/subtitles in parentheses where helpful for broadcast clarity.";
  }
  return "Write the broadcastTitle, executiveSummary, detectedImageTopic, fullArticle, headlines, narration, captions, and bulletPoints in natural, professional broadcast Khmer (ភាសាខ្មែរ) suitable for a Cambodian TV/YouTube news presenter.";
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ResearchRequestBody;
    const prompt = (body.prompt || "").trim();
    const language: BroadcastLanguage = body.language || "km";
    const targetMinutes = Math.min(Math.max(Number(body.targetMinutes || 5), 2), 10);
    const voiceId =
      body.voiceId || (language === "en" ? "en-US-AriaNeural" : "km-KH-SreymomNeural");

    if (!prompt && !body.imageBase64) {
      return NextResponse.json(
        { error: "Please upload an image or enter your topic instructions." },
        { status: 400 }
      );
    }

    const ai = getGeminiClient();
    const todayIso = new Date().toISOString().slice(0, 10);
    const slideCount = Math.min(Math.max(Math.round(targetMinutes * 2), 6), 14);
    const targetWords = Math.round(targetMinutes * 145);

    // -----------------------------------------------------------------------
    // PHASE 1: Multimodal Image Understanding + Live Google Search Grounding
    // -----------------------------------------------------------------------
    const phase1Parts: Array<
      | { inlineData: { mimeType: string; data: string } }
      | { text: string }
    > = [];

    if (body.imageBase64) {
      const cleanBase64 = body.imageBase64.includes(",")
        ? body.imageBase64.split(",")[1]
        : body.imageBase64;
      phase1Parts.push({
        inlineData: {
          mimeType: body.imageMimeType || "image/jpeg",
          data: cleanBase64,
        },
      });
    }

    phase1Parts.push({
      text: [
        `Today's date is ${todayIso}.`,
        `User's request / additional context: ${prompt || "Analyze the uploaded image and research today's latest related news in detail."}`,
        "",
        "Tasks:",
        "1. Carefully read and extract all key information, text, numbers, locations, dates, charts, or subjects visible in the uploaded image (if provided).",
        "2. Use Google Search to find today's latest news, official reports, scientific findings, forecasts, or multiple authoritative articles covering this exact topic.",
        "3. Synthesize a thorough, fact-checked multi-source newsroom research dossier combining details from the uploaded image and live web search findings.",
        "4. Include specific numbers, times, locations, expert/agency statements, clear explanations for a general audience, and practical takeaways.",
      ].join("\n"),
    });

    const groundedRes = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts: phase1Parts },
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const researchNotes = (groundedRes.text || "").trim();
    if (!researchNotes) {
      throw new Error("Gemini returned an empty research response.");
    }

    const groundingMeta = groundedRes.candidates?.[0]?.groundingMetadata;
    const rawChunks = groundingMeta?.groundingChunks || [];
    const searchQueries: string[] = Array.isArray(groundingMeta?.webSearchQueries)
      ? groundingMeta.webSearchQueries.filter((q): q is string => typeof q === "string")
      : [];

    // Deduplicate grounded web chunks (cap at 6 for fast parallel enrichment)
    const seenUrls = new Set<string>();
    const rawWebSources: Array<{ title: string; uri: string }> = [];
    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title || "News Source";
      if (uri && !seenUrls.has(uri)) {
        seenUrls.add(uri);
        rawWebSources.push({ title, uri });
      }
      if (rawWebSources.length >= 6) break;
    }

    // -----------------------------------------------------------------------
    // PHASE 2: Structured 5-Minute Broadcast Script & Storyboard JSON
    // -----------------------------------------------------------------------
    const sourcesContext =
      rawWebSources.length > 0
        ? rawWebSources
            .map((s, idx) => `[Source ${idx}] ${s.title} (${s.uri})`)
            .join("\n")
        : "No external web chunks returned; rely on image facts and verified context.";

    const storyboardPrompt = [
      `You are a senior broadcast news producer and scriptwriter creating a ${targetMinutes}-minute (${targetMinutes * 60} seconds) narrated video slide report.`,
      `Today's date: ${todayIso}.`,
      getLanguageInstruction(language),
      "",
      `Target length: approximately ${targetWords} spoken words total, divided cleanly across exactly ${slideCount} slides (~${Math.round((targetMinutes * 60) / slideCount)} seconds per slide).`,
      "Each slide's `narration` must be rich, easy to understand, conversational, smooth to read aloud by Text-to-Speech (avoid raw URLs, markdown symbols, asterisks, or awkward abbreviations), and roughly 55-90 words long so the complete video runs about 5 minutes.",
      "Make Slide 1 use visualMode='uploaded_image' to introduce the user's uploaded image/screenshot directly.",
      "Across slides 2 to N, alternate intelligently between visualMode='source_screenshot' (when citing one of the numbered web sources with a valid sourceIndex >= 0) and visualMode='editorial_photo' (with a clean 3-5 word English `imageSearchQuery` suitable for finding documentary photography on Wikimedia Commons).",
      "",
      `User Request: ${prompt || "Detailed briefing based on uploaded image."}`,
      "",
      "Available Grounded Web Sources (use 0-based index in sourceIndex, or -1 if general):",
      sourcesContext,
      "",
      "Synthesized Multi-Source Research Dossier:",
      researchNotes,
    ].join("\n");

    // Run Phase 2 storyboard JSON & grounded source metadata scraping in parallel!
    const [storyboardRes, enrichedSources] = await Promise.all([
      withGeminiRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: storyboardPrompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                broadcastTitle: { type: Type.STRING },
                executiveSummary: { type: Type.STRING },
                detectedImageTopic: { type: Type.STRING },
                fullArticle: {
                  type: Type.STRING,
                  description:
                    "Complete well-structured 5-minute broadcast article combining all sections with clean paragraphs and section titles.",
                },
                slides: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      slideNumber: { type: Type.INTEGER },
                      sectionLabel: { type: Type.STRING },
                      headline: { type: Type.STRING },
                      narration: { type: Type.STRING },
                      caption: { type: Type.STRING },
                      bulletPoints: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      keyStat: { type: Type.STRING },
                      durationSec: { type: Type.INTEGER },
                      visualMode: { type: Type.STRING },
                      sourceIndex: { type: Type.INTEGER },
                      imageSearchQuery: { type: Type.STRING },
                    },
                    required: [
                      "slideNumber",
                      "sectionLabel",
                      "headline",
                      "narration",
                      "caption",
                      "bulletPoints",
                      "keyStat",
                      "durationSec",
                      "visualMode",
                      "sourceIndex",
                      "imageSearchQuery",
                    ],
                  },
                },
              },
              required: [
                "broadcastTitle",
                "executiveSummary",
                "detectedImageTopic",
                "fullArticle",
                "slides",
              ],
            },
          },
        })
      ),
      Promise.all(
        rawWebSources.map((src, idx) =>
          enrichGroundedSource(src.uri, src.title, idx).catch(
            (): GroundedSource => ({
              id: `src-${idx + 1}`,
              index: idx,
              title: src.title,
              url: src.uri,
              resolvedUrl: src.uri,
              domain: "news-source",
              description: "",
              imageUrl: null,
              publishedDate: null,
              faviconUrl: null,
            })
          )
        )
      ),
    ]);

    const rawJsonText = (storyboardRes.text || "{}").trim();
    const storyboard = JSON.parse(rawJsonText) as RawStoryboardPayload;

    const uploadedDataUrl = body.imageBase64
      ? body.imageBase64.startsWith("data:")
        ? body.imageBase64
        : `data:${body.imageMimeType || "image/jpeg"};base64,${body.imageBase64}`
      : "";

    // -----------------------------------------------------------------------
    // PHASE 3: Fast Wikimedia Documentary Photo Enrichment (deduplicated)
    // -----------------------------------------------------------------------
    const rawSlides = Array.isArray(storyboard.slides) ? storyboard.slides : [];
    const uniqueQueries = Array.from(
      new Set(
        rawSlides
          .map((s) => (s.imageSearchQuery || "").trim())
          .filter(Boolean)
      )
    ).slice(0, 5);

    const wikiCache = new Map<string, string[]>();
    await Promise.all(
      uniqueQueries.map(async (q) => {
        const res = await searchWikimediaImages(q, 5).catch(() => []);
        wikiCache.set(
          q,
          res.map((item) => item.proxiedUrl)
        );
      })
    );

    const usedPhotoUrls = new Set<string>();
    const allWikiPool = Array.from(wikiCache.values()).flat();

    const hydratedSlides: SlideItem[] = rawSlides.map((s, idx) => {
      const normalizedMode: SlideVisualMode =
        s.visualMode === "uploaded_image" ||
        s.visualMode === "source_screenshot" ||
        s.visualMode === "editorial_photo"
          ? s.visualMode
          : idx === 0 && uploadedDataUrl
            ? "uploaded_image"
            : "source_screenshot";

      const validSourceIdx =
        typeof s.sourceIndex === "number" &&
        s.sourceIndex >= 0 &&
        s.sourceIndex < enrichedSources.length
          ? s.sourceIndex
          : enrichedSources.length > 0
            ? idx % enrichedSources.length
            : -1;

      const matchedSource = validSourceIdx >= 0 ? enrichedSources[validSourceIdx] : null;
      let chosenImageUrl: string | null = null;

      if (normalizedMode === "uploaded_image" && uploadedDataUrl) {
        chosenImageUrl = uploadedDataUrl;
      } else if (matchedSource?.imageUrl && normalizedMode === "source_screenshot") {
        chosenImageUrl = matchedSource.imageUrl;
      }

      if (!chosenImageUrl) {
        const candidates = wikiCache.get((s.imageSearchQuery || "").trim()) || allWikiPool;
        const fresh = candidates.find((u) => !usedPhotoUrls.has(u)) || candidates[0] || null;
        if (fresh) {
          usedPhotoUrls.add(fresh);
          chosenImageUrl = fresh;
        }
      }

      if (!chosenImageUrl && matchedSource?.imageUrl) {
        chosenImageUrl = matchedSource.imageUrl;
      }
      if (!chosenImageUrl) {
        const anySourceImg = enrichedSources.find((src) => src.imageUrl)?.imageUrl || null;
        chosenImageUrl = anySourceImg || uploadedDataUrl || null;
      }

      return {
        id: `slide-${idx + 1}`,
        slideNumber: idx + 1,
        sectionLabel: s.sectionLabel || `Part ${idx + 1}`,
        headline: s.headline || `Segment ${idx + 1}`,
        narration: s.narration || "",
        caption: s.caption || s.headline || "",
        bulletPoints: Array.isArray(s.bulletPoints) ? s.bulletPoints.slice(0, 3) : [],
        keyStat: s.keyStat || "",
        durationSec: Math.min(Math.max(Number(s.durationSec) || 28, 10), 60),
        visualMode: normalizedMode,
        sourceIndex: validSourceIdx,
        imageSearchQuery:
          s.imageSearchQuery || storyboard.detectedImageTopic || "news broadcast",
        imageUrl: chosenImageUrl,
        customImageUrl: null,
        audioBase64: null,
        audioMimeType: null,
        audioDurationSec: null,
        audioProvider: null,
      };
    });

    const project: BroadcastProject = {
      id: `proj-${Date.now()}`,
      createdAt: new Date().toISOString(),
      broadcastTitle: storyboard.broadcastTitle || "Today's Broadcast Report",
      executiveSummary: storyboard.executiveSummary || "",
      detectedImageTopic: storyboard.detectedImageTopic || "",
      fullArticle:
        storyboard.fullArticle ||
        hydratedSlides.map((sl) => `## ${sl.headline}\n\n${sl.narration}`).join("\n\n"),
      language,
      targetMinutes,
      voiceId,
      userPrompt: prompt,
      uploadedImagePreview: uploadedDataUrl,
      searchQueries,
      sources: enrichedSources,
      slides: hydratedSlides,
    };

    return NextResponse.json({ project });
  } catch (error) {
    console.error("research-script error:", error);
    return NextResponse.json(
      { error: formatGeminiError(error) },
      { status: 500 }
    );
  }
}
