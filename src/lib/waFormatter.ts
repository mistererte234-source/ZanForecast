import {
  ForecastNarrative,
  ForecastScope,
  GroupedForecastRow,
  WeatherData,
} from '../types/weather';

export function buildShareUrl(data: WeatherData, scope: ForecastScope): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://zanfor.zandev.id';
  const params = new URLSearchParams({
    lat: String(Number(data.location.lat.toFixed(3))),
    lon: String(Number(data.location.lon.toFixed(3))),
    name: data.location.name,
  });
  if (scope !== 'tonight') {
    params.set('scope', scope);
  }
  return `${origin}/?${params.toString()}`;
}

/**
 * Formats a clean, compact WhatsApp message.
 * Note: Uses `useSafeSymbols=true` for direct `whatsapp://` / `api.whatsapp.com` URL links
 * because WhatsApp Desktop redirector sometimes mangles 4-byte emojis into ``.
 * Clipboard copy uses full crisp emojis!
 */
export function formatWhatsAppText(
  data: WeatherData,
  narrative: ForecastNarrative,
  rows: GroupedForecastRow[],
  scope: ForecastScope,
  useSafeSymbols = false
): string {
  const url = buildShareUrl(data, scope);
  const lines: string[] = [];

  const pin = useSafeSymbols ? '▸' : '📍';
  const spark = useSafeSymbols ? '✦' : '✨';
  const cal = useSafeSymbols ? '▸' : '📅';
  const clk = useSafeSymbols ? '▸' : '🕒';
  const drop = useSafeSymbols ? 'Hujan' : '💧';
  const tipIcon = useSafeSymbols ? 'i' : '💡';
  const linkIcon = useSafeSymbols ? '→' : '🔗';

  lines.push(`${pin} *${data.location.name}*`);
  lines.push(`_${narrative.windowLabel.charAt(0).toUpperCase() + narrative.windowLabel.slice(1)} • Update ${data.updatedAt} ${data.tzLabel}_`);
  lines.push('');
  lines.push(`${spark} ${narrative.leadBefore}*${narrative.highlight}*${narrative.leadAfter}`);
  lines.push('');

  if (scope === 'week') {
    lines.push(`${cal} *Ringkasan 7 Hari Ke Depan:*`);
    for (const d of data.daily) {
      const icon = useSafeSymbols ? '•' : d.emoji;
      lines.push(`${icon} *${d.dayName} (${d.dateShort})* — ${d.label} | ${d.tempMin}°–${d.tempMax}°C | ${drop} ${d.precipProbMax}%`);
    }
  } else {
    lines.push(`${clk} *Prakiraan Per Jam:*`);
    for (const r of rows) {
      const icon = useSafeSymbols ? '' : `${r.emoji} `;
      lines.push(`• *${r.timeRange}*  ${icon}${r.condition} — ${r.tempText} (${drop} ${r.probText})`);
    }
  }

  lines.push('');
  lines.push(`_${tipIcon === 'i' ? 'Tips:' : tipIcon} ${narrative.tip.replace(/^Tips:\s*/i, '')}_`);
  lines.push('');
  lines.push(`${linkIcon} Live: ${url}`);
  lines.push(`— via *ZanForecast* (zandev.id)`);

  return lines.join('\n');
}

export function buildWhatsAppSendUrl(text: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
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
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export type CardFormat = 'post' | 'status';

/**
 * Generates a crisp, high-DPI iOS Glassmorphism PNG card on HTML5 Canvas
 * ready to share straight to WhatsApp Chat / Group (4:5) or WA Status (9:16).
 */
export async function generateForecastCardBlob(
  data: WeatherData,
  narrative: ForecastNarrative,
  rows: GroupedForecastRow[],
  scope: ForecastScope,
  format: CardFormat
): Promise<Blob> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const width = 1080;
  const height = format === 'status' ? 1920 : 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const font = (size: number, weight = 500) =>
    `${weight} ${size}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;

  // 1. Rich mood-aware ambient background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  if (data.mood === 'storm') {
    bgGrad.addColorStop(0, '#070B14');
    bgGrad.addColorStop(0.5, '#111834');
    bgGrad.addColorStop(1, '#080A16');
  } else if (data.mood === 'rain') {
    bgGrad.addColorStop(0, '#060D1A');
    bgGrad.addColorStop(0.5, '#0C2036');
    bgGrad.addColorStop(1, '#07101E');
  } else if (data.mood === 'clear-day') {
    bgGrad.addColorStop(0, '#081830');
    bgGrad.addColorStop(0.55, '#0F2E54');
    bgGrad.addColorStop(1, '#071426');
  } else {
    bgGrad.addColorStop(0, '#060A16');
    bgGrad.addColorStop(0.55, '#101B36');
    bgGrad.addColorStop(1, '#070B14');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Ambient glow orbs
  const orb1 = ctx.createRadialGradient(220, 260, 20, 220, 260, 520);
  orb1.addColorStop(0, data.mood === 'storm' ? 'rgba(99, 102, 241, 0.36)' : 'rgba(56, 189, 248, 0.32)');
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(900, height - 320, 20, 900, height - 320, 480);
  orb2.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  // Vertical padding & outer glass card
  const padX = 64;
  const topY = format === 'status' ? 140 : 68;
  const cardW = width - padX * 2;
  const cardH = format === 'status' ? height - 290 : height - 150;

  drawRoundedRect(ctx, padX, topY, cardW, cardH, 44);
  const glassGrad = ctx.createLinearGradient(0, topY, 0, topY + cardH);
  glassGrad.addColorStop(0, 'rgba(255,255,255,0.095)');
  glassGrad.addColorStop(1, 'rgba(255,255,255,0.035)');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.stroke();

  const innerX = padX + 54;
  const innerW = cardW - 108;
  let y = topY + 64;

  // Header: Brand pill + live time
  ctx.font = font(24, 700);
  ctx.fillStyle = '#38BDF8';
  ctx.fillText('⚡ ZANFORECAST', innerX, y + 26);

  ctx.font = font(22, 500);
  ctx.fillStyle = 'rgba(226,232,240,0.68)';
  const updateStr = `Update ${data.updatedAt} ${data.tzLabel}`;
  const upW = ctx.measureText(updateStr).width;
  ctx.fillText(updateStr, innerX + innerW - upW, y + 26);
  y += 80;

  // Location & Big temp hero row
  ctx.font = font(48, 800);
  ctx.fillStyle = '#FFFFFF';
  const locLines = wrapTextLines(ctx, `📍 ${data.location.name}`, innerW - 220);
  for (const l of locLines.slice(0, 2)) {
    ctx.fillText(l, innerX, y + 36);
    y += 58;
  }

  // Right-aligned current temp badge
  const heroRightY = topY + 146;
  ctx.font = font(84, 800);
  ctx.fillStyle = '#FFFFFF';
  const tempStr = `${data.current.temp}°`;
  const tempW = ctx.measureText(tempStr).width;
  ctx.fillText(tempStr, innerX + innerW - tempW, heroRightY + 58);

  ctx.font = font(24, 600);
  ctx.fillStyle = '#BAE6FD';
  const condStr = `${data.current.emoji} ${data.current.label}`;
  const condW = ctx.measureText(condStr).width;
  ctx.fillText(condStr, innerX + innerW - condW, heroRightY + 98);

  // Subtitle area detail
  ctx.font = font(23, 500);
  ctx.fillStyle = 'rgba(203,213,225,0.72)';
  ctx.fillText(`${data.location.areaDetail} • Peluang hujan ${data.current.precipProb}%`, innerX, y + 18);
  y += 74;

  // AI Summary Card inside
  ctx.font = font(28, 600);
  const fullSummary = `${narrative.leadBefore}${narrative.highlight}${narrative.leadAfter}`;
  const summaryLines = wrapTextLines(ctx, fullSummary, innerW - 64);
  ctx.font = font(23, 400);
  const trendLines = wrapTextLines(ctx, narrative.trendParagraph, innerW - 64);
  const boxH = 82 + summaryLines.length * 42 + 18 + Math.min(trendLines.length, 4) * 34 + 28;

  drawRoundedRect(ctx, innerX, y, innerW, boxH, 28);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
  ctx.stroke();

  let sy = y + 48;
  ctx.font = font(22, 700);
  ctx.fillStyle = '#93C5FD';
  ctx.fillText('✦ RINGKASAN PINTAR', innerX + 32, sy);
  sy += 44;

  ctx.font = font(27, 600);
  ctx.fillStyle = '#F8FAFC';
  for (const line of summaryLines) {
    ctx.fillText(line, innerX + 32, sy);
    sy += 42;
  }

  sy += 12;
  ctx.font = font(22, 400);
  ctx.fillStyle = 'rgba(203,213,225,0.84)';
  for (const line of trendLines.slice(0, 4)) {
    ctx.fillText(line, innerX + 32, sy);
    sy += 34;
  }

  y += boxH + 44;

  // Tip box geometry reserved BEFORE drawing table so nothing EVER overlaps!
  const tipBoxH = 74;
  const tipBottomPad = 38;
  const tipY = topY + cardH - tipBottomPad - tipBoxH;
  const tableBottomLimit = tipY - 26;

  // Table header with wide, non-overlapping columns (innerW = 844px)
  ctx.font = font(21, 700);
  ctx.fillStyle = 'rgba(148,163,184,0.88)';
  const colJam = innerX + 16;
  const colCond = innerX + 222;
  const colTempRight = innerX + 662;
  const colProbRight = innerX + innerW - 16;

  ctx.textAlign = 'left';
  ctx.fillText(scope === 'week' ? 'HARI' : 'JAM', colJam, y);
  ctx.fillText('KONDISI CUACA', colCond, y);
  ctx.textAlign = 'right';
  ctx.fillText('SUHU', colTempRight, y);
  ctx.fillText('HUJAN', colProbRight, y);
  ctx.textAlign = 'left';
  y += 18;

  ctx.beginPath();
  ctx.moveTo(innerX, y);
  ctx.lineTo(innerX + innerW, y);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  y += 14;

  const availableH = Math.max(200, tableBottomLimit - y);
  const sourceItems = scope === 'week' ? data.daily : rows;
  const minRowH = format === 'status' ? 76 : 64;
  const maxRowH = format === 'status' ? 88 : 74;
  const maxRowsFit = Math.max(3, Math.floor(availableH / minRowH));
  const itemsToDraw = sourceItems.slice(0, maxRowsFit);
  const rowH = Math.min(maxRowH, Math.floor(availableH / Math.max(1, itemsToDraw.length)));

  if (scope === 'week') {
    for (const d of itemsToDraw as typeof data.daily) {
      const rowTop = y;
      const pillH = rowH - 8;
      const textY = rowTop + pillH / 2 + 8;
      const isPeak = d.precipProbMax >= 70;

      if (isPeak) {
        drawRoundedRect(ctx, innerX, rowTop, innerW, pillH, 16);
        ctx.fillStyle = 'rgba(99, 102, 241, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(129, 140, 248, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.textAlign = 'left';
      ctx.font = font(22, 600);
      ctx.fillStyle = '#F1F5F9';
      ctx.fillText(`${d.dayName} ${d.dateShort}`, colJam, textY);

      ctx.font = font(22, 500);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(`${d.emoji}  ${d.label}`, colCond, textY);

      ctx.textAlign = 'right';
      ctx.font = font(22, 600);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(`${d.tempMin}°–${d.tempMax}°`, colTempRight, textY);

      ctx.font = font(22, 700);
      ctx.fillStyle = d.precipProbMax >= 60 ? '#7DD3FC' : 'rgba(203,213,225,0.92)';
      ctx.fillText(`${d.precipProbMax}%`, colProbRight, textY);
      ctx.textAlign = 'left';

      y += rowH;
    }
  } else {
    for (const r of itemsToDraw as GroupedForecastRow[]) {
      const rowTop = y;
      const pillH = rowH - 8;
      const textY = rowTop + pillH / 2 + 8;
      const isPeak = r.maxProb >= 70 || r.severity >= 4.5;

      if (isPeak) {
        drawRoundedRect(ctx, innerX, rowTop, innerW, pillH, 16);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(innerX + 12, rowTop + rowH - 2);
        ctx.lineTo(innerX + innerW - 12, rowTop + rowH - 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.textAlign = 'left';
      ctx.font = font(22, 600);
      ctx.fillStyle = isPeak ? '#FFFFFF' : '#E2E8F0';
      ctx.fillText(r.timeRange, colJam, textY);

      ctx.font = font(22, 500);
      ctx.fillStyle = isPeak ? '#FFFFFF' : '#E2E8F0';
      ctx.fillText(`${r.emoji}  ${r.condition}`, colCond, textY);

      ctx.textAlign = 'right';
      ctx.font = font(22, 600);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(r.tempText, colTempRight, textY);

      ctx.font = font(22, 700);
      ctx.fillStyle = r.maxProb >= 60 ? '#7DD3FC' : 'rgba(203,213,225,0.92)';
      ctx.fillText(r.probText, colProbRight, textY);
      ctx.textAlign = 'left';

      y += rowH;
    }
  }

  // Tip badge cleanly anchored below table (zero overlap!)
  drawRoundedRect(ctx, innerX, tipY, innerW, tipBoxH, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const cleanTip = `💡 ${narrative.tip.replace(/^Tips:\s*/i, '')}`;
  ctx.font = font(20, 500);
  ctx.fillStyle = 'rgba(226,232,240,0.9)';
  const tipLines = wrapTextLines(ctx, cleanTip, innerW - 52).slice(0, 2);
  if (tipLines.length === 1) {
    ctx.fillText(tipLines[0], innerX + 26, tipY + 44);
  } else {
    ctx.fillText(tipLines[0], innerX + 26, tipY + 32);
    ctx.fillText(tipLines[1], innerX + 26, tipY + 56);
  }

  // Footer watermark outside card
  const footY = topY + cardH + 54;
  ctx.font = font(23, 600);
  ctx.fillStyle = 'rgba(148,163,184,0.8)';
  const footerText = 'zanfor.zandev.id  •  crafted by zandev.id';
  const fw = ctx.measureText(footerText).width;
  ctx.fillText(footerText, (width - fw) / 2, footY);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gagal bikin kartu gambar.'));
    }, 'image/png');
  });
}
