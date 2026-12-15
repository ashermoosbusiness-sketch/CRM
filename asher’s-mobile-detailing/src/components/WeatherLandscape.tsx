import React, { useEffect, useMemo, useState } from 'react';
import type { DailyWeatherPoint, HourlyWeatherPoint } from '../types/domain';
import { getSAHourMinute } from '../utils/format';
import { describeWeatherCode, getMoonPhaseForDate } from '../utils/weather';

interface WeatherLandscapeProps {
  estateName: string;
  current: HourlyWeatherPoint | null;
  prevHour: HourlyWeatherPoint | null;
  todayDaily: DailyWeatherPoint | null;
  fetchedAt: string | null;
  isStale?: boolean;
  jobInProgress: boolean;
  previewNight?: boolean;
}

function parseMinutesOfDay(isoLocal?: string, fallbackMins = 360): number {
  if (!isoLocal || !isoLocal.includes('T')) return fallbackMins;
  const [, timePart] = isoLocal.split('T');
  const [h, m] = timePart.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export const WeatherLandscape: React.FC<WeatherLandscapeProps> = ({
  estateName,
  current,
  prevHour,
  todayDaily,
  fetchedAt,
  isStale,
  jobInProgress,
  previewNight = false,
}) => {
  const [tabHidden, setTabHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false,
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const { hour, minute } = getSAHourMinute();
  const nowMinutes = previewNight ? 22 * 60 : hour * 60 + minute;
  const sunriseMins = parseMinutesOfDay(todayDaily?.sunrise, 5 * 60 + 20);
  const sunsetMins = parseMinutesOfDay(todayDaily?.sunset, 18 * 60 + 55);

  const weatherKind = current ? describeWeatherCode(current.weather_code).kind : 'clear';
  const weatherLabel = current ? describeWeatherCode(current.weather_code).label : 'Clear';
  const cloudCover = current?.cloud_cover ?? 15;
  const windSpeed = current?.wind_speed ?? 8;
  const feelsLike = current?.apparent_temperature ?? 24;
  const isRainNow = weatherKind === 'rain' || weatherKind === 'drizzle' || weatherKind === 'thunderstorm';
  const rainedLastHour = Boolean(
    prevHour &&
      (prevHour.precipitation > 0.1 ||
        ['rain', 'drizzle', 'thunderstorm'].includes(describeWeatherCode(prevHour.weather_code).kind)),
  );
  const isDampGround = isRainNow || rainedLastHour;
  const isOvercast = weatherKind === 'overcast' || cloudCover >= 80;
  const isFog = weatherKind === 'fog';
  const isStorm = weatherKind === 'thunderstorm';

  const isDaytime = !previewNight && nowMinutes >= sunriseMins && nowMinutes <= sunsetMins;
  const showRainbow = !isRainNow && rainedLastHour && isDaytime && cloudCover < 70;

  // Determine sky phase & palette smoothly from sunrise/sunset
  const skyTheme = useMemo(() => {
    const isDawn = nowMinutes >= sunriseMins - 45 && nowMinutes <= sunriseMins + 45;
    const isGolden = nowMinutes >= sunsetMins - 60 && nowMinutes < sunsetMins;
    const isDusk = nowMinutes >= sunsetMins && nowMinutes <= sunsetMins + 45;

    if (!isDaytime && !isDawn && !isDusk) {
      return {
        top: '#0D1B3E',
        bottom: '#1B2E59',
        hillsFar: '#162547',
        hillsNear: '#101C36',
        ground: '#182438',
        road: '#232F45',
        roof: '#2E3B56',
        tree: '#163042',
        darkText: false,
        starOpacity: 0.85,
      };
    }

    if (isStorm) {
      return {
        top: '#475569',
        bottom: '#64748B',
        hillsFar: '#4E5D6C',
        hillsNear: '#3D4B59',
        ground: '#47545E',
        road: '#3A434D',
        roof: '#52606D',
        tree: '#344945',
        darkText: false,
        starOpacity: 0,
      };
    }

    if (isOvercast || isRainNow) {
      return {
        top: '#8EA3B5',
        bottom: '#B8C7D4',
        hillsFar: '#869BA8',
        hillsNear: '#6F8694',
        ground: '#7C8F82',
        road: '#67737E',
        roof: '#7B8794',
        tree: '#547362',
        darkText: true,
        starOpacity: 0,
      };
    }

    if (isDawn) {
      return {
        top: '#A6D3F5',
        bottom: '#FFD6BA',
        hillsFar: '#99AFC7',
        hillsNear: '#7D96A8',
        ground: '#9EB393',
        road: '#7D848F',
        roof: '#C98A76',
        tree: '#5D8768',
        darkText: true,
        starOpacity: 0.15,
      };
    }

    if (isGolden) {
      return {
        top: '#7EB3E6',
        bottom: feelsLike >= 36 ? '#F29A52' : '#F7C286',
        hillsFar: '#8A9BB0',
        hillsNear: '#6E8291',
        ground: '#9BA87C',
        road: '#787D85',
        roof: '#BD7E68',
        tree: '#597D5E',
        darkText: true,
        starOpacity: 0,
      };
    }

    if (isDusk) {
      return {
        top: '#6B6AA8',
        bottom: '#D98CB3',
        hillsFar: '#5D5D8A',
        hillsNear: '#464970',
        ground: '#555E6B',
        road: '#4A505C',
        roof: '#7A687A',
        tree: '#3E555A',
        darkText: false,
        starOpacity: 0.45,
      };
    }

    // Clear / partly cloudy day
    return {
      top: feelsLike >= 33 ? '#6BAFE8' : '#72B7F2',
      bottom: feelsLike >= 36 ? '#F5B57D' : feelsLike >= 33 ? '#E6D6B8' : '#C8E6FD',
      hillsFar: '#8DB3D1',
      hillsNear: '#709B9C',
      ground: '#9FC28E',
      road: '#7D8791',
      roof: '#C47E6B',
      tree: '#528A5B',
      darkText: true,
      starOpacity: 0,
    };
  }, [feelsLike, isDaytime, isOvercast, isRainNow, isStorm, nowMinutes, sunriseMins, sunsetMins]);

  // Sun position along arc between sunrise and sunset
  const sunProgress = useMemo(() => {
    if (!isDaytime) return 0.5;
    const span = Math.max(60, sunsetMins - sunriseMins);
    return Math.min(1, Math.max(0, (nowMinutes - sunriseMins) / span));
  }, [isDaytime, nowMinutes, sunriseMins, sunsetMins]);

  const sunX = 48 + sunProgress * 304; // within 400 viewBox
  const sunY = 112 - Math.sin(sunProgress * Math.PI) * 76;

  // Moon phase & position at night
  const moonInfo = useMemo(() => getMoonPhaseForDate(new Date()), []);
  const moonX = 285;
  const moonY = 48;

  // Wind sway amplitude (1.5 deg calm -> 7 deg windy)
  const swayDeg = `${Math.min(7, Math.max(1.2, windSpeed * 0.22)).toFixed(1)}deg`;
  const swayDuration = `${Math.max(1.8, 5 - windSpeed * 0.08).toFixed(1)}s`;

  const cloudCount = Math.min(5, Math.max(1, Math.round((cloudCover / 100) * 5)));
  const rainDropsCount = weatherKind === 'drizzle' ? 14 : weatherKind === 'rain' || isStorm ? 28 : 0;

  const updatedLabel = useMemo(() => {
    if (isStale) return 'Out of date';
    if (!fetchedAt) return 'Updating…';
    const d = new Date(fetchedAt);
    const hhmm = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Johannesburg',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
    return `Updated ${hhmm}`;
  }, [fetchedAt, isStale]);

  const textColor = skyTheme.darkText ? 'text-[#1D1D1F]' : 'text-white';
  const subTextColor = skyTheme.darkText ? 'text-[#1D1D1F]/75' : 'text-white/80';

  return (
    <div
      className={`relative w-full h-[220px] overflow-hidden rounded-b-[28px] select-none ${
        tabHidden ? 'scene-paused' : ''
      }`}
      style={{
        background: `linear-gradient(180deg, ${skyTheme.top} 0%, ${skyTheme.bottom} 100%)`,
        transition: 'background 600ms ease',
      }}
    >
      <svg
        viewBox="0 0 400 220"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFE58F" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#FFE58F" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Stars (fade in at dusk/night) */}
        {skyTheme.starOpacity > 0 && (
          <g opacity={skyTheme.starOpacity}>
            {[
              [42, 28, 1.3],
              [96, 44, 1.0],
              [148, 22, 1.4],
              [210, 38, 1.1],
              [245, 24, 1.2],
              [336, 30, 1.5],
              [368, 52, 1.1],
              [174, 58, 0.9],
            ].map(([cx, cy, r], i) => (
              <circle key={i} cx={cx} cy={cy} r={r} fill="#FFFFFF" />
            ))}
          </g>
        )}

        {/* Sun (arc between sunrise and sunset) */}
        {isDaytime && !isOvercast && !isStorm && (
          <g transform={`translate(${sunX}, ${sunY})`}>
            <circle r="34" fill="url(#sunGlow)" />
            <g
              className="weather-anim"
              style={{ animation: 'sunRotate 60s linear infinite', transformOrigin: '0px 0px' }}
            >
              {Array.from({ length: 8 }).map((_, i) => (
                <line
                  key={i}
                  x1="0"
                  y1="-17"
                  x2="0"
                  y2="-23"
                  stroke="#FFD452"
                  strokeWidth="2"
                  strokeLinecap="round"
                  transform={`rotate(${i * 45})`}
                />
              ))}
            </g>
            <circle r="13" fill="#FFD95E" />
          </g>
        )}

        {/* Moon (accurate phase at night) */}
        {!isDaytime && (
          <g transform={`translate(${moonX}, ${moonY})`}>
            <circle r="14" fill="#F5F5DC" opacity={0.92} />
            {/* Phase shadow overlay */}
            {moonInfo.illumination < 0.95 && (
              <circle
                cx={moonInfo.phase < 0.5 ? -6 : 6}
                cy="0"
                r="13"
                fill={skyTheme.top}
                opacity={1 - moonInfo.illumination * 0.75}
              />
            )}
          </g>
        )}

        {/* Faint Rainbow only if rained last hour and sun is out */}
        {showRainbow && (
          <g opacity="0.28">
            <path
              d="M 180 165 A 115 115 0 0 1 390 165"
              fill="none"
              stroke="#FF3B30"
              strokeWidth="3"
            />
            <path
              d="M 183 165 A 112 112 0 0 1 387 165"
              fill="none"
              stroke="#FFCC00"
              strokeWidth="3"
            />
            <path
              d="M 186 165 A 109 109 0 0 1 384 165"
              fill="none"
              stroke="#34C759"
              strokeWidth="3"
            />
            <path
              d="M 189 165 A 106 106 0 0 1 381 165"
              fill="none"
              stroke="#007AFF"
              strokeWidth="3"
            />
          </g>
        )}

        {/* Drifting Clouds (2-3 layers, 60-90s across) */}
        <g opacity={isOvercast || isRainNow ? 0.88 : 0.78}>
          {Array.from({ length: cloudCount }).map((_, idx) => {
            const y = 26 + (idx % 3) * 22;
            const scale = isOvercast ? 1.25 : 0.85 + (idx % 2) * 0.2;
            const duration = 62 + idx * 11;
            const delay = -(idx * 17);
            const cloudFill = isStorm ? '#364152' : isOvercast ? '#D4DDE6' : '#FFFFFF';
            return (
              <g
                key={idx}
                className="weather-anim"
                style={{
                  animation: `cloudDriftSlow ${duration}s linear ${delay}s infinite`,
                }}
              >
                <g transform={`translate(0, ${y}) scale(${scale})`}>
                  <rect x="0" y="10" width="66" height="16" rx="8" fill={cloudFill} />
                  <circle cx="18" cy="12" r="11" fill={cloudFill} />
                  <circle cx="36" cy="8" r="14" fill={cloudFill} />
                  <circle cx="52" cy="13" r="9" fill={cloudFill} />
                </g>
              </g>
            );
          })}
        </g>

        {/* Far Hills */}
        <path
          d="M0 158 Q85 126 175 148 T340 138 T400 150 L400 220 L0 220 Z"
          fill={skyTheme.hillsFar}
        />

        {/* Near Hills */}
        <path
          d="M0 172 Q110 144 220 166 T400 156 L400 220 L0 220 Z"
          fill={skyTheme.hillsNear}
        />

        {/* Ground */}
        <rect x="0" y="176" width="400" height="44" fill={skyTheme.ground} />

        {/* Damp Ground sheen during/after rain */}
        {isDampGround && (
          <rect x="0" y="176" width="400" height="44" fill="#1D2B3A" opacity="0.18" />
        )}

        {/* Tiny Estate Rooftops */}
        <g>
          {/* Left house */}
          <rect x="34" y="160" width="32" height="16" fill="#F2F2F7" opacity="0.92" />
          <polygon points="30,160 50,149 70,160" fill={skyTheme.roof} />
          {/* Right house */}
          <rect x="318" y="158" width="38" height="18" fill="#F2F2F7" opacity="0.92" />
          <polygon points="314,158 337,146 360,158" fill={skyTheme.roof} />
          {/* Distant middle rooftop */}
          <rect x="132" y="164" width="24" height="12" fill="#E5E5EA" opacity="0.88" />
          <polygon points="129,164 144,156 159,164" fill={skyTheme.roof} />
        </g>

        {/* Swaying Estate Trees */}
        {[
          { x: 82, y: 176, h: 24 },
          { x: 114, y: 176, h: 19 },
          { x: 298, y: 176, h: 25 },
          { x: 372, y: 176, h: 21 },
        ].map((tree, idx) => (
          <g
            key={idx}
            className="weather-anim"
            style={
              {
                '--sway-deg': swayDeg,
                transformOrigin: `${tree.x}px ${tree.y}px`,
                animation: `treeSway ${swayDuration} ease-in-out ${idx * 0.4}s infinite`,
              } as React.CSSProperties
            }
          >
            <rect x={tree.x - 1.5} y={tree.y - 8} width="3" height="8" fill="#6E5A4F" />
            <circle cx={tree.x} cy={tree.y - tree.h * 0.55} r={tree.h * 0.38} fill={skyTheme.tree} />
          </g>
        ))}

        {/* Driveway */}
        <path d="M150 176 L288 176 L310 220 L132 220 Z" fill={skyTheme.road} />
        {isDampGround && (
          <path d="M150 176 L288 176 L310 220 L132 220 Z" fill="#1E293B" opacity="0.22" />
        )}

        {/* Small Hatchback on Driveway */}
        <g transform="translate(174, 174)">
          <rect x="0" y="9" width="42" height="12" rx="4" fill="#FFFFFF" />
          <path d="M7 9 L13 2 H29 L36 9 Z" fill="#D1D5DB" />
          <circle cx="10" cy="21" r="4" fill="#1D1D1F" />
          <circle cx="32" cy="21" r="4" fill="#1D1D1F" />
        </g>

        {/* Bakkie on Driveway */}
        <g transform="translate(232, 171)">
          <rect x="0" y="10" width="48" height="14" rx="3" fill="#007AFF" />
          <path d="M18 10 L22 2 H38 L42 10 Z" fill="#93C5FD" />
          <circle cx="11" cy="24" r="4.5" fill="#1D1D1F" />
          <circle cx="38" cy="24" r="4.5" fill="#1D1D1F" />
        </g>

        {/* Job in progress: tiny bucket and rising bubbles beside the small car */}
        {jobInProgress && (
          <g transform="translate(154, 185)">
            <path d="M1 3 H11 L9.5 13 H2.5 Z" fill="#30B0C7" />
            <rect x="0" y="2" width="12" height="2" rx="1" fill="#FFFFFF" />
            <circle
              cx="4"
              cy="0"
              r="2"
              fill="#FFFFFF"
              opacity="0.85"
              className="weather-anim"
              style={{ animation: 'bubbleFloat 2.4s ease-out infinite' }}
            />
            <circle
              cx="8"
              cy="-2"
              r="1.5"
              fill="#FFFFFF"
              opacity="0.75"
              className="weather-anim"
              style={{ animation: 'bubbleFloat 2.8s ease-out 0.9s infinite' }}
            />
          </g>
        )}

        {/* Heat Shimmer (>= 33°C) */}
        {feelsLike >= 33 && isDaytime && (
          <g
            className="weather-anim"
            style={{ animation: 'heatShimmer 2.8s ease-in-out infinite' }}
          >
            <path
              d="M 20 174 Q 90 170 160 174 T 300 174 T 390 174"
              fill="none"
              stroke="#FFE0B2"
              strokeWidth="2"
              opacity="0.45"
            />
          </g>
        )}

        {/* Dust Drifts on Windy Days */}
        {windSpeed >= 22 && !isRainNow && (
          <g>
            {[178, 192, 204].map((y, idx) => (
              <rect
                key={idx}
                x="110"
                y={y}
                width="18"
                height="2"
                rx="1"
                fill="#E5D5BE"
                className="weather-anim"
                style={{
                  animation: `dustDrift ${2.4 + idx * 0.5}s linear ${idx * 0.7}s infinite`,
                }}
              />
            ))}
          </g>
        )}

        {/* Fog mist bands */}
        {isFog && (
          <g opacity="0.6">
            <rect
              x="-20"
              y="128"
              width="440"
              height="18"
              rx="9"
              fill="#E5E7EB"
              className="weather-anim"
              style={{ animation: 'mistDrift 14s ease-in-out infinite' }}
            />
            <rect
              x="-20"
              y="154"
              width="440"
              height="20"
              rx="10"
              fill="#F3F4F6"
              className="weather-anim"
              style={{ animation: 'mistDrift 18s ease-in-out 2s infinite' }}
            />
          </g>
        )}

        {/* Rain Drops & Puddle Ripples */}
        {rainDropsCount > 0 && (
          <g>
            {Array.from({ length: rainDropsCount }).map((_, i) => {
              const x = ((i * 37) % 390) + 5;
              const y = ((i * 29) % 80) + 20;
              const dur = weatherKind === 'drizzle' ? 1.4 : 0.85;
              const delay = (i % 7) * 0.14;
              return (
                <line
                  key={i}
                  x1={x}
                  y1={y}
                  x2={x - 3}
                  y2={y + 10}
                  stroke="#E0F2FE"
                  strokeWidth={weatherKind === 'drizzle' ? '1' : '1.4'}
                  strokeLinecap="round"
                  className="weather-anim"
                  style={{ animation: `rainFall ${dur}s linear ${delay}s infinite` }}
                />
              );
            })}
            {[166, 224, 270].map((rx, idx) => (
              <ellipse
                key={idx}
                cx={rx}
                cy={205 - idx * 4}
                rx="7"
                ry="2.2"
                fill="none"
                stroke="#BAE6FD"
                strokeWidth="1"
                className="weather-anim"
                style={{
                  transformOrigin: `${rx}px ${205 - idx * 4}px`,
                  animation: `puddleRipple 1.6s ease-out ${idx * 0.5}s infinite`,
                }}
              />
            ))}
          </g>
        )}

        {/* Rare Soft Thunderstorm Flash */}
        {isStorm && (
          <rect
            x="0"
            y="0"
            width="400"
            height="220"
            fill="#FFFFFF"
            className="weather-anim"
            style={{ animation: 'stormFlash 11s ease-in-out infinite' }}
          />
        )}
      </svg>

      {/* Fog contrast veil */}
      {isFog && <div className="absolute inset-0 bg-white/25 pointer-events-none" />}

      {/* Overlaid Live Weather Readout */}
      <div className="relative z-10 h-full px-5 pt-4 pt-safe pb-4 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className={`text-[44px] leading-[48px] font-light tabular-nums tracking-[-0.02em] ${textColor}`}>
              {current ? `${current.temperature}°` : '—'}
            </div>
            <div className={`text-[15px] leading-[20px] font-medium mt-0.5 ${textColor}`}>
              {estateName}
            </div>
            <div className={`text-[12px] leading-[16px] ${subTextColor}`}>{updatedLabel}</div>
          </div>

          <div className="text-right pt-1">
            <div className={`text-[16px] leading-[21px] font-medium ${textColor}`}>
              {weatherLabel}
            </div>
            <div className={`text-[13px] leading-[18px] tabular-nums mt-0.5 ${subTextColor}`}>
              {current ? `Feels like ${current.apparent_temperature}°` : ''}
            </div>
            {todayDaily && (
              <div className={`text-[13px] leading-[18px] tabular-nums ${subTextColor}`}>
                High {todayDaily.temp_max}° · Low {todayDaily.temp_min}°
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
