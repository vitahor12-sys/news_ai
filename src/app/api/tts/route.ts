import { NextRequest, NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { getGeminiTtsClient } from "@/lib/gemini";

export const maxDuration = 60;

interface TtsRequestBody {
  text: string;
  voiceId?: string;
  rate?: string;
}

function sanitizeForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*_`~>|]/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2800);
}

async function synthesizeWithEdgeTts(
  text: string,
  voiceId: string,
  rate: string
): Promise<Buffer> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10000,
    synthesisTimeoutMs: 25000,
  });

  try {
    await tts.setMetadata(voiceId, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on("end", () => resolve());
      audioStream.on("error", (err: Error) => reject(err));
    });

    const result = Buffer.concat(chunks);
    if (result.byteLength < 256) {
      throw new Error("Edge TTS returned an empty audio stream.");
    }
    return result;
  } finally {
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

async function synthesizeWithGeminiTts(
  text: string,
  voiceName: string
): Promise<Buffer> {
  const ttsAi = getGeminiTtsClient();
  const safeVoice = ["Puck", "Charon", "Kore", "Fenrir", "Zephyr"].includes(voiceName)
    ? voiceName
    : "Kore";

  const response = await ttsAi.models.generateContent({
    model: "gemini-3.8-flash-lite-tts",
    contents: [
      {
        role: "user",
        parts: [
          {
            text,
            speechMetadata: {
              style: "Clear, authoritative television news broadcast presenter",
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: safeVoice },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Gemini TTS did not return audio data.");
  }
  return Buffer.from(base64Audio, "base64");
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as TtsRequestBody;
    const cleanText = sanitizeForSpeech(body.text || "");
    const voiceId = (body.voiceId || "km-KH-SreymomNeural").trim();
    const rate = (body.rate || "+0%").trim();

    if (!cleanText) {
      return NextResponse.json({ error: "Narration text is empty." }, { status: 400 });
    }

    // Explicit Gemini TTS voice selection
    if (voiceId.startsWith("gemini:")) {
      const voiceName = voiceId.replace("gemini:", "") || "Kore";
      const wavBuf = await synthesizeWithGeminiTts(cleanText, voiceName);
      return NextResponse.json({
        audioBase64: wavBuf.toString("base64"),
        mimeType: "audio/wav",
        provider: "gemini-tts",
        voiceId,
      });
    }

    // Primary: Microsoft Edge Neural TTS (supports km-KH-SreymomNeural, km-KH-PisethNeural, etc.)
    try {
      const mp3Buf = await synthesizeWithEdgeTts(cleanText, voiceId, rate);
      return NextResponse.json({
        audioBase64: mp3Buf.toString("base64"),
        mimeType: "audio/mpeg",
        provider: "edge-tts",
        voiceId,
      });
    } catch (edgeErr) {
      console.warn("Edge TTS unavailable, falling back to Gemini TTS:", edgeErr);
      const fallbackVoice = /Piseth|Andrew|Guy|Male/i.test(voiceId) ? "Charon" : "Kore";
      const wavBuf = await synthesizeWithGeminiTts(cleanText, fallbackVoice);
      return NextResponse.json({
        audioBase64: wavBuf.toString("base64"),
        mimeType: "audio/wav",
        provider: "gemini-tts-fallback",
        voiceId,
      });
    }
  } catch (err) {
    console.error("TTS endpoint error:", err);
    const msg = err instanceof Error ? err.message : "Voice synthesis failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
