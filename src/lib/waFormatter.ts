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

function drawRichHighlightedText(
  ctx: CanvasRenderingContext2D,
  before: string,
  highlight: string,
  after: string,
  startX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number
): number {
  type Token = { text: string; isHighlight: boolean };
  const tokens: Token[] = [];

  for (const w of before.split(' ').filter(Boolean)) tokens.push({ text: w, isHighlight: false });
  for (const w of highlight.split(' ').filter(Boolean)) tokens.push({ text: w, isHighlight: true });
  for (const w of after.split(' ').filter(Boolean)) tokens.push({ text: w, isHighlight: false });

  // Build wrapped lines of tokens
  const lines: Token[][] = [];
  let curLine: Token[] = [];
  let curW = 0;
  const spaceW = ctx.measureText(' ').width;

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    // Keep standalone punctuation attached to previous token
    const isPunct = /^[.,!?;:]+$/.test(tk.text);
    const w = ctx.measureText(tk.text).width;
    const needed = curLine.length === 0 ? w : (isPunct ? w : spaceW + w);

    if (curLine.length > 0 && curW + needed > maxWidth && !isPunct) {
      lines.push(curLine);
      curLine = [tk];
      curW = w;
    } else {
      curLine.push(tk);
      curW += needed;
    }
  }
  if (curLine.length) lines.push(curLine);

  let y = startY;
  for (const line of lines) {
    let x = startX;

    // Pass 1: draw highlight pills behind consecutive highlighted words on this line
    let i = 0;
    while (i < line.length) {
      if (!line[i].isHighlight) {
        const isPunct = /^[.,!?;:]+$/.test(line[i].text);
        x += (i > 0 && !isPunct ? spaceW : 0) + ctx.measureText(line[i].text).width;
        i++;
        continue;
      }
      const segStartX = x + (i > 0 ? spaceW : 0);
      let segW = 0;
      let j = i;
      while (j < line.length && line[j].isHighlight) {
        const isPunct = /^[.,!?;:]+$/.test(line[j].text);
        segW += (j > i && !isPunct ? spaceW : 0) + ctx.measureText(line[j].text).width;
        j++;
      }
      drawRoundedRect(ctx, segStartX - 5, y - 24, segW + 10, 32, 7);
      const hlGrad = ctx.createLinearGradient(segStartX, y, segStartX + segW, y);
      hlGrad.addColorStop(0, 'rgba(59, 130, 246, 0.46)');
      hlGrad.addColorStop(1, 'rgba(99, 102, 241, 0.50)');
      ctx.fillStyle = hlGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();

      x = segStartX + segW;
      i = j;
    }

    // Pass 2: draw text on top
    x = startX;
    for (let k = 0; k < line.length; k++) {
      const tk = line[k];
      const isPunct = /^[.,!?;:]+$/.test(tk.text);
      if (k > 0 && !isPunct) x += spaceW;
      ctx.fillStyle = tk.isHighlight ? '#FFFFFF' : '#E2E8F0';
      ctx.fillText(tk.text, x, y);
      x += ctx.measureText(tk.text).width;
    }
    y += lineHeight;
  }

  return y;
}

function drawForecastTrendChartOnCanvas(
  ctx: CanvasRenderingContext2D,
  hours: { hourLabel: string; temp: number; precipProb: number }[],
  x: number,
  y: number,
  w: number,
  h: number,
  tzLabel: string,
  font: (s: number, wt?: number) => string
) {
  if (hours.length < 2) return;

  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const temps = hours.map((it) => it.temp);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);

  ctx.textAlign = 'left';
  ctx.font = font(18, 700);
  ctx.fillStyle = 'rgba(148,163,184,0.9)';
  ctx.fillText(`GRAFIK SUHU & PELUANG HUJAN (${tzLabel})`, x + 26, y + 34);

  ctx.textAlign = 'right';
  ctx.font = font(18, 600);
  ctx.fillStyle = '#BAE6FD';
  ctx.fillText(`${minT}° – ${maxT}°C`, x + w - 26, y + 34);
  ctx.textAlign = 'left';

  const padX = 48;
  const plotTop = y + 72;
  const plotBottom = y + h - 42;
  const plotW = w - padX * 2;
  const plotH = plotBottom - plotTop;
  const tMin = minT - 1;
  const tRange = Math.max(2, (maxT + 1) - tMin);

  const pts = hours.map((it, i) => ({
    px: x + padX + (i / (hours.length - 1)) * plotW,
    py: plotTop + plotH - ((it.temp - tMin) / tRange) * plotH,
    it,
  }));

  // Subtle rain probability bars behind curve
  for (const p of pts) {
    const barW = 28;
    const barH = Math.max(4, (p.it.precipProb / 100) * (plotH * 0.72));
    drawRoundedRect(ctx, p.px - barW / 2, plotBottom - barH, barW, barH, 8);
    ctx.fillStyle = p.it.precipProb >= 60 ? 'rgba(56, 189, 248, 0.28)' : 'rgba(56, 189, 248, 0.13)';
    ctx.fill();
  }

  // Area fill under temperature Bezier curve
  ctx.beginPath();
  pts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.px, p.py);
    else {
      const prev = pts[i - 1];
      const mx = (prev.px + p.px) / 2;
      ctx.bezierCurveTo(mx, prev.py, mx, p.py, p.px, p.py);
    }
  });
  ctx.lineTo(pts[pts.length - 1].px, plotBottom);
  ctx.lineTo(pts[0].px, plotBottom);
  ctx.closePath();
  const fillGrad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
  fillGrad.addColorStop(0, 'rgba(56, 189, 248, 0.30)');
  fillGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Stroke curve
  ctx.beginPath();
  pts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.px, p.py);
    else {
      const prev = pts[i - 1];
      const mx = (prev.px + p.px) / 2;
      ctx.bezierCurveTo(mx, prev.py, mx, p.py, p.px, p.py);
    }
  });
  const strokeGrad = ctx.createLinearGradient(x + padX, 0, x + w - padX, 0);
  strokeGrad.addColorStop(0, '#38BDF8');
  strokeGrad.addColorStop(0.5, '#818CF8');
  strokeGrad.addColorStop(1, '#38BDF8');
  ctx.strokeStyle = strokeGrad;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Points + labels
  ctx.textAlign = 'center';
  for (const p of pts) {
    const isHotPeak = p.it.precipProb >= 70;
    ctx.beginPath();
    ctx.arc(p.px, p.py, isHotPeak ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = isHotPeak ? '#FACC15' : '#E0F2FE';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0F172A';
    ctx.stroke();

    ctx.font = font(18, 700);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`${p.it.temp}°`, p.px, p.py - 14);

    ctx.font = font(16, 500);
    ctx.fillStyle = 'rgba(148,163,184,0.92)';
    ctx.fillText(p.it.hourLabel, p.px, plotBottom + 24);
  }
  ctx.textAlign = 'left';
}

export type CardFormat = 'post' | 'status';

/**
 * Generates a full, high-DPI iOS Glassmorphism PNG card on HTML5 Canvas
 * with complete web-level detail: Hero stats, glowing highlighted summary,
 * full grouped table with rain bars, smooth temperature chart, tip & watermark.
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
  const height = format === 'status' ? 1920 : 1520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const font = (size: number, weight = 500) =>
    `${weight} ${size}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;

  // 1. Mood-aware ambient background
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  if (data.mood === 'storm') {
    bgGrad.addColorStop(0, '#070B14');
    bgGrad.addColorStop(0.5, '#111936');
    bgGrad.addColorStop(1, '#080B18');
  } else if (data.mood === 'rain') {
    bgGrad.addColorStop(0, '#060D1A');
    bgGrad.addColorStop(0.5, '#0C2138');
    bgGrad.addColorStop(1, '#07111F');
  } else if (data.mood === 'clear-day') {
    bgGrad.addColorStop(0, '#081830');
    bgGrad.addColorStop(0.55, '#0F2E54');
    bgGrad.addColorStop(1, '#071426');
  } else {
    bgGrad.addColorStop(0, '#060A16');
    bgGrad.addColorStop(0.55, '#101C38');
    bgGrad.addColorStop(1, '#070B14');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Ambient glow orbs
  const orb1 = ctx.createRadialGradient(200, 220, 20, 200, 220, 560);
  orb1.addColorStop(0, data.mood === 'storm' ? 'rgba(99, 102, 241, 0.36)' : 'rgba(56, 189, 248, 0.34)');
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(920, height - 300, 20, 920, height - 300, 520);
  orb2.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  const padX = 56;
  const topY = format === 'status' ? 112 : 54;
  const cardW = width - padX * 2;
  const cardH = format === 'status' ? height - 224 : height - 132;

  drawRoundedRect(ctx, padX, topY, cardW, cardH, 42);
  const glassGrad = ctx.createLinearGradient(0, topY, 0, topY + cardH);
  glassGrad.addColorStop(0, 'rgba(255,255,255,0.09)');
  glassGrad.addColorStop(1, 'rgba(255,255,255,0.03)');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.stroke();

  const innerX = padX + 48;
  const innerW = cardW - 96;
  let y = topY + 54;

  // Header brand + live status
  ctx.font = font(21, 800);
  ctx.fillStyle = '#38BDF8';
  ctx.fillText('⚡ ZANFORECAST LIVE', innerX, y + 20);

  ctx.textAlign = 'right';
  ctx.font = font(20, 500);
  ctx.fillStyle = 'rgba(226,232,240,0.72)';
  ctx.fillText(`Update ${data.updatedAt} ${data.tzLabel}`, innerX + innerW, y + 20);
  ctx.textAlign = 'left';
  y += 62;

  // Location & Big Temp
  const heroRightY = y + 8;
  ctx.font = font(46, 800);
  ctx.fillStyle = '#FFFFFF';
  const locLines = wrapTextLines(ctx, `📍 ${data.location.name}`, innerW - 230);
  for (const l of locLines.slice(0, 2)) {
    ctx.fillText(l, innerX, y + 34);
    y += 52;
  }

  ctx.font = font(22, 500);
  ctx.fillStyle = 'rgba(203,213,225,0.76)';
  ctx.fillText(data.location.areaDetail, innerX, y + 10);

  ctx.textAlign = 'right';
  ctx.font = font(84, 800);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(`${data.current.temp}°`, innerX + innerW, heroRightY + 58);
  ctx.font = font(23, 600);
  ctx.fillStyle = '#BAE6FD';
  ctx.fillText(`${data.current.emoji} ${data.current.label}`, innerX + innerW, heroRightY + 94);
  ctx.textAlign = 'left';

  y = Math.max(y + 38, heroRightY + 114);

  // 4 Micro-stats bar (exact parity with web!)
  const stats = [
    { label: 'HUJAN', val: `${data.current.precipProb}%`, color: '#7DD3FC' },
    { label: 'TERASA', val: `${data.current.apparentTemp}°C`, color: '#FDE68A' },
    { label: 'ANGIN', val: `${data.current.windSpeed} km/j`, color: '#5EEAD4' },
    { label: 'LEMBAP', val: `${data.current.humidity}%`, color: '#C7D2FE' },
  ];
  const statGap = 14;
  const statW = (innerW - statGap * 3) / 4;
  stats.forEach((st, idx) => {
    const sx = innerX + idx * (statW + statGap);
    drawRoundedRect(ctx, sx, y, statW, 74, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = font(16, 700);
    ctx.fillStyle = 'rgba(148,163,184,0.88)';
    ctx.fillText(st.label, sx + 20, y + 28);

    ctx.font = font(24, 700);
    ctx.fillStyle = st.color;
    ctx.fillText(st.val, sx + 20, y + 58);
  });
  y += 102;

  // Ringkasan Pintar card with REAL highlighted key phrase!
  ctx.font = font(25, 600);
  const fullSummary = `${narrative.leadBefore}${narrative.highlight}${narrative.leadAfter}`;
  const estSummaryLines = wrapTextLines(ctx, fullSummary, innerW - 60).length;
  ctx.font = font(21, 400);
  const trendLines = wrapTextLines(ctx, narrative.trendParagraph, innerW - 60).slice(0, 4);
  const summaryBoxH = 74 + estSummaryLines * 38 + 18 + trendLines.length * 32 + 24;

  drawRoundedRect(ctx, innerX, y, innerW, summaryBoxH, 26);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
  ctx.stroke();

  let sy = y + 44;
  ctx.font = font(19, 800);
  ctx.fillStyle = '#93C5FD';
  ctx.fillText('✦ RINGKASAN CUACA', innerX + 30, sy);

  ctx.textAlign = 'right';
  ctx.font = font(18, 500);
  ctx.fillStyle = 'rgba(148,163,184,0.85)';
  ctx.fillText(narrative.windowLabel.toUpperCase(), innerX + innerW - 30, sy);
  ctx.textAlign = 'left';
  sy += 42;

  ctx.font = font(24, 600);
  sy = drawRichHighlightedText(
    ctx,
    narrative.leadBefore,
    narrative.highlight,
    narrative.leadAfter,
    innerX + 30,
    sy,
    innerW - 60,
    38
  );

  sy += 12;
  ctx.font = font(21, 400);
  ctx.fillStyle = 'rgba(203,213,225,0.86)';
  for (const line of trendLines) {
    ctx.fillText(line, innerX + 30, sy);
    sy += 32;
  }

  y += summaryBoxH + 30;

  // Reserve bottom space for Tip + Chart so ZERO overlap ever happens!
  const tipBoxH = 68;
  const tipBottomPad = 32;
  const tipY = topY + cardH - tipBottomPad - tipBoxH;

  const showChart = scope !== 'week' && data.hourly.length >= 6;
  const chartH = showChart ? (format === 'status' ? 248 : 212) : 0;
  const chartY = showChart ? tipY - 22 - chartH : tipY;
  const tableBottomLimit = (showChart ? chartY : tipY) - 22;

  // Table header
  ctx.font = font(19, 700);
  ctx.fillStyle = 'rgba(148,163,184,0.88)';
  const colJam = innerX + 16;
  const colCond = innerX + 224;
  const colTempRight = innerX + 640;
  const colProbRight = innerX + innerW - 18;

  ctx.textAlign = 'left';
  ctx.fillText(scope === 'week' ? 'HARI' : 'JAM', colJam, y);
  ctx.fillText('KONDISI CUACA', colCond, y);
  ctx.textAlign = 'right';
  ctx.fillText('SUHU', colTempRight, y);
  ctx.fillText('PELUANG HUJAN', colProbRight, y);
  ctx.textAlign = 'left';
  y += 14;

  ctx.beginPath();
  ctx.moveTo(innerX, y);
  ctx.lineTo(innerX + innerW, y);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  y += 12;

  const availableH = Math.max(180, tableBottomLimit - y);
  const sourceItems = scope === 'week' ? data.daily : rows;
  const minRowH = format === 'status' ? 68 : 56;
  const maxRowH = format === 'status' ? 84 : 68;
  const maxRowsFit = Math.max(3, Math.floor(availableH / minRowH));
  const itemsToDraw = sourceItems.slice(0, maxRowsFit);
  const rowH = Math.min(maxRowH, Math.floor(availableH / Math.max(1, itemsToDraw.length)));

  if (scope === 'week') {
    for (const d of itemsToDraw as typeof data.daily) {
      const rowTop = y;
      const pillH = rowH - 8;
      const textY = rowTop + pillH / 2 + 7;
      const isPeak = d.precipProbMax >= 70;

      if (isPeak) {
        drawRoundedRect(ctx, innerX, rowTop, innerW, pillH, 15);
        ctx.fillStyle = 'rgba(99, 102, 241, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(129, 140, 248, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(innerX + 12, rowTop + rowH - 2);
        ctx.lineTo(innerX + innerW - 12, rowTop + rowH - 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.stroke();
      }

      ctx.textAlign = 'left';
      ctx.font = font(21, 600);
      ctx.fillStyle = '#F1F5F9';
      ctx.fillText(`${d.dayName} ${d.dateShort}`, colJam, textY);

      ctx.font = font(21, 500);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(`${d.emoji}  ${d.label}`, colCond, textY);

      ctx.textAlign = 'right';
      ctx.font = font(21, 600);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(`${d.tempMin}°–${d.tempMax}°`, colTempRight, textY);

      ctx.font = font(21, 700);
      ctx.fillStyle = d.precipProbMax >= 60 ? '#7DD3FC' : 'rgba(203,213,225,0.92)';
      ctx.fillText(`${d.precipProbMax}%`, colProbRight, textY - 6);

      // Mini rain bar
      const barW = 104;
      drawRoundedRect(ctx, colProbRight - barW, textY + 3, barW, 5, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      drawRoundedRect(ctx, colProbRight - barW, textY + 3, Math.max(6, Math.round((d.precipProbMax / 100) * barW)), 5, 3);
      ctx.fillStyle = d.precipProbMax >= 70 ? '#818CF8' : '#38BDF8';
      ctx.fill();

      ctx.textAlign = 'left';
      y += rowH;
    }
  } else {
    for (const r of itemsToDraw as GroupedForecastRow[]) {
      const rowTop = y;
      const pillH = rowH - 8;
      const textY = rowTop + pillH / 2 + 7;
      const isPeak = r.maxProb >= 70 || r.severity >= 4.5;

      if (isPeak) {
        drawRoundedRect(ctx, innerX, rowTop, innerW, pillH, 15);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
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
      ctx.font = font(21, 600);
      ctx.fillStyle = isPeak ? '#FFFFFF' : '#E2E8F0';
      ctx.fillText(r.timeRange, colJam, textY);

      ctx.font = font(21, 500);
      ctx.fillStyle = isPeak ? '#FFFFFF' : '#E2E8F0';
      ctx.fillText(`${r.emoji}  ${r.condition}`, colCond, textY);

      ctx.textAlign = 'right';
      ctx.font = font(21, 600);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(r.tempText, colTempRight, textY);

      ctx.font = font(21, 700);
      ctx.fillStyle = r.maxProb >= 60 ? '#7DD3FC' : 'rgba(203,213,225,0.92)';
      ctx.fillText(r.probText, colProbRight, textY - 6);

      // Mini rain progress bar under %
      const barW = 104;
      drawRoundedRect(ctx, colProbRight - barW, textY + 3, barW, 5, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      drawRoundedRect(ctx, colProbRight - barW, textY + 3, Math.max(6, Math.round((r.maxProb / 100) * barW)), 5, 3);
      ctx.fillStyle = r.maxProb >= 70 ? '#818CF8' : '#38BDF8';
      ctx.fill();

      ctx.textAlign = 'left';
      y += rowH;
    }
  }

  // Smooth Temperature & Rain Chart (exact parity with web ForecastChart.tsx!)
  if (showChart) {
    const chartSlice = scope === 'tomorrow'
      ? data.hourly.slice(10, 19)
      : data.hourly.slice(0, 9);
    drawForecastTrendChartOnCanvas(ctx, chartSlice, innerX, chartY, innerW, chartH, data.tzLabel, font);
  }

  // Tip badge anchored cleanly below chart/table
  drawRoundedRect(ctx, innerX, tipY, innerW, tipBoxH, 20);
  ctx.fillStyle = 'rgba(255,255,255,0.065)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const cleanTip = `💡 ${narrative.tip.replace(/^Tips:\s*/i, '')}`;
  ctx.font = font(19, 500);
  ctx.fillStyle = 'rgba(226,232,240,0.92)';
  const tipLines = wrapTextLines(ctx, cleanTip, innerW - 48).slice(0, 2);
  if (tipLines.length === 1) {
    ctx.fillText(tipLines[0], innerX + 24, tipY + 41);
  } else {
    ctx.fillText(tipLines[0], innerX + 24, tipY + 29);
    ctx.fillText(tipLines[1], innerX + 24, tipY + 53);
  }

  // Footer watermark outside card
  const footY = topY + cardH + 46;
  ctx.textAlign = 'center';
  ctx.font = font(22, 600);
  ctx.fillStyle = 'rgba(148,163,184,0.84)';
  ctx.fillText('zanfor.zandev.id  •  crafted by zandev.id', width / 2, footY);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gagal bikin kartu gambar.'));
    }, 'image/png');
  });
}
