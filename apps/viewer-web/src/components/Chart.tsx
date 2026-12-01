import { useId, useState } from "react";

import { formatClock } from "../lib/format";

export interface ChartSeries {
  name: string;
  color: string;
  /** Um valor por intervalo; `null` = sem dado. */
  data: Array<number | null>;
}

/** Rótulo do eixo: só o número, compacto (a unidade já aparece no cabeçalho do card). */
const axis = (value: number) =>
  new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value);

/** Arredonda o topo do eixo para um número "redondo" (16, 80, 250...). */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.6, 2, 2.5, 4, 5, 8, 10].find((s) => s * power >= value) ?? 10;
  return Math.round(step * power * 100) / 100;
}

/** Curva suave (Catmull-Rom → Bézier), como no design. */
function smoothPath(points: Array<[number, number]>): string {
  if (points.length === 0) return "";
  let d = `M${points[0]![0]} ${points[0]![1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]!.toFixed(2)} ${c1[1]!.toFixed(2)} ${c2[0]!.toFixed(2)} ${c2[1]!.toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

/**
 * Gráfico de barras (empilhadas) ou de linhas, com grade tracejada, rótulos à direita e tooltip
 * de vidro ao passar o mouse.
 */
export function Chart({
  kind,
  series,
  timestamps,
  area = false,
  format = (v) => String(v),
}: {
  kind: "bars" | "lines";
  series: ChartSeries[];
  timestamps: string[];
  area?: boolean;
  format?: (value: number) => string;
}) {
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const n = timestamps.length;

  const totals = timestamps.map((_, i) =>
    kind === "bars"
      ? series.reduce((sum, s) => sum + (s.data[i] ?? 0), 0)
      : Math.max(0, ...series.map((s) => s.data[i] ?? 0)),
  );
  const yMax = niceMax(Math.max(...totals, 0));
  const xLine = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const xBar = (i: number) => ((i + 0.5) / n) * 100;
  const x = kind === "bars" ? xBar : xLine;
  const y = (v: number) => 100 - (v / yMax) * 100;

  const lines = series.map((s) => {
    const points = s.data.flatMap((v, i) =>
      v === null ? [] : [[xLine(i), y(v)] as [number, number]],
    );
    return { ...s, d: smoothPath(points), points };
  });

  const left = hover === null ? 0 : x(hover);
  const labels =
    n > 0 ? [timestamps[0]!, timestamps[Math.floor((n - 1) / 2)]!, timestamps[n - 1]!] : [];

  return (
    <div>
      <div className="plot">
        <div className="gl" style={{ top: 0 }}>
          <span>{axis(yMax)}</span>
        </div>
        <div className="gl" style={{ top: "50%" }}>
          <span>{axis(yMax / 2)}</span>
        </div>
        <div className="gl" style={{ top: "100%" }}>
          <span>0</span>
        </div>

        {kind === "bars" ? (
          <div className="bars">
            {timestamps.map((t, i) => (
              <div key={t} className={hover === i ? "hl" : ""}>
                {series
                  .filter((s) => (s.data[i] ?? 0) > 0)
                  .map((s) => (
                    <span
                      key={s.name}
                      style={{
                        height: `calc(${((s.data[i] ?? 0) / yMax) * 100}% - 2px)`,
                        background: s.color,
                      }}
                    />
                  ))}
              </div>
            ))}
          </div>
        ) : (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              overflow: "visible",
            }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" stopOpacity={0.38} />
                <stop offset="1" stopColor="var(--accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            {area && lines[0] && lines[0].points.length > 1 && (
              <path
                d={`${lines[0].d} L${lines[0].points.at(-1)![0]} 100 L${lines[0].points[0]![0]} 100 Z`}
                fill={`url(#${gradientId})`}
              />
            )}
            {lines.map((line) => (
              <path
                key={line.name}
                d={line.d}
                fill="none"
                stroke={line.color}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        )}

        {/* Um único ponto no período não forma linha: mostra o ponto isolado. */}
        {kind === "lines" &&
          lines
            .filter((line) => line.points.length === 1)
            .map((line) => (
              <span
                key={line.name}
                className="pdot"
                style={{
                  left: `${line.points[0]![0]}%`,
                  top: `${line.points[0]![1]}%`,
                  background: line.color,
                }}
              />
            ))}

        {hover !== null && (
          <>
            <div className="vline" style={{ left: `${left}%` }} />
            {kind === "lines" &&
              series.map((s) =>
                s.data[hover] === null || s.data[hover] === undefined ? null : (
                  <span
                    key={s.name}
                    className="pdot"
                    style={{ left: `${left}%`, top: `${y(s.data[hover]!)}%`, background: s.color }}
                  />
                ),
              )}
            <div
              className="tip glass"
              style={{
                left: `${left}%`,
                transform: `translateX(${left < 18 ? "0%" : left > 82 ? "-100%" : "-50%"})`,
              }}
            >
              <span className="mono faint" style={{ fontSize: 11 }}>
                {formatClock(timestamps[hover]!)}
              </span>
              {series.map((s) => (
                <span
                  key={s.name}
                  style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: s.color }} />
                  <span className="muted" style={{ flex: 1 }}>
                    {s.name}
                  </span>
                  <span className="num" style={{ fontWeight: 600 }}>
                    {s.data[hover] === null || s.data[hover] === undefined
                      ? "–"
                      : format(s.data[hover]!)}
                  </span>
                </span>
              ))}
            </div>
          </>
        )}

        <div className="hits" onMouseLeave={() => setHover(null)}>
          {timestamps.map((t, i) => (
            <div key={t} onMouseEnter={() => setHover(i)} />
          ))}
        </div>
      </div>
      <div className="xl">
        {labels.map((t, i) => (
          <span key={i}>{formatClock(t)}</span>
        ))}
      </div>
    </div>
  );
}
