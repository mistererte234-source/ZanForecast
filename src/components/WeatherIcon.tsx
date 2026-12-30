import React from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  Moon,
  Sun,
} from 'lucide-react';
import { WeatherIconKey } from '../types/weather';

interface WeatherIconProps {
  iconKey: WeatherIconKey;
  size?: number;
  className?: string;
}

export const WeatherIcon: React.FC<WeatherIconProps> = ({ iconKey, size = 20, className = '' }) => {
  const base = `shrink-0 ${className}`;

  switch (iconKey) {
    case 'sun':
      return <Sun size={size} className={`${base} text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.45)]`} />;
    case 'moon':
      return <Moon size={size} className={`${base} text-indigo-200 drop-shadow-[0_0_8px_rgba(199,210,254,0.35)]`} />;
    case 'partly-day':
      return <CloudSun size={size} className={`${base} text-amber-200`} />;
    case 'partly-night':
      return <CloudMoon size={size} className={`${base} text-slate-200`} />;
    case 'cloud':
      return <Cloud size={size} className={`${base} text-slate-300`} />;
    case 'fog':
      return <CloudFog size={size} className={`${base} text-slate-400`} />;
    case 'drizzle':
      return <CloudDrizzle size={size} className={`${base} text-sky-300`} />;
    case 'rain-light':
      return <CloudRain size={size} className={`${base} text-sky-300`} />;
    case 'rain-mod':
      return <CloudRain size={size} className={`${base} text-sky-400 drop-shadow-[0_0_8px_rgba(56,189,248,0.35)]`} />;
    case 'rain-heavy':
      return <CloudRain size={size} className={`${base} text-blue-400 drop-shadow-[0_0_10px_rgba(96,165,250,0.45)]`} />;
    case 'thunder-scattered':
      return <CloudLightning size={size} className={`${base} text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.4)]`} />;
    case 'thunder-heavy':
      return <CloudLightning size={size} className={`${base} text-yellow-300 drop-shadow-[0_0_12px_rgba(250,204,21,0.55)]`} />;
    default:
      return <Cloud size={size} className={`${base} text-slate-300`} />;
  }
};
