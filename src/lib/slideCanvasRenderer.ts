import type { GroundedSource, SlideItem } from "./types";

const CANVAS_W = 1280;
const CANVAS_H = 720;

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 9000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = (text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  // Supports both space-delimited Latin words and Khmer script (which often lacks spaces)
  const hasSpaces = cleaned.includes(" ");
  const tokens = hasSpaces ? cleaned.split(" ") : Array.from(cleaned);
  const joiner = hasSpaces ? " " : "";

  const lines: string[] = [];
  let current = "";

  for (const token of tokens) {
    const candidate = current ? `${current}${joiner}${token}` : token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      // Single long Khmer chunk without spaces: break by characters
      let sub = "";
      for (const ch of Array.from(token)) {
        if (ctx.measureText(sub + ch).width <= maxWidth) {
          sub += ch;
        } else {
          if (sub) lines.push(sub);
          sub = ch;
          if (lines.length >= maxLines) break;
        }
      }
      current = sub;
    } else {
      lines.push(current);
      current = token;
      if (lines.length >= maxLines) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines && cleaned.length > lines.join(joiner).length + 4) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…";
  }

  return lines.slice(0, maxLines);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const imgRatio = img.naturalWidth / Math.max(img.naturalHeight, 1);
  const targetRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / targetRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

/**
 * Renders a crisp 1280x720 broadcast slide frame (with authentic Khmer & English typography,
 * source screenshot frame or documentary background, and lower-third broadcast bar)
 * to a JPEG data URL for Python FFmpeg MP4 composition.
 */
export async function renderSlideToDataUrl(params: {
  slide: SlideItem;
  totalSlides: number;
  broadcastTitle: string;
  source: GroundedSource | null;
  uploadedImagePreview: string;
  showCaptions: boolean;
}): Promise<string> {
  const { slide, totalSlides, broadcastTitle, source, uploadedImagePreview, showCaptions } = params;

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  const khFont = '"Noto Sans Khmer", "Kantumruy Pro", "DM Sans", sans-serif';
  const displayFont = '"Kantumruy Pro", "Plus Jakarta Sans", "Noto Sans Khmer", sans-serif';
  const monoFont = '"JetBrains Mono", monospace';

  // Base dark studio canvas
  const bgGrad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
  bgGrad.addColorStop(0, "#0D1117");
  bgGrad.addColorStop(1, "#161D29");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const activeImageSrc =
    slide.customImageUrl ||
    (slide.visualMode === "uploaded_image" && uploadedImagePreview
      ? uploadedImagePreview
      : slide.imageUrl || source?.imageUrl || uploadedImagePreview || "");

  const img = await loadImageElement(activeImageSrc);

  if (slide.visualMode === "source_screenshot" && source) {
    // Subtle blurred dark backdrop if image exists
    if (img) {
      ctx.save();
      ctx.globalAlpha = 0.2;
      drawCoverImage(ctx, img, 0, 0, CANVAS_W, CANVAS_H);
      ctx.restore();
    }

    // Authentic Broadcast Browser Source Screenshot Window
    const cardX = 64;
    const cardY = 76;
    const cardW = 1152;
    const cardH = showCaptions ? 430 : 520;

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 14);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.clip();

    // Browser address bar header
    ctx.fillStyle = "#F1F5F9";
    ctx.fillRect(cardX, cardY, cardW, 46);
    ctx.fillStyle = "#E2E8F0";
    ctx.fillRect(cardX, cardY + 45, cardW, 1);

    // URL pill inside browser chrome
    drawRoundedRect(ctx, cardX + 20, cardY + 10, 620, 26, 6);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#334155";
    ctx.font = `500 13px ${monoFont}`;
    const cleanUrl = (source.resolvedUrl || source.url || source.domain).slice(0, 68);
    ctx.fillText(cleanUrl, cardX + 34, cardY + 28);

    // Source domain & date right side
    ctx.fillStyle = "#64748B";
    ctx.font = `600 13px ${displayFont}`;
    ctx.textAlign = "right";
    ctx.fillText(
      `${source.domain.toUpperCase()}${source.publishedDate ? ` · ${source.publishedDate.slice(0, 10)}` : ""}`,
      cardX + cardW - 24,
      cardY + 28
    );
    ctx.textAlign = "left";

    // Two-column news clipping layout inside screenshot card
    const innerY = cardY + 68;
    const innerH = cardH - 92;

    if (img) {
      const mediaX = cardX + 28;
      const mediaW = 510;
      ctx.save();
      drawRoundedRect(ctx, mediaX, innerY, mediaW, innerH, 10);
      ctx.clip();
      drawCoverImage(ctx, img, mediaX, innerY, mediaW, innerH);
      ctx.restore();
    }

    const textX = img ? cardX + 566 : cardX + 42;
    const textW = img ? cardW - 598 : cardW - 84;

    ctx.fillStyle = "#C81E2B";
    ctx.font = `700 14px ${displayFont}`;
    ctx.fillText(source.domain.toUpperCase(), textX, innerY + 18);

    ctx.fillStyle = "#0F172A";
    ctx.font = `700 26px ${displayFont}`;
    const srcTitleLines = wrapTextLines(ctx, source.title || slide.headline, textW, 3);
    srcTitleLines.forEach((line, i) => {
      ctx.fillText(line, textX, innerY + 56 + i * 36);
    });

    const excerptStartY = innerY + 68 + srcTitleLines.length * 36;
    ctx.fillStyle = "#475569";
    ctx.font = `400 17px ${khFont}`;
    const excerptText = source.description || slide.bulletPoints.join(" · ");
    const excerptLines = wrapTextLines(ctx, excerptText, textW, 3);
    excerptLines.forEach((line, i) => {
      ctx.fillText(line, textX, excerptStartY + i * 28);
    });

    // Key takeaways inside clipping
    const bulletStartY = excerptStartY + excerptLines.length * 28 + 20;
    ctx.fillStyle = "#1E293B";
    ctx.font = `500 16px ${khFont}`;
    slide.bulletPoints.slice(0, 2).forEach((bp, idx) => {
      if (bulletStartY + idx * 32 < cardY + cardH - 18) {
        const bpLines = wrapTextLines(ctx, `• ${bp}`, textW, 1);
        if (bpLines[0]) {
          ctx.fillText(bpLines[0], textX, bulletStartY + idx * 32);
        }
      }
    });

    ctx.restore();
  } else if (img) {
    // Full-bleed uploaded image or editorial photo
    if (slide.visualMode === "uploaded_image") {
      // Blurred background fill + sharp centered framed image so screenshots never crop important text
      ctx.save();
      ctx.globalAlpha = 0.25;
      drawCoverImage(ctx, img, 0, 0, CANVAS_W, CANVAS_H);
      ctx.restore();

      const maxBoxW = 1120;
      const maxBoxH = showCaptions ? 445 : 560;
      const scale = Math.min(maxBoxW / img.naturalWidth, maxBoxH / img.naturalHeight);
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const drawX = (CANVAS_W - drawW) / 2;
      const drawY = 66 + (maxBoxH - drawH) / 2;

      ctx.save();
      drawRoundedRect(ctx, drawX, drawY, drawW, drawH, 12);
      ctx.clip();
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      ctx.restore();

      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, drawX, drawY, drawW, drawH, 12);
      ctx.stroke();
    } else {
      drawCoverImage(ctx, img, 0, 0, CANVAS_W, CANVAS_H);
    }
  }

  // Measured contrast scrim over bottom area for broadcast lower-third readability
  const scrimGrad = ctx.createLinearGradient(0, CANVAS_H * 0.42, 0, CANVAS_H);
  scrimGrad.addColorStop(0, "rgba(13, 17, 23, 0)");
  scrimGrad.addColorStop(0.55, "rgba(13, 17, 23, 0.72)");
  scrimGrad.addColorStop(1, "rgba(13, 17, 23, 0.96)");
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, CANVAS_H * 0.42, CANVAS_W, CANVAS_H * 0.58);

  // Subtle top bar (Broadcast header + Slide counter)
  const topGrad = ctx.createLinearGradient(0, 0, 0, 84);
  topGrad.addColorStop(0, "rgba(13, 17, 23, 0.85)");
  topGrad.addColorStop(1, "rgba(13, 17, 23, 0)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, CANVAS_W, 84);

  // Top-left broadcast identity
  ctx.fillStyle = "#C81E2B";
  ctx.fillRect(48, 24, 6, 24);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = `700 15px ${displayFont}`;
  ctx.fillText(broadcastTitle.slice(0, 64), 64, 41);

  // Top-right slide index
  ctx.fillStyle = "#CBD5E1";
  ctx.font = `600 14px ${monoFont}`;
  ctx.textAlign = "right";
  ctx.fillText(
    `SLIDE ${String(slide.slideNumber).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}`,
    CANVAS_W - 48,
    41
  );
  ctx.textAlign = "left";

  // Optional Key Stat callout top-right below slide counter
  if (slide.keyStat) {
    ctx.font = `600 15px ${displayFont}`;
    const statText = slide.keyStat.slice(0, 34);
    const statW = Math.min(ctx.measureText(statText).width + 32, 360);
    drawRoundedRect(ctx, CANVAS_W - 48 - statW, 64, statW, 38, 8);
    ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(statText, CANVAS_W - 48 - statW + 16, 88);
  }

  // Lower-third broadcast overlay
  if (showCaptions) {
    const baseY = 534;

    // Section kicker + source attribution line
    ctx.fillStyle = "#FCA5A5";
    ctx.font = `600 14px ${displayFont}`;
    const kicker = source
      ? `${slide.sectionLabel}  ·  ${source.domain}`
      : slide.sectionLabel;
    ctx.fillText(kicker, 48, baseY);

    // Main Slide Headline
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 30px ${displayFont}`;
    const headLines = wrapTextLines(ctx, slide.headline, CANVAS_W - 96, 2);
    headLines.forEach((line, idx) => {
      ctx.fillText(line, 48, baseY + 40 + idx * 40);
    });

    // Lower-third caption / subtitle
    const capY = baseY + 44 + headLines.length * 40;
    ctx.fillStyle = "#E2E8F0";
    ctx.font = `400 20px ${khFont}`;
    const capLines = wrapTextLines(ctx, slide.caption || slide.narration, CANVAS_W - 96, 2);
    capLines.forEach((line, idx) => {
      ctx.fillText(line, 48, capY + idx * 30);
    });
  }

  // Bottom progress track
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(0, CANVAS_H - 5, CANVAS_W, 5);
  ctx.fillStyle = "#C81E2B";
  const progressRatio = slide.slideNumber / Math.max(totalSlides, 1);
  ctx.fillRect(0, CANVAS_H - 5, CANVAS_W * progressRatio, 5);

  return canvas.toDataURL("image/jpeg", 0.9);
}
