import React from 'react';
import { Bike, Car, Flame, MessageCircle, Sparkles, Utensils } from 'lucide-react';
import { WeatherData } from '../types/weather';
import { AirQualityData } from '../lib/airQualityApi';
import { buildOjolRadar, formatOjolWhatsAppText } from '../lib/ojolRadar';
import { buildWhatsAppSendUrl } from '../lib/waFormatter';

interface OjolRadarViewProps {
  data: WeatherData;
  aqi: AirQualityData | null;
}

const ServiceGauge: React.FC<{
  label: string;
  score: number;
  icon: React.ReactNode;
  accent: string;
}> = ({ label, score, icon, accent }) => (
  <div className="glass-subtle rounded-2xl p-3.5 space-y-2">
    <div className="flex items-center justify-between">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
        {icon} {label}
      </span>
      <span className="font-mono-num text-sm font-extrabold text-white">{score}</span>
    </div>
    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-500 ${accent}`}
        style={{ width: `${score}%` }}
      />
    </div>
  </div>
);

export const OjolRadarView: React.FC<OjolRadarViewProps> = ({ data, aqi }) => {
  const radar = buildOjolRadar(data, aqi);

  const handleShareWA = () => {
    window.open(buildWhatsAppSendUrl(formatOjolWhatsAppText(data, radar)), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* Hero Gacor Score */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
              <Flame size={14} /> Radar Gacor Ojol • {data.location.cityShort}
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-5xl font-extrabold font-mono-num text-white">{radar.overallScore}</span>
              <span className="text-sm text-slate-400 font-semibold">/100</span>
            </div>
            <div className={`text-sm font-bold mt-1 ${radar.statusColor}`}>
              Status: {radar.status} • Fokus {radar.bestService}
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-2xl bg-white/6 border border-white/12 text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Puncak Ramai</div>
            <div className="font-mono-num text-base font-extrabold text-sky-300">
              {radar.peakSlot.hourLabel} {data.tzLabel}
            </div>
            <div className="text-[11px] text-slate-300">Skor {radar.peakSlot.overall}</div>
          </div>
        </div>

        {/* 3 Service Gauges */}
        <div className="grid grid-cols-3 gap-2.5">
          <ServiceGauge
            label="Car"
            score={radar.carScore}
            icon={<Car size={14} className="text-sky-300" />}
            accent="bg-gradient-to-r from-sky-400 to-indigo-400"
          />
          <ServiceGauge
            label="Food"
            score={radar.foodScore}
            icon={<Utensils size={14} className="text-amber-300" />}
            accent="bg-gradient-to-r from-amber-400 to-orange-400"
          />
          <ServiceGauge
            label="Ride"
            score={radar.rideScore}
            icon={<Bike size={14} className="text-emerald-300" />}
            accent="bg-gradient-to-r from-emerald-400 to-teal-400"
          />
        </div>

        {/* Summary & signals */}
        <div className="glass-subtle rounded-2xl p-4 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-200">
            <Sparkles size={14} className="text-sky-400" /> Sinyal Lapangan
          </div>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{radar.headline}</p>
          <ul className="space-y-1 pt-1">
            {radar.signals.map((s, i) => (
              <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
                <span className="text-sky-400 mt-0.5">•</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>

        <button
          onClick={handleShareWA}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold transition active:scale-[0.98] cursor-pointer"
        >
          <MessageCircle size={16} /> Share Radar Gacor ke Grup WA
        </button>
      </section>

      {/* Hourly Timeline */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-3 bg-white/3 border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400 flex justify-between">
          <span>Jam</span>
          <span>Prediksi Order & Cuaca</span>
        </div>
        <div className="divide-y divide-white/8">
          {radar.timeline.map((slot) => (
            <div
              key={slot.hourLabel}
              className={`flex items-center justify-between px-5 py-3 text-sm ${
                slot.tag === 'Gacor' ? 'bg-emerald-500/10' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono-num font-bold text-white w-12">{slot.hourLabel}</span>
                <div>
                  <div className="text-xs text-slate-200">{slot.condition}</div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {slot.temp}°C • Hujan {slot.precipProb}%
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                    slot.tag === 'Gacor'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : slot.tag === 'Ramai'
                      ? 'bg-sky-500/20 text-sky-300'
                      : slot.tag === 'Normal'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {slot.tag}
                </span>
                <span className="font-mono-num font-bold text-white w-7 text-right">{slot.overall}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <p className="text-center text-[11px] text-slate-400 px-4">
        Skor Gacor dihitung dari pola jam sibuk Indonesia + cuaca real-time + kualitas udara (estimasi komunitas, bukan data resmi aplikator).
      </p>
    </div>
  );
};
