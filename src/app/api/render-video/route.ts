import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

const execFileAsync = promisify(execFile);

export const maxDuration = 180;

interface RenderSlideInput {
  index: number;
  imageDataUrl: string;
  audioBase64?: string | null;
  audioMimeType?: string | null;
  durationSec: number;
}

interface RenderVideoRequest {
  title?: string;
  slides: RenderSlideInput[];
}

function decodeDataUrl(dataUrl: string): { buffer: Buffer; ext: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { buffer: Buffer.from(dataUrl, "base64"), ext: "jpg" };
  }
  const mime = match[1].toLowerCase();
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  return { buffer: Buffer.from(match[2], "base64"), ext };
}

export async function POST(req: NextRequest) {
  const jobId = crypto.randomUUID();
  const workDir = path.join(os.tmpdir(), `newsslide-${jobId}`);

  try {
    const body = (await req.json()) as RenderVideoRequest;
    const slides = Array.isArray(body.slides) ? body.slides : [];
    if (slides.length === 0) {
      return NextResponse.json({ error: "No slides provided for video rendering." }, { status: 400 });
    }

    await fs.mkdir(workDir, { recursive: true });

    const manifestSlides: Array<{
      index: number;
      imagePath: string;
      audioPath: string | null;
      durationSec: number;
    }> = [];

    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      const { buffer: imgBuf, ext: imgExt } = decodeDataUrl(s.imageDataUrl);
      const imagePath = path.join(workDir, `slide_${String(i).padStart(3, "0")}.${imgExt}`);
      await fs.writeFile(imagePath, imgBuf);

      let audioPath: string | null = null;
      if (s.audioBase64) {
        const cleanAudio = s.audioBase64.includes(",")
          ? s.audioBase64.split(",")[1]
          : s.audioBase64;
        const audioExt = (s.audioMimeType || "").includes("wav") ? "wav" : "mp3";
        audioPath = path.join(workDir, `audio_${String(i).padStart(3, "0")}.${audioExt}`);
        await fs.writeFile(audioPath, Buffer.from(cleanAudio, "base64"));
      }

      manifestSlides.push({
        index: i,
        imagePath,
        audioPath,
        durationSec: Math.min(Math.max(Number(s.durationSec) || 6, 3), 75),
      });
    }

    const manifestPath = path.join(workDir, "manifest.json");
    const outputPath = path.join(workDir, "output.mp4");
    await fs.writeFile(
      manifestPath,
      JSON.stringify(
        {
          width: 1280,
          height: 720,
          fps: 24,
          slides: manifestSlides,
        },
        null,
        2
      ),
      "utf-8"
    );

    const pythonScript = path.join(process.cwd(), "python", "render_video.py");
    await execFileAsync("python3", [pythonScript, manifestPath, outputPath], {
      timeout: 170_000,
      maxBuffer: 10 * 1024 * 1024,
    });

    const mp4Buffer = await fs.readFile(outputPath);
    const safeFileName = (body.title || "news-slide-report")
      .replace(/[^a-zA-Z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "news-slide-report";

    return new NextResponse(new Uint8Array(mp4Buffer), {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="${safeFileName}.mp4"`,
        "Content-Length": String(mp4Buffer.byteLength),
      },
    });
  } catch (err) {
    console.error("render-video error:", err);
    const msg =
      err instanceof Error ? err.message : "Python FFmpeg video render failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
