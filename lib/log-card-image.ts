import type { KanaMood, LogEntry, OutcomeTag } from "@/lib/types";
import { KANA_MOOD_IMAGES } from "@/components/KanaAvatar";

export interface ExportLogCardOptions {
  log: LogEntry;
  ticker: string;
  companyName?: string | null;
  formattedTimestamp: string;
}

const SANS_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, "Helvetica Neue", Arial, sans-serif';
const MONO_FONT =
  'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", monospace';

const SCALE = 2;
const OUTER_PAD = 24;
const CARD_WIDTH = 920;
const CARD_RADIUS = 14;
const PAD_X = 20;
const INNER_W = CARD_WIDTH - PAD_X * 2;

type IconName =
  | "clock"
  | "shield-alert"
  | "trending-up"
  | "volume-2"
  | "git-compare"
  | "target"
  | "book-open"
  | "alert-octagon";

interface BadgeColors {
  border: string;
  bg: string;
  text: string;
}

interface MoodPalette {
  border: string;
  bg: string;
  dot: string;
  badgeBorder: string;
  badgeBg: string;
  badgeText: string;
  calloutBorder: string;
  calloutBg: string;
  warningText: string;
}

const MOOD_PALETTES: Record<KanaMood, MoodPalette> = {
  "Sharp & Ready": {
    border: "#8AD7AE",
    bg: "#E9F9F0",
    dot: "#10B981",
    badgeBorder: "#9EE0BA",
    badgeBg: "#E9F9F0",
    badgeText: "#146B40",
    calloutBorder: "#B4E6CB",
    calloutBg: "#F2FCF6",
    warningText: "#1E3B2B",
  },
  "Taking Notes": {
    border: "#8AC7ED",
    bg: "#E8F5FE",
    dot: "#0EA5E9",
    badgeBorder: "#9BD1F2",
    badgeBg: "#E8F5FE",
    badgeText: "#135D8A",
    calloutBorder: "#B8DCF2",
    calloutBg: "#F3FAFF",
    warningText: "#1E3347",
  },
  Skeptical: {
    border: "#E9C176",
    bg: "#FFF6E5",
    dot: "#F59E0B",
    badgeBorder: "#F4CF8E",
    badgeBg: "#FFF6E5",
    badgeText: "#9A550B",
    calloutBorder: "#F4D49B",
    calloutBg: "#FFF9ED",
    warningText: "#4D3212",
  },
  "Wide-Eyed Warning": {
    border: "#EE9EA6",
    bg: "#FFF0F1",
    dot: "#F43F5E",
    badgeBorder: "#F5B2B8",
    badgeBg: "#FFF0F1",
    badgeText: "#B4232B",
    calloutBorder: "#F4B4BA",
    calloutBg: "#FFF2F3",
    warningText: "#6E1A21",
  },
};

const TICKER_FALLBACK_PALETTES: ReadonlyArray<{ bg: string; text: string }> = [
  { bg: "#E3F1FC", text: "#145C8A" },
  { bg: "#E7F6EE", text: "#176840" },
  { bg: "#F3EEFB", text: "#563CA6" },
  { bg: "#FFF2E2", text: "#9A530B" },
  { bg: "#FCEBF0", text: "#9E294D" },
  { bg: "#EAEFF7", text: "#354661" },
];

function getTickerFallbackPalette(ticker: string): { bg: string; text: string } {
  let hash = 0;
  for (let i = 0; i < ticker.length; i += 1) {
    hash = (hash * 31 + ticker.charCodeAt(i)) >>> 0;
  }
  return TICKER_FALLBACK_PALETTES[hash % TICKER_FALLBACK_PALETTES.length];
}

function getTickerMonogram(ticker: string): string {
  const cleaned = ticker.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  if (!cleaned) return "?";
  return cleaned.slice(0, cleaned.length <= 3 ? cleaned.length : 2);
}

function getGradeBadgeColors(grade: string): BadgeColors {
  if (grade.startsWith("A")) {
    return { border: "#9EE0BA", bg: "#E9F9F0", text: "#146B40" };
  }
  if (grade.startsWith("B")) {
    return { border: "#9BD1F2", bg: "#E8F5FE", text: "#135D8A" };
  }
  if (grade.startsWith("C")) {
    return { border: "#F4CF8E", bg: "#FFF6E5", text: "#9A550B" };
  }
  return { border: "#F5B2B8", bg: "#FFF0F1", text: "#B4232B" };
}

function getVerdictBadgeColors(verdict: string): BadgeColors {
  if (verdict === "Actionable Now" || verdict === "Hold / Trail Stop") {
    return { border: "#9EE0BA", bg: "#E9F9F0", text: "#146B40" };
  }
  if (verdict.startsWith("Wait")) {
    return { border: "#9BD1F2", bg: "#E8F5FE", text: "#135D8A" };
  }
  if (verdict.includes("Reduce") || verdict === "Pass") {
    return { border: "#F5B2B8", bg: "#FFF0F1", text: "#B4232B" };
  }
  return { border: "#D1DCE8", bg: "#F2F6FA", text: "#45546A" };
}

function getOutcomeBadgeColors(tag: OutcomeTag): BadgeColors {
  switch (tag) {
    case "Win":
      return { border: "#9EE0BA", bg: "#E9F9F0", text: "#146B40" };
    case "Loss":
      return { border: "#F5B2B8", bg: "#FFF0F1", text: "#B4232B" };
    case "Breakeven":
      return { border: "#F4CF8E", bg: "#FFF6E5", text: "#9A550B" };
    case "Passed":
      return { border: "#D1DCE8", bg: "#F2F6FA", text: "#45546A" };
  }
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function normalizeSvgForCanvas(rawSvg: string): string | null {
  const trimmed = rawSvg.trim();
  const svgStart = trimmed.search(/<svg\b/i);
  if (svgStart === -1) return null;
  const openTagMatch = trimmed.slice(svgStart).match(/^<svg\b[^>]*>/i);
  if (!openTagMatch) return null;

  const openTag = openTagMatch[0];
  const hasViewBox = /\bviewBox\s*=\s*["'][^"']+["']/i.test(openTag);
  const widthMatch = openTag.match(/\bwidth\s*=\s*["']([0-9.]+)(?:px)?["']/i);
  const heightMatch = openTag.match(/\bheight\s*=\s*["']([0-9.]+)(?:px)?["']/i);
  const origW = widthMatch ? widthMatch[1] : "18";
  const origH = heightMatch ? heightMatch[1] : "18";

  let nextOpenTag = openTag
    .replace(/\s+width\s*=\s*["'][^"']*["']/gi, "")
    .replace(/\s+height\s*=\s*["'][^"']*["']/gi, "");

  const extraAttrs = [
    !hasViewBox ? `viewBox="0 0 ${origW} ${origH}"` : "",
    'width="128"',
    'height="128"',
  ]
    .filter(Boolean)
    .join(" ");

  nextOpenTag = nextOpenTag.replace(/^<svg\b/i, `<svg ${extraAttrs}`);
  return `${nextOpenTag}${trimmed.slice(svgStart + openTag.length)}`;
}

async function loadTickerLogoImage(ticker: string): Promise<HTMLImageElement | null> {
  try {
    const res = await fetch(`/api/logos/${encodeURIComponent(ticker)}`);
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("svg")) return null;
    const svgText = await res.text();
    const normalized = normalizeSvgForCanvas(svgText);
    if (!normalized) return null;
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalized)}`;
    return await loadImage(dataUrl);
  } catch {
    return null;
  }
}

function makeFont(weight: number, size: number, family: "sans" | "mono" = "sans"): string {
  return `${weight} ${size}px ${family === "mono" ? MONO_FONT : SANS_FONT}`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string
): string[] {
  ctx.font = font;
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = "";

    const pushTokenWithBreak = (token: string) => {
      let chunk = "";
      for (const ch of token) {
        const candidate = chunk + ch;
        if (ctx.measureText(candidate).width <= maxWidth || chunk.length === 0) {
          chunk = candidate;
        } else {
          lines.push(chunk);
          chunk = ch;
        }
      }
      currentLine = chunk;
    };

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = "";
        }
        if (ctx.measureText(word).width <= maxWidth) {
          currentLine = word;
        } else {
          pushTokenWithBreak(word);
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [""];
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
  font: string,
  color: string
) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]) {
      ctx.fillText(lines[i], x, y + i * lineHeight);
    }
  }
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillAndStrokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1
) {
  traceRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawLucideIcon(
  ctx: CanvasRenderingContext2D,
  name: IconName,
  x: number,
  y: number,
  size: number,
  color: string,
  strokeWidth = 2
) {
  const scale = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const strokePath = (d: string) => {
    ctx.stroke(new Path2D(d));
  };

  const strokeCircle = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  };

  switch (name) {
    case "clock":
      strokeCircle(12, 12, 10);
      strokePath("M12 6v6l4 2");
      break;
    case "shield-alert":
      strokePath(
        "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
      );
      strokePath("M12 8v4");
      strokePath("M12 16h.01");
      break;
    case "trending-up":
      strokePath("M16 7h6v6");
      strokePath("m22 7-8.5 8.5-5-5L2 17");
      break;
    case "volume-2":
      strokePath(
        "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"
      );
      strokePath("M16 9a5 5 0 0 1 0 6");
      strokePath("M19.364 18.364a9 9 0 0 0 0-12.728");
      break;
    case "git-compare":
      strokeCircle(18, 18, 3);
      strokeCircle(6, 6, 3);
      strokePath("M13 6h3a2 2 0 0 1 2 2v7");
      strokePath("M11 18H8a2 2 0 0 1-2-2V9");
      break;
    case "target":
      strokeCircle(12, 12, 10);
      strokeCircle(12, 12, 6);
      strokeCircle(12, 12, 2);
      break;
    case "book-open":
      strokePath("M12 7v14");
      strokePath(
        "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"
      );
      break;
    case "alert-octagon":
      strokePath("M12 16h.01");
      strokePath("M12 8v4");
      strokePath(
        "M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z"
      );
      break;
  }

  ctx.restore();
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  colors: BadgeColors,
  font: string,
  options?: { padX?: number; height?: number; radius?: number; dotColor?: string }
): number {
  const padX = options?.padX ?? 10;
  const height = options?.height ?? 24;
  const radius = options?.radius ?? 6;
  const dotSize = options?.dotColor ? 7 : 0;
  const dotGap = options?.dotColor ? 6 : 0;

  ctx.font = font;
  const textWidth = ctx.measureText(text).width;
  const width = Math.ceil(padX * 2 + dotSize + dotGap + textWidth);

  fillAndStrokeRoundedRect(ctx, x, y, width, height, radius, colors.bg, colors.border, 1);

  let textX = x + padX;
  if (options?.dotColor) {
    ctx.beginPath();
    ctx.arc(x + padX + dotSize / 2, y + height / 2, dotSize / 2, 0, Math.PI * 2);
    ctx.fillStyle = options.dotColor;
    ctx.fill();
    textX += dotSize + dotGap;
  }

  ctx.font = font;
  ctx.fillStyle = colors.text;
  ctx.textBaseline = "middle";
  ctx.fillText(text, textX, y + height / 2 + 0.5);

  return width;
}

interface PillSpec {
  width: number;
  height: number;
  draw: (x: number, y: number) => void;
}

function layoutFlowItems(
  items: PillSpec[],
  startX: number,
  startY: number,
  maxWidth: number,
  gapX: number,
  gapY: number
): { totalHeight: number; positions: Array<{ x: number; y: number; item: PillSpec }> } {
  const positions: Array<{ x: number; y: number; item: PillSpec }> = [];
  let curX = startX;
  let curY = startY;
  let rowHeight = 0;

  for (const item of items) {
    const itemWidth = Math.min(item.width, maxWidth);
    if (curX > startX && curX - startX + itemWidth > maxWidth) {
      curX = startX;
      curY += rowHeight + gapY;
      rowHeight = 0;
    }
    positions.push({ x: curX, y: curY, item });
    curX += itemWidth + gapX;
    rowHeight = Math.max(rowHeight, item.height);
  }

  const totalHeight = items.length === 0 ? 0 : curY - startY + rowHeight;
  return { totalHeight, positions };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string
): string {
  ctx.font = font;
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "...";
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low <= 0 ? ellipsis : `${text.slice(0, low).trimEnd()}${ellipsis}`;
}

export async function renderLogCardToPngBlob(
  options: ExportLogCardOptions
): Promise<Blob> {
  const { log, ticker, companyName, formattedTimestamp } = options;
  const analysis = log.ai_analysis;

  const screenshotSrc = `/api/screenshots/${encodeURIComponent(log.screenshot_path)}`;
  const portraitSrc = analysis
    ? (KANA_MOOD_IMAGES[analysis.kana_mood] ?? KANA_MOOD_IMAGES["Taking Notes"])
    : null;

  const [screenshotImg, portraitImg, logoImg] = await Promise.all([
    loadImage(screenshotSrc),
    portraitSrc ? loadImage(portraitSrc) : Promise.resolve(null),
    loadTickerLogoImage(ticker),
  ]);

  const measureCanvas = document.createElement("canvas");
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) {
    throw new Error("Canvas 2D context is not available.");
  }

  // Fonts used throughout the card
  const fontBrand = makeFont(600, 11, "sans");
  const fontTicker = makeFont(700, 16, "mono");
  const fontCompany = makeFont(500, 12, "sans");
  const fontMetaMono = makeFont(500, 11.5, "mono");
  const fontOutcome = makeFont(600, 11.5, "mono");
  const fontSectionOverline = makeFont(600, 10, "sans");
  const fontNote = makeFont(400, 13.5, "sans");
  const fontPill = makeFont(500, 11.5, "sans");
  const fontPillBold = makeFont(600, 11.5, "sans");
  const fontCoachLabel = makeFont(600, 12, "sans");
  const fontCoachBody = makeFont(400, 13, "sans");
  const fontLevelLabel = makeFont(600, 10, "sans");
  const fontLevelVal = makeFont(500, 12, "mono");
  const fontLevelValBold = makeFont(600, 12, "mono");
  const fontQuadTitle = makeFont(600, 12, "sans");
  const fontQuadBody = makeFont(400, 12, "sans");
  const fontQuadBodyMed = makeFont(500, 12, "sans");
  const fontStudyTitle = makeFont(600, 11, "sans");
  const fontStudyBody = makeFont(400, 12.5, "sans");
  const fontFooter = makeFont(400, 12, "sans");
  const fontFooterBold = makeFont(600, 12, "sans");

  // 1. Measure Top Meta Bar
  const metaPadY = 12;
  const brandText = "Kana · Execution Log";
  mctx.font = fontBrand;
  const brandW = mctx.measureText(brandText).width;

  const logoSize = 28;
  const headerRow1H = logoSize;
  const metaRightReserve = brandW + 16;
  const tickerRowMaxW = INNER_W - metaRightReserve;

  mctx.font = fontTicker;
  const tickerW = mctx.measureText(ticker).width;
  const companyGap = 8;
  const companyAvailW = tickerRowMaxW - logoSize - 10 - tickerW - companyGap;
  const displayCompany =
    companyName && companyAvailW > 40
      ? truncateTextToWidth(mctx, companyName, companyAvailW, fontCompany)
      : null;

  // Build meta pills (row 2 under ticker/company)
  const metaPillSpecs: PillSpec[] = [];

  // Timestamp item (rendered as subtle borderless inline row or pill)
  mctx.font = fontMetaMono;
  const tsTextW = mctx.measureText(formattedTimestamp).width;
  const tsWidth = 14 + 5 + tsTextW;
  metaPillSpecs.push({
    width: tsWidth,
    height: 22,
    draw: () => {},
  });

  if (log.position_snapshot) {
    mctx.font = fontMetaMono;
    const snapW = 16 + mctx.measureText(log.position_snapshot).width;
    metaPillSpecs.push({
      width: snapW,
      height: 22,
      draw: () => {},
    });
  }

  if (log.outcome_tag) {
    const outcomeText =
      log.r_multiple !== null
        ? `${log.outcome_tag} (${log.r_multiple >= 0 ? "+" : ""}${log.r_multiple}R)`
        : log.outcome_tag;
    mctx.font = fontOutcome;
    const outW = 16 + mctx.measureText(outcomeText).width;
    metaPillSpecs.push({
      width: outW,
      height: 22,
      draw: () => {},
    });
  }

  const metaFlow = layoutFlowItems(metaPillSpecs, PAD_X, 0, INNER_W, 8, 6);
  const metaBarH = metaPadY + headerRow1H + 8 + metaFlow.totalHeight + metaPadY;

  // 2. Measure Screenshot + Pre-Trade Read Section
  const heroPadY = 18;
  const chartColW = 340;
  const heroGap = 18;
  const noteColW = INNER_W - chartColW - heroGap;

  let chartBoxH = 190;
  if (screenshotImg && screenshotImg.naturalWidth > 0 && screenshotImg.naturalHeight > 0) {
    const naturalRatio = screenshotImg.naturalHeight / screenshotImg.naturalWidth;
    const targetH = Math.round(chartColW * naturalRatio);
    chartBoxH = Math.max(170, Math.min(280, targetH));
  }

  const noteLines = wrapText(mctx, log.user_note, noteColW, fontNote);
  const noteLineH = 20;
  const noteHeaderH = 14;
  const noteTextH = noteLines.length * noteLineH;

  let verdictFlow = {
    totalHeight: 0,
    positions: [] as Array<{ x: number; y: number; item: PillSpec }>,
  };

  const verdictPills: Array<{
    text: string;
    colors: BadgeColors;
    font: string;
    width: number;
  }> = [];

  if (analysis) {
    const stageColors: BadgeColors = {
      border: "#D5DCC4",
      bg: "#F4F6EE",
      text: "#3B4633",
    };
    const gradeColors = getGradeBadgeColors(analysis.trade_location_grade);
    const verdictColors = getVerdictBadgeColors(analysis.timing_verdict);

    const pillEntries = [
      { text: analysis.market_stage, colors: stageColors, font: fontPill },
      { text: analysis.trade_location_grade, colors: gradeColors, font: fontPillBold },
      { text: analysis.timing_verdict, colors: verdictColors, font: fontPill },
    ];

    for (const p of pillEntries) {
      mctx.font = p.font;
      const w = Math.ceil(20 + mctx.measureText(p.text).width);
      verdictPills.push({ ...p, width: w });
    }

    verdictFlow = layoutFlowItems(
      verdictPills.map((p) => ({
        width: p.width,
        height: 25,
        draw: () => {},
      })),
      0,
      0,
      noteColW,
      8,
      7
    );
  }

  const rightColContentH =
    noteHeaderH +
    5 +
    noteTextH +
    (verdictPills.length > 0 ? 14 + verdictFlow.totalHeight : 0);

  const heroInnerH = Math.max(chartBoxH, rightColContentH);
  const heroSectionH = heroPadY + heroInnerH + heroPadY;

  // 3. Measure Kana Analysis (or Fallback)
  let bodySectionH = 0;
  const bodyPadY = 18;

  const portraitSize = 116;
  const bannerPad = 14;
  const bannerGap = 14;
  const bannerTextW = INNER_W - bannerPad * 2 - portraitSize - bannerGap;
  let coachLines: string[] = [];
  const coachLineH = 19.5;
  let bannerH = 0;

  let levelsH = 0;
  let levelCols: Array<{ label: string; lines: string[]; boxH: number }> = [];
  const levelColW = (INNER_W - 10 * 2) / 3;
  const levelPadX = 12;
  const levelPadY = 10;
  const levelLineH = 17;

  const quadColW = (INNER_W - 12) / 2;
  const quadPad = 13;
  const quadLineH = 17.5;
  let quadCards: Array<{
    title: string;
    lines: string[];
    contentH: number;
  }> = [];
  let quadRow1H = 0;
  let quadRow2H = 0;

  let studyLines: string[] = [];
  const studyLineH = 18.5;
  const studyPadX = 16;
  const studyPadY = 12;
  let studyH = 0;

  if (analysis) {
    // Banner
    coachLines = wrapText(mctx, analysis.coach_warning, bannerTextW, fontCoachBody);
    const moodBadgeH = 24;
    const bannerRightH = moodBadgeH + 8 + coachLines.length * coachLineH;
    bannerH = bannerPad * 2 + Math.max(portraitSize, bannerRightH);

    // Key levels
    const rawLevels = [
      { label: "RESISTANCE", value: analysis.key_levels.resistance, font: fontLevelVal },
      {
        label: "SUPPORT / VALUE",
        value: analysis.key_levels.support_or_value,
        font: fontLevelVal,
      },
      {
        label: "HARD INVALIDATION",
        value: analysis.key_levels.hard_invalidation,
        font: fontLevelValBold,
      },
    ];
    levelCols = rawLevels.map((lv) => {
      const lines = wrapText(mctx, lv.value, levelColW - levelPadX * 2, lv.font);
      const boxH = levelPadY * 2 + 13 + 4 + lines.length * levelLineH;
      return { label: lv.label, lines, boxH };
    });
    levelsH = Math.max(...levelCols.map((c) => c.boxH));

    // 2x2 Analytical sections
    const rawQuads = [
      {
        title: "Trend & AVWAP",
        text: analysis.trend_and_avwap_read,
        font: fontQuadBody,
      },
      {
        title: "Volume & VSA",
        text: analysis.volume_and_vsa_read,
        font: fontQuadBody,
      },
      {
        title: "Continuity Update",
        text: analysis.continuity_update,
        font: fontQuadBody,
      },
      {
        title: "If / Then Plan",
        text: analysis.if_then_plan,
        font: fontQuadBodyMed,
      },
    ];
    quadCards = rawQuads.map((q) => {
      const lines = wrapText(mctx, q.text, quadColW - quadPad * 2, q.font);
      const contentH = quadPad * 2 + 16 + 7 + lines.length * quadLineH;
      return { title: q.title, lines, contentH };
    });
    quadRow1H = Math.max(quadCards[0].contentH, quadCards[1].contentH);
    quadRow2H = Math.max(quadCards[2].contentH, quadCards[3].contentH);

    // Study note
    studyLines = wrapText(
      mctx,
      analysis.study_note,
      INNER_W - studyPadX * 2 - 4,
      fontStudyBody
    );
    studyH = studyPadY * 2 + 15 + 6 + studyLines.length * studyLineH;

    bodySectionH =
      bodyPadY +
      bannerH +
      14 +
      levelsH +
      14 +
      quadRow1H +
      12 +
      quadRow2H +
      14 +
      studyH +
      bodyPadY;
  } else {
    bodySectionH = 52;
  }

  // 4. Measure Post-Trade Review Footer (only if post_analysis_note is present)
  let footerH = 0;
  let footerLines: string[] = [];
  const footerPadY = 12;
  const footerLineH = 17.5;
  const postNotePrefix = "Post-Trade Review: ";
  if (log.post_analysis_note && log.post_analysis_note.trim()) {
    const fullNote = `${postNotePrefix}${log.post_analysis_note.trim()}`;
    footerLines = wrapText(mctx, fullNote, INNER_W, fontFooter);
    footerH = footerPadY * 2 + footerLines.length * footerLineH;
  }

  // Total Card and Canvas dimensions
  const cardHeight = metaBarH + heroSectionH + bodySectionH + footerH;
  const totalW = CARD_WIDTH + OUTER_PAD * 2;
  const totalH = cardHeight + OUTER_PAD * 2;

  const canvas = document.createElement("canvas");
  canvas.width = totalW * SCALE;
  canvas.height = totalH * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize Canvas 2D renderer.");
  }

  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Paint soft workspace backdrop gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, totalH);
  bgGrad.addColorStop(0, "#EAF5FD");
  bgGrad.addColorStop(0.5, "#F4F8FC");
  bgGrad.addColorStop(1, "#F7FAF5");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, totalW, totalH);

  // Draw card shadow + background
  ctx.save();
  ctx.shadowColor = "rgba(12, 74, 110, 0.10)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  fillAndStrokeRoundedRect(
    ctx,
    OUTER_PAD,
    OUTER_PAD,
    CARD_WIDTH,
    cardHeight,
    CARD_RADIUS,
    "#FFFFFF"
  );
  ctx.restore();

  // Clip all interior drawing to the rounded card
  ctx.save();
  traceRoundedRect(ctx, OUTER_PAD, OUTER_PAD, CARD_WIDTH, cardHeight, CARD_RADIUS);
  ctx.clip();

  const cardLeft = OUTER_PAD;
  let curY = OUTER_PAD;

  // --- DRAW TOP META BAR ---
  ctx.fillStyle = "#F6F9FC";
  ctx.fillRect(cardLeft, curY, CARD_WIDTH, metaBarH);

  // Row 1: Ticker Logo + Ticker + Company Name + Right Brand Mark
  const row1Y = curY + metaPadY;
  const logoX = cardLeft + PAD_X;
  const logoY = row1Y;

  ctx.save();
  ctx.beginPath();
  ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
  ctx.clip();
  if (logoImg && logoImg.naturalWidth > 0) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(logoX, logoY, logoSize, logoSize);
    drawCoverImage(ctx, logoImg, logoX, logoY, logoSize, logoSize);
  } else {
    const fallback = getTickerFallbackPalette(ticker);
    ctx.fillStyle = fallback.bg;
    ctx.fillRect(logoX, logoY, logoSize, logoSize);
    ctx.font = makeFont(700, 11, "mono");
    ctx.fillStyle = fallback.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      getTickerMonogram(ticker),
      logoX + logoSize / 2,
      logoY + logoSize / 2 + 0.5
    );
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Logo ring
  ctx.beginPath();
  ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(30, 38, 56, 0.12)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Ticker text
  const tickerTextX = logoX + logoSize + 10;
  ctx.font = fontTicker;
  ctx.fillStyle = "#1E2638";
  ctx.textBaseline = "middle";
  ctx.fillText(ticker, tickerTextX, logoY + logoSize / 2 + 0.5);

  if (displayCompany) {
    ctx.font = fontCompany;
    ctx.fillStyle = "#687891";
    ctx.fillText(
      displayCompany,
      tickerTextX + tickerW + companyGap,
      logoY + logoSize / 2 + 0.5
    );
  }

  // Right-aligned brand mark
  ctx.font = fontBrand;
  ctx.fillStyle = "#7A8BA3";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(brandText, cardLeft + CARD_WIDTH - PAD_X, logoY + logoSize / 2);
  ctx.textAlign = "left";

  // Row 2: Timestamp, Position Snapshot, Outcome Badge
  const row2Y = row1Y + headerRow1H + 8;
  let pillIdx = 0;

  // Timestamp item
  {
    const pos = metaFlow.positions[pillIdx++];
    const px = cardLeft + pos.x;
    const py = row2Y + pos.y;
    drawLucideIcon(ctx, "clock", px, py + 4, 14, "#7A8BA3", 2);
    ctx.font = fontMetaMono;
    ctx.fillStyle = "#46556B";
    ctx.textBaseline = "middle";
    ctx.fillText(formattedTimestamp, px + 19, py + 11.5);
  }

  if (log.position_snapshot) {
    const pos = metaFlow.positions[pillIdx++];
    const px = cardLeft + pos.x;
    const py = row2Y + pos.y;
    drawPill(
      ctx,
      px,
      py,
      log.position_snapshot,
      { border: "#D5DCC4", bg: "#F2F4EC", text: "#3B4732" },
      fontMetaMono,
      { padX: 8, height: 22, radius: 5 }
    );
  }

  if (log.outcome_tag) {
    const pos = metaFlow.positions[pillIdx++];
    const px = cardLeft + pos.x;
    const py = row2Y + pos.y;
    const outcomeText =
      log.r_multiple !== null
        ? `${log.outcome_tag} (${log.r_multiple >= 0 ? "+" : ""}${log.r_multiple}R)`
        : log.outcome_tag;
    drawPill(
      ctx,
      px,
      py,
      outcomeText,
      getOutcomeBadgeColors(log.outcome_tag),
      fontOutcome,
      { padX: 8, height: 22, radius: 5 }
    );
  }

  curY += metaBarH;

  // Meta bar bottom border
  ctx.fillStyle = "#E2EAF2";
  ctx.fillRect(cardLeft, curY - 1, CARD_WIDTH, 1);

  // --- DRAW HERO SECTION (Screenshot + Pre-Trade Read) ---
  const heroX = cardLeft + PAD_X;
  const heroY = curY + heroPadY;

  // Chart Screenshot Box
  fillAndStrokeRoundedRect(
    ctx,
    heroX,
    heroY,
    chartColW,
    chartBoxH,
    10,
    "#EDF3F9",
    "#CFDCEB",
    1
  );

  if (screenshotImg && screenshotImg.naturalWidth > 0 && screenshotImg.naturalHeight > 0) {
    ctx.save();
    traceRoundedRect(ctx, heroX, heroY, chartColW, chartBoxH, 10);
    ctx.clip();
    // Preserve full chart without cropping axes/indicators
    const scale = Math.min(
      chartColW / screenshotImg.naturalWidth,
      chartBoxH / screenshotImg.naturalHeight
    );
    const drawW = screenshotImg.naturalWidth * scale;
    const drawH = screenshotImg.naturalHeight * scale;
    const drawX = heroX + (chartColW - drawW) / 2;
    const drawY = heroY + (chartBoxH - drawH) / 2;
    ctx.drawImage(screenshotImg, drawX, drawY, drawW, drawH);
    ctx.restore();

    traceRoundedRect(ctx, heroX, heroY, chartColW, chartBoxH, 10);
    ctx.strokeStyle = "#CFDCEB";
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.font = makeFont(500, 12, "sans");
    ctx.fillStyle = "#687891";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Chart screenshot unavailable",
      heroX + chartColW / 2,
      heroY + chartBoxH / 2
    );
    ctx.textAlign = "left";
  }

  // Right Column: MY PRE-TRADE READ + Verdict Badges
  const rightX = heroX + chartColW + heroGap;
  ctx.font = fontSectionOverline;
  ctx.fillStyle = "#687891";
  ctx.textBaseline = "top";
  ctx.fillText("MY PRE-TRADE READ", rightX, heroY);

  drawLines(
    ctx,
    noteLines,
    rightX,
    heroY + noteHeaderH + 5,
    noteLineH,
    fontNote,
    "#1E2638"
  );

  if (verdictPills.length > 0) {
    const verdictStartY =
      heroY + Math.max(rightColContentH - verdictFlow.totalHeight, noteHeaderH + 5 + noteTextH + 14);
    for (let i = 0; i < verdictPills.length; i += 1) {
      const p = verdictPills[i];
      const pos = verdictFlow.positions[i];
      drawPill(ctx, rightX + pos.x, verdictStartY + pos.y, p.text, p.colors, p.font, {
        padX: 10,
        height: 25,
        radius: 6,
      });
    }
  }

  curY += heroSectionH;

  // Hero section bottom border
  ctx.fillStyle = "#E2EAF2";
  ctx.fillRect(cardLeft, curY - 1, CARD_WIDTH, 1);

  // --- DRAW KANA ANALYSIS BODY ---
  if (analysis) {
    const palette = MOOD_PALETTES[analysis.kana_mood] ?? MOOD_PALETTES["Taking Notes"];
    let secY = curY + bodyPadY;
    const secX = cardLeft + PAD_X;

    // A. Kana Reaction & Coach Warning Banner
    fillAndStrokeRoundedRect(
      ctx,
      secX,
      secY,
      INNER_W,
      bannerH,
      12,
      palette.calloutBg,
      palette.calloutBorder,
      1
    );

    const pX = secX + bannerPad;
    const pY = secY + (bannerH - portraitSize) / 2;

    fillAndStrokeRoundedRect(
      ctx,
      pX,
      pY,
      portraitSize,
      portraitSize,
      14,
      palette.bg,
      palette.border,
      2
    );

    if (portraitImg && portraitImg.naturalWidth > 0) {
      ctx.save();
      traceRoundedRect(ctx, pX + 1, pY + 1, portraitSize - 2, portraitSize - 2, 13);
      ctx.clip();
      drawCoverImage(ctx, portraitImg, pX + 1, pY + 1, portraitSize - 2, portraitSize - 2);
      ctx.restore();
    }

    const bannerRightX = pX + portraitSize + bannerGap;
    const bannerRightTop = secY + bannerPad;

    const moodPillW = drawPill(
      ctx,
      bannerRightX,
      bannerRightTop,
      `Kana: ${analysis.kana_mood}`,
      {
        border: palette.badgeBorder,
        bg: palette.badgeBg,
        text: palette.badgeText,
      },
      fontPill,
      { padX: 10, height: 24, radius: 12, dotColor: palette.dot }
    );

    const warnLabelX = bannerRightX + moodPillW + 10;
    drawLucideIcon(ctx, "shield-alert", warnLabelX, bannerRightTop + 5, 14, "#BD242D", 2);
    ctx.font = fontCoachLabel;
    ctx.fillStyle = "#BD242D";
    ctx.textBaseline = "middle";
    ctx.fillText("Coach Warning", warnLabelX + 19, bannerRightTop + 12);

    drawLines(
      ctx,
      coachLines,
      bannerRightX,
      bannerRightTop + 32,
      coachLineH,
      fontCoachBody,
      palette.warningText
    );

    secY += bannerH + 14;

    // B. Key Levels Bar (3 columns)
    const levelThemes = [
      {
        border: "#F4D092",
        bg: "#FFF8EB",
        labelColor: "#A35A0A",
        valColor: "#6E3B04",
        font: fontLevelVal,
      },
      {
        border: "#A6E3C0",
        bg: "#ECFBF2",
        labelColor: "#177245",
        valColor: "#0E4F2F",
        font: fontLevelVal,
      },
      {
        border: "#F5B5BB",
        bg: "#FFF1F2",
        labelColor: "#B8252E",
        valColor: "#85161D",
        font: fontLevelValBold,
      },
    ];

    for (let i = 0; i < 3; i += 1) {
      const lx = secX + i * (levelColW + 10);
      const theme = levelThemes[i];
      const col = levelCols[i];
      fillAndStrokeRoundedRect(
        ctx,
        lx,
        secY,
        levelColW,
        levelsH,
        8,
        theme.bg,
        theme.border,
        1
      );
      ctx.font = fontLevelLabel;
      ctx.fillStyle = theme.labelColor;
      ctx.textBaseline = "top";
      ctx.fillText(col.label, lx + levelPadX, secY + levelPadY);

      drawLines(
        ctx,
        col.lines,
        lx + levelPadX,
        secY + levelPadY + 17,
        levelLineH,
        theme.font,
        theme.valColor
      );
    }

    secY += levelsH + 14;

    // C. 4 Analytical Sections (2x2 Grid)
    const quadThemes: Array<{
      icon: IconName;
      iconColor: string;
      titleColor: string;
      border: string;
      bg: string;
      bodyColor: string;
      font: string;
    }> = [
      {
        icon: "trending-up",
        iconColor: "#15699B",
        titleColor: "#15699B",
        border: "#DCE7F2",
        bg: "#F8FBFE",
        bodyColor: "#354359",
        font: fontQuadBody,
      },
      {
        icon: "volume-2",
        iconColor: "#5A44A8",
        titleColor: "#5A44A8",
        border: "#E1DCF7",
        bg: "#F9F8FF",
        bodyColor: "#354359",
        font: fontQuadBody,
      },
      {
        icon: "git-compare",
        iconColor: "#6B7B5C",
        titleColor: "#3F4D36",
        border: "#DCE2CE",
        bg: "#F8FAF3",
        bodyColor: "#354359",
        font: fontQuadBody,
      },
      {
        icon: "target",
        iconColor: "#1E88C7",
        titleColor: "#125C8A",
        border: "#A8D7F2",
        bg: "#EDF7FE",
        bodyColor: "#1B2B40",
        font: fontQuadBodyMed,
      },
    ];

    const drawQuadCard = (idx: number, qx: number, qy: number, qh: number) => {
      const theme = quadThemes[idx];
      const card = quadCards[idx];
      fillAndStrokeRoundedRect(
        ctx,
        qx,
        qy,
        quadColW,
        qh,
        8,
        theme.bg,
        theme.border,
        1
      );
      drawLucideIcon(ctx, theme.icon, qx + quadPad, qy + quadPad + 1, 14, theme.iconColor, 2);
      ctx.font = fontQuadTitle;
      ctx.fillStyle = theme.titleColor;
      ctx.textBaseline = "top";
      ctx.fillText(card.title, qx + quadPad + 20, qy + quadPad + 1);

      drawLines(
        ctx,
        card.lines,
        qx + quadPad,
        qy + quadPad + 23,
        quadLineH,
        theme.font,
        theme.bodyColor
      );
    };

    drawQuadCard(0, secX, secY, quadRow1H);
    drawQuadCard(1, secX + quadColW + 12, secY, quadRow1H);
    secY += quadRow1H + 12;

    drawQuadCard(2, secX, secY, quadRow2H);
    drawQuadCard(3, secX + quadColW + 12, secY, quadRow2H);
    secY += quadRow2H + 14;

    // D. Kana's Study Note (.study-notebook-surface)
    ctx.save();
    traceRoundedRect(ctx, secX, secY, INNER_W, studyH, 8);
    ctx.clip();

    // Base fill
    ctx.fillStyle = "#FFFDFB";
    ctx.fillRect(secX, secY, INNER_W, studyH);

    // 20px x 20px subtle sky-blue notebook grid
    ctx.strokeStyle = "rgba(30, 136, 199, 0.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = secX + 20; gx < secX + INNER_W; gx += 20) {
      ctx.moveTo(gx + 0.5, secY);
      ctx.lineTo(gx + 0.5, secY + studyH);
    }
    for (let gy = secY + 20; gy < secY + studyH; gy += 20) {
      ctx.moveTo(secX, gy + 0.5);
      ctx.lineTo(secX + INNER_W, gy + 0.5);
    }
    ctx.stroke();

    // 4px left blush accent bar
    ctx.fillStyle = "#EC8FA6";
    ctx.fillRect(secX, secY, 4, studyH);
    ctx.restore();

    // Outer border for Study Note
    traceRoundedRect(ctx, secX, secY, INNER_W, studyH, 8);
    ctx.strokeStyle = "#F2C3CE";
    ctx.lineWidth = 1;
    ctx.stroke();

    const studyTextX = secX + 4 + studyPadX;
    const studyHeaderY = secY + studyPadY;
    drawLucideIcon(ctx, "book-open", studyTextX, studyHeaderY, 14, "#B8385A", 2);
    ctx.font = fontStudyTitle;
    ctx.fillStyle = "#B8385A";
    ctx.textBaseline = "top";
    ctx.fillText("KANA'S STUDY NOTE", studyTextX + 20, studyHeaderY + 1.5);

    drawLines(
      ctx,
      studyLines,
      studyTextX,
      studyHeaderY + 21,
      studyLineH,
      fontStudyBody,
      "#2A3347"
    );
  } else {
    // Fallback strip when ai_analysis is null
    const fbY = curY + 18;
    drawLucideIcon(ctx, "alert-octagon", cardLeft + PAD_X, fbY, 16, "#A85D0E", 2);
    ctx.font = makeFont(500, 12, "sans");
    ctx.fillStyle = "#A85D0E";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Stored AI response could not be parsed cleanly.",
      cardLeft + PAD_X + 24,
      fbY + 8
    );
  }

  curY += bodySectionH;

  // --- DRAW POST-TRADE REVIEW FOOTER ---
  if (footerH > 0) {
    ctx.fillStyle = "#F6F9FC";
    ctx.fillRect(cardLeft, curY, CARD_WIDTH, footerH);
    ctx.fillStyle = "#E2EAF2";
    ctx.fillRect(cardLeft, curY, CARD_WIDTH, 1);

    const fTextX = cardLeft + PAD_X;
    const fTextY = curY + footerPadY;

    // Draw line 0 with bold "Post-Trade Review: " prefix
    const firstLine = footerLines[0] ?? "";
    if (firstLine.startsWith(postNotePrefix)) {
      ctx.font = fontFooterBold;
      ctx.fillStyle = "#1E2638";
      ctx.textBaseline = "top";
      ctx.fillText(postNotePrefix, fTextX, fTextY);
      const prefixW = ctx.measureText(postNotePrefix).width;

      ctx.font = fontFooter;
      ctx.fillStyle = "#3C4A60";
      ctx.fillText(firstLine.slice(postNotePrefix.length), fTextX + prefixW, fTextY);
    } else {
      drawLines(ctx, [firstLine], fTextX, fTextY, footerLineH, fontFooter, "#3C4A60");
    }

    if (footerLines.length > 1) {
      drawLines(
        ctx,
        footerLines.slice(1),
        fTextX,
        fTextY + footerLineH,
        footerLineH,
        fontFooter,
        "#3C4A60"
      );
    }
  }

  ctx.restore(); // End card interior clip

  // Crisp outer card border
  traceRoundedRect(ctx, OUTER_PAD, OUTER_PAD, CARD_WIDTH, cardHeight, CARD_RADIUS);
  ctx.strokeStyle = "#D4E1EE";
  ctx.lineWidth = 1;
  ctx.stroke();

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Failed to encode log card as PNG."));
        }
      },
      "image/png",
      1
    );
  });
}

function buildExportFilename(ticker: string, createdAt: string): string {
  const safeTicker = ticker.replace(/[^A-Za-z0-9._-]/g, "").toUpperCase() || "LOG";
  const isoCandidate = createdAt.includes("T")
    ? createdAt
    : `${createdAt.replace(" ", "T")}Z`;
  const parsed = new Date(isoCandidate);
  const datePart = Number.isNaN(parsed.getTime())
    ? "snapshot"
    : parsed.toISOString().slice(0, 10);
  return `kana-${safeTicker}-${datePart}.png`;
}

function triggerPngDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyLogCardImageToClipboard(
  options: ExportLogCardOptions
): Promise<"copied" | "downloaded"> {
  // Construct the PNG blob promise synchronously before awaiting clipboard write
  // so WebKit/Safari preserves the user activation gesture.
  const blobPromise = renderLogCardToPngBlob(options);
  const filename = buildExportFilename(options.ticker, options.log.created_at);

  const canWriteImageClipboard =
    typeof navigator !== "undefined" &&
    Boolean(navigator.clipboard?.write) &&
    typeof ClipboardItem !== "undefined";

  if (canWriteImageClipboard) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "image/png": blobPromise,
        }),
      ]);
      return "copied";
    } catch {
      // Some Chromium/Firefox versions do not accept a Promise inside ClipboardItem;
      // fall back to awaiting the resolved Blob and retrying once.
      const resolvedBlob = await blobPromise;
      try {
        await navigator.clipboard.write([
          new ClipboardItem({
            "image/png": resolvedBlob,
          }),
        ]);
        return "copied";
      } catch {
        triggerPngDownload(resolvedBlob, filename);
        return "downloaded";
      }
    }
  }

  const resolvedBlob = await blobPromise;
  triggerPngDownload(resolvedBlob, filename);
  return "downloaded";
}
