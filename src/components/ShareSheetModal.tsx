import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import {
  ForecastNarrative,
  ForecastScope,
  GroupedForecastRow,
  WeatherData,
} from '../types/weather';
import {
  buildShareUrl,
  buildWhatsAppSendUrl,
  CardFormat,
  formatWhatsAppText,
  generateForecastCardBlob,
} from '../lib/waFormatter';

interface ShareSheetModalProps {
  open: boolean;
  data: WeatherData;
  narrative: ForecastNarrative;
  rows: GroupedForecastRow[];
  scope: ForecastScope;
  onClose: () => void;
}

export const ShareSheetModal: React.FC<ShareSheetModalProps> = ({
  open,
  data,
  narrative,
  rows,
  scope,
  onClose,
}) => {
  const [tab, setTab] = useState<'card' | 'text'>('card');
  const [format, setFormat] = useState<CardFormat>('post');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);

  const waText = formatWhatsAppText(data, narrative, rows, scope, false);
  const waTextSafe = formatWhatsAppText(data, narrative, rows, scope, true);
  const shareUrl = buildShareUrl(data, scope);

  useEffect(() => {
    if (!open || tab !== 'card') return;
    let cancelled = false;
    let localUrl: string | null = null;

    setGenerating(true);
    generateForecastCardBlob(data, narrative, rows, scope, format)
      .then((b) => {
        if (cancelled) return;
        setBlob(b);
        localUrl = URL.createObjectURL(b);
        setPreviewUrl(localUrl);
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [open, tab, format, data, narrative, rows, scope]);

  if (!open) return null;

  const fileName = `zanforecast-${data.location.cityShort.toLowerCase().replace(/\s+/g, '-')}-${format}.png`;

  const handleDownload = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = fileName;
    a.click();
  };

  const handleNativeShareImage = async () => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Cuaca ${data.location.name}`,
          text: `${data.location.name}: ${narrative.highlight}. Cek live: ${shareUrl}`,
        });
        return;
      } catch {
        // user cancelled or not supported
      }
    }
    handleDownload();
  };

  const handleCopyText = async () => {
    await navigator.clipboard.writeText(waText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyImage = async () => {
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImg(true);
      setTimeout(() => setCopiedImg(false), 2400);
    } catch {
      handleDownload();
    }
  };

  const handleOpenWhatsApp = () => {
    window.open(buildWhatsAppSendUrl(waTextSafe), '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md animate-fade-up"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Bagikan ke WhatsApp</h2>
            <p className="text-xs text-slate-400">Kirim kartu estetik atau teks ringkas siap forward</p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 transition active:scale-95 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Segmented Control */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/6 border border-white/10 mb-4">
          <button
            onClick={() => setTab('card')}
            className={`flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
              tab === 'card'
                ? 'bg-white/16 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ImageIcon size={14} /> Kartu Gambar
          </button>
          <button
            onClick={() => setTab('text')}
            className={`flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
              tab === 'text'
                ? 'bg-white/16 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageCircle size={14} /> Teks WA
          </button>
        </div>

        <div className="overflow-y-auto flex-1 pr-1">
          {tab === 'card' ? (
            <div className="space-y-4">
              {/* Format toggle */}
              <div className="flex items-center justify-center gap-2">
                <button
                  onClick={() => setFormat('post')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                    format === 'post'
                      ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  4:5 Chat / Grup
                </button>
                <button
                  onClick={() => setFormat('status')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                    format === 'status'
                      ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  9:16 WA Status
                </button>
              </div>

              {/* Card preview */}
              <div className="relative rounded-2xl overflow-hidden bg-slate-950/60 border border-white/10 flex items-center justify-center min-h-[260px]">
                {generating ? (
                  <div className="flex flex-col items-center gap-2 text-slate-400 text-xs py-16">
                    <Loader2 size={24} className="animate-spin text-sky-400" />
                    <span>Merender kartu glassmorphism...</span>
                  </div>
                ) : previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Preview kartu cuaca"
                    className={`w-auto object-contain rounded-xl ${
                      format === 'status' ? 'max-h-[340px]' : 'max-h-[320px]'
                    }`}
                  />
                ) : null}
              </div>

              {/* Action buttons */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={handleCopyImage}
                  disabled={!blob || generating}
                  className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-bold transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                  title="Copy gambar lalu paste (Ctrl+V) di WhatsApp"
                >
                  {copiedImg ? <Check size={15} /> : <Copy size={15} />}
                  {copiedImg ? 'Copied!' : 'Copy Gambar'}
                </button>
                <button
                  onClick={handleNativeShareImage}
                  disabled={!blob || generating}
                  className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-2xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-100 text-xs sm:text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                  <Share2 size={15} /> Share
                </button>
                <button
                  onClick={handleDownload}
                  disabled={!previewUrl || generating}
                  className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-2xl bg-white/12 hover:bg-white/18 border border-white/15 text-white text-xs sm:text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                  <Download size={15} /> PNG
                </button>
              </div>
              <p className="text-[11px] text-center text-slate-400">
                Tip Desktop: klik <strong className="text-emerald-300">Copy Gambar</strong> lalu langsung <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-slate-200 font-mono-num">Ctrl+V</kbd> di chat WhatsApp!
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-100 bg-slate-950/55 border border-white/10 rounded-2xl p-4 max-h-[300px] overflow-y-auto">
                {waText}
              </pre>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleOpenWhatsApp}
                  className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold transition active:scale-[0.98] cursor-pointer"
                >
                  <MessageCircle size={16} /> Kirim ke WA
                </button>
                <button
                  onClick={handleCopyText}
                  className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-white/12 hover:bg-white/18 border border-white/15 text-white text-sm font-semibold transition active:scale-[0.98] cursor-pointer"
                >
                  {copiedText ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
                  {copiedText ? 'Tersalin!' : 'Salin Teks'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Shareable link bar */}
        <div className="mt-4 pt-3.5 border-t border-white/10 flex items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 truncate">
            <Link2 size={14} className="text-sky-400 shrink-0" />
            <span className="truncate font-mono-num">{shareUrl}</span>
          </div>
          <button
            onClick={handleCopyLink}
            className="shrink-0 px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-xs font-semibold transition active:scale-95 cursor-pointer"
          >
            {copiedLink ? 'Copied!' : 'Salin Link'}
          </button>
        </div>
      </div>
    </div>
  );
};
