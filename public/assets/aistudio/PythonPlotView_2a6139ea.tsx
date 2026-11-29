import React from 'react';
import type { PyPlotFigure } from '../utils/offlinePython';

interface PythonPlotViewProps {
  figure: PyPlotFigure;
}

function niceTicks(minVal: number, maxVal: number, count = 5): number[] {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [0, 1];
  if (Math.abs(maxVal - minVal) < 1e-9) {
    return [minVal - 1, minVal, minVal + 1];
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(minVal + ((maxVal - minVal) * i) / (count - 1));
  }
  return out;
}

function formatTick(val: number): string {
  if (Math.abs(val) >= 1000) return val.toFixed(0);
  if (Number.isInteger(val)) return String(val);
  return Number(val.toFixed(2)).toString();
}

export const PythonPlotView: React.FC<PythonPlotViewProps> = ({ figure }) => {
  const W = 520;
  const H = 260;
  const padL = 52;
  const padR = 18;
  const padT = figure.title ? 34 : 18;
  const padB = figure.xlabel ? 44 : 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const hasBarOrHist = figure.series.some((s) => s.kind === 'bar' || s.kind === 'hist');
  const allXCategories: string[] = [];
  const xIsCategorical =
    hasBarOrHist ||
    figure.series.some((s) => s.x.some((v) => typeof v === 'string'));

  if (xIsCategorical) {
    figure.series.forEach((s) => {
      s.x.forEach((v) => {
        const key = String(v);
        if (!allXCategories.includes(key)) allXCategories.push(key);
      });
    });
  }

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  figure.series.forEach((s) => {
    if (!xIsCategorical) {
      s.x.forEach((v) => {
        const n = Number(v);
        if (Number.isFinite(n)) {
          xMin = Math.min(xMin, n);
          xMax = Math.max(xMax, n);
        }
      });
    }
    s.y.forEach((n) => {
      if (Number.isFinite(n)) {
        yMin = Math.min(yMin, n);
        yMax = Math.max(yMax, n);
      }
    });
  });

  if (hasBarOrHist && yMin > 0) yMin = 0;
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }
  if (Math.abs(yMax - yMin) < 1e-9) {
    yMin -= 1;
    yMax += 1;
  } else {
    const yPad = (yMax - yMin) * 0.08;
    if (!hasBarOrHist || yMin < 0) yMin -= yPad;
    yMax += yPad;
  }

  if (!xIsCategorical) {
    if (!Number.isFinite(xMin) || !Number.isFinite(xMax)) {
      xMin = 0;
      xMax = 1;
    }
    if (Math.abs(xMax - xMin) < 1e-9) {
      xMin -= 1;
      xMax += 1;
    } else {
      const xPad = (xMax - xMin) * 0.05;
      xMin -= xPad;
      xMax += xPad;
    }
  }

  const mapX = (val: number | string, idx: number): number => {
    if (xIsCategorical) {
      const n = Math.max(1, allXCategories.length);
      const pos = allXCategories.indexOf(String(val));
      const useIdx = pos >= 0 ? pos : idx;
      return padL + ((useIdx + 0.5) / n) * plotW;
    }
    const n = Number(val);
    return padL + ((n - xMin) / (xMax - xMin)) * plotW;
  };

  const mapY = (val: number): number => {
    return padT + plotH - ((val - yMin) / (yMax - yMin)) * plotH;
  };

  const yTicks = niceTicks(yMin, yMax, 5);
  const xTicks = xIsCategorical ? [] : niceTicks(xMin, xMax, 5);
  const barSeriesCount = Math.max(
    1,
    figure.series.filter((s) => s.kind === 'bar' || s.kind === 'hist').length
  );
  let barSeriesIdx = 0;

  return (
    <div className="rounded-xl border border-[#2d4052] bg-white p-3 text-[#1d2b3a]">
      {figure.showLegend && figure.series.some((s) => s.label) && (
        <div className="mb-1.5 flex flex-wrap items-center gap-3 px-2 text-xs">
          {figure.series.map(
            (s, idx) =>
              s.label && (
                <div key={idx} className="flex items-center gap-1.5 font-medium text-[#334155]">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>{s.label}</span>
                </div>
              )
          )}
        </div>
      )}

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label={figure.title || 'Python plot chart'}
      >
        {figure.title && (
          <text
            x={W / 2}
            y={18}
            textAnchor="middle"
            fontSize="13"
            fontWeight="600"
            fill="#1d2b3a"
          >
            {figure.title}
          </text>
        )}

        {/* Grid lines */}
        {yTicks.map((t, i) => {
          const y = mapY(t);
          return (
            <g key={`yt-${i}`}>
              {figure.grid && (
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                />
              )}
              <line x1={padL - 4} y1={y} x2={padL} y2={y} stroke="#94a3b8" />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="#475569"
              >
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        {!xIsCategorical
          ? xTicks.map((t, i) => {
              const x = mapX(t, i);
              return (
                <g key={`xt-${i}`}>
                  {figure.grid && (
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={padT + plotH}
                      stroke="#e2e8f0"
                      strokeDasharray="3 3"
                    />
                  )}
                  <line x1={x} y1={padT + plotH} x2={x} y2={padT + plotH + 4} stroke="#94a3b8" />
                  <text
                    x={x}
                    y={padT + plotH + 16}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#475569"
                  >
                    {formatTick(t)}
                  </text>
                </g>
              );
            })
          : allXCategories.map((cat, i) => {
              const x = mapX(cat, i);
              const skipEvery = allXCategories.length > 10 ? Math.ceil(allXCategories.length / 8) : 1;
              if (i % skipEvery !== 0) return null;
              return (
                <text
                  key={`xc-${i}`}
                  x={x}
                  y={padT + plotH + 16}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#475569"
                >
                  {cat.length > 10 ? cat.slice(0, 9) + '…' : cat}
                </text>
              );
            })}

        {/* Plot box border */}
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          fill="none"
          stroke="#94a3b8"
          strokeWidth="1"
        />

        {/* Series */}
        {figure.series.map((s, sIdx) => {
          if (s.kind === 'bar' || s.kind === 'hist') {
            const curBarIdx = barSeriesIdx++;
            const catCount = Math.max(1, allXCategories.length);
            const groupW = (plotW / catCount) * 0.72;
            const singleBarW = Math.max(4, groupW / barSeriesCount);
            const baselineY = mapY(Math.max(yMin, 0));

            return (
              <g key={`s-${sIdx}`}>
                {s.y.map((val, i) => {
                  const center = mapX(s.x[i] ?? i, i);
                  const offset = (curBarIdx - (barSeriesCount - 1) / 2) * singleBarW;
                  const bx = center + offset - singleBarW / 2;
                  const vy = mapY(val);
                  const rectY = Math.min(vy, baselineY);
                  const rectH = Math.max(2, Math.abs(baselineY - vy));
                  return (
                    <rect
                      key={i}
                      x={bx}
                      y={rectY}
                      width={singleBarW - 1}
                      height={rectH}
                      rx={s.kind === 'bar' ? 3 : 1}
                      fill={s.color}
                      fillOpacity="0.88"
                    />
                  );
                })}
              </g>
            );
          }

          if (s.kind === 'scatter') {
            return (
              <g key={`s-${sIdx}`}>
                {s.y.map((val, i) => (
                  <circle
                    key={i}
                    cx={mapX(s.x[i] ?? i, i)}
                    cy={mapY(val)}
                    r={4.2}
                    fill={s.color}
                    stroke="#ffffff"
                    strokeWidth="1.2"
                  />
                ))}
              </g>
            );
          }

          const points = s.y
            .map((val, i) => `${mapX(s.x[i] ?? i, i).toFixed(1)},${mapY(val).toFixed(1)}`)
            .join(' ');
          return (
            <g key={`s-${sIdx}`}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
              />
              {s.y.length <= 24 &&
                s.y.map((val, i) => (
                  <circle
                    key={i}
                    cx={mapX(s.x[i] ?? i, i)}
                    cy={mapY(val)}
                    r={2.8}
                    fill={s.color}
                  />
                ))}
            </g>
          );
        })}

        {/* Axis labels */}
        {figure.xlabel && (
          <text
            x={padL + plotW / 2}
            y={H - 8}
            textAnchor="middle"
            fontSize="11"
            fontWeight="500"
            fill="#334155"
          >
            {figure.xlabel}
          </text>
        )}
        {figure.ylabel && (
          <text
            x={14}
            y={padT + plotH / 2}
            textAnchor="middle"
            fontSize="11"
            fontWeight="500"
            fill="#334155"
            transform={`rotate(-90 14 ${padT + plotH / 2})`}
          >
            {figure.ylabel}
          </text>
        )}
      </svg>
    </div>
  );
};
