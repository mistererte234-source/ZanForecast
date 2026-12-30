import React, { useMemo } from 'react';
import { HourlyForecastItem } from '../types/weather';

interface ForecastChartProps {
  hours: HourlyForecastItem[];
  tzLabel: string;
}

export const ForecastChart: React.FC<ForecastChartProps> = ({ hours, tzLabel }) => {
  const { tempPath, areaPath, rainBars, points, minTemp, maxTemp } = useMemo(() => {
    const w = 640;
    const h = 132;
    const padX = 28;
    const padTop = 26;
    const padBottom = 30;
    const chartW = w - padX * 2;
    const chartH = h - padTop - padBottom;

    const temps = hours.map((x) => x.temp);
    const minT = Math.min(...temps) - 1;
    const maxT = Math.max(...temps) + 1;
    const range = Math.max(2, maxT - minT);

    const pts = hours.map((item, i) => {
      const x = padX + (hours.length === 1 ? chartW / 2 : (i / (hours.length - 1)) * chartW);
      const y = padTop + chartH - ((item.temp - minT) / range) * chartH;
      return { x, y, item };
    });

    // Smooth quadratic Bezier path
    let d = '';
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) {
        d += `M ${pts[i].x} ${pts[i].y}`;
      } else {
        const prev = pts[i - 1];
        const midX = (prev.x + pts[i].x) / 2;
        d += ` C ${midX} ${prev.y}, ${midX} ${pts[i].y}, ${pts[i].x} ${pts[i].y}`;
      }
    }

    const baseLine = padTop + chartH;
    const aPath =
      pts.length > 0
        ? `${d} L ${pts[pts.length - 1].x} ${baseLine} L ${pts[0].x} ${baseLine} Z`
        : '';

    const bars = pts.map((p) => {
      const barH = Math.max(2, (p.item.precipProb / 100) * (chartH * 0.72));
      return {
        x: p.x - 10,
        y: baseLine - barH,
        h: barH,
        prob: p.item.precipProb,
      };
    });

    return {
      tempPath: d,
      areaPath: aPath,
      rainBars: bars,
      points: pts,
      minTemp: Math.min(...temps),
      maxTemp: Math.max(...temps),
    };
  }, [hours]);

  if (hours.length < 2) return null;

  return (
    <div className="w-full overflow-x-auto no-scrollbar">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2 px-1">
        <span className="font-medium">Grafik Suhu & Peluang Hujan ({tzLabel})</span>
        <span className="font-mono-num">
          {minTemp}° – {maxTemp}°C
        </span>
      </div>
      <svg viewBox="0 0 640 132" className="w-full min-w-[440px] h-auto select-none">
        <defs>
          <linearGradient id="tempFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(125,211,252,0.28)" />
            <stop offset="100%" stopColor="rgba(125,211,252,0)" />
          </linearGradient>
          <linearGradient id="tempStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>

        {/* Rain probability subtle bars */}
        {rainBars.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={20}
            height={b.h}
            rx={6}
            fill={b.prob >= 60 ? 'rgba(56,189,248,0.26)' : 'rgba(56,189,248,0.12)'}
          />
        ))}

        {/* Temperature curve */}
        <path d={areaPath} fill="url(#tempFill)" />
        <path
          d={tempPath}
          fill="none"
          stroke="url(#tempStroke)"
          strokeWidth={2.5}
          strokeLinecap="round"
        />

        {/* Points + labels */}
        {points.map((p, i) => (
          <g key={p.item.timeISO}>
            <circle
              cx={p.x}
              cy={p.y}
              r={p.item.precipProb >= 70 ? 4.5 : 3}
              fill={p.item.precipProb >= 70 ? '#FACC15' : '#E0F2FE'}
              stroke="#0F172A"
              strokeWidth={1.5}
            />
            <text
              x={p.x}
              y={p.y - 10}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="#F8FAFC"
              className="font-mono-num"
            >
              {p.item.temp}°
            </text>
            <text
              x={p.x}
              y={122}
              textAnchor="middle"
              fontSize="10.5"
              fill="rgba(148,163,184,0.88)"
              className="font-mono-num"
            >
              {p.item.hourLabel}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};
