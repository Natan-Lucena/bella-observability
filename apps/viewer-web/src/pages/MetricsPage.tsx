import { useState } from "react";
import { Link } from "react-router-dom";

import { useMetrics, useMetricSeries } from "../api/hooks";
import type { MetricInfo, MetricPoint, MetricSeries, MetricType } from "../api/types";
import { Chart, type ChartSeries } from "../components/Chart";
import { IconBars } from "../components/icons";
import { Live, LoadError, PageHeader, Seg, Skel } from "../components/ui";
import { formatMs, formatNumber, type Period, PERIODS } from "../lib/format";
import { useProject } from "./project";

const PERIOD_OPTIONS = (Object.keys(PERIODS) as Period[]).map((p) => ({ value: p, label: p }));

/** Cores das séries por valor de `status`, como no design (ok verde, recusado laranja, falhou vermelho). */
const STATUS_COLORS: Record<string, string> = {
  ok: "var(--green)",
  recusado: "var(--orange)",
  falhou: "var(--red)",
  error: "var(--red)",
};
const EXTRA_COLORS = [
  "var(--accent)",
  "var(--svc-1)",
  "var(--svc-2)",
  "var(--svc-4)",
  "var(--svc-5)",
];

const TYPE_STYLE: Record<MetricType, [string, string]> = {
  counter: ["color-mix(in srgb, var(--accent) 16%, transparent)", "var(--accent-t)"],
  gauge: ["color-mix(in srgb, var(--green) 16%, transparent)", "var(--green-t)"],
  histogram: ["color-mix(in srgb, var(--purple) 18%, transparent)", "var(--purple-t)"],
};

/** Tela 8: Métricas, um card de gráfico por métrica. */
export function MetricsPage() {
  const { projectId, project } = useProject();
  const [period, setPeriod] = useState<Period>("1h");
  const metrics = useMetrics(projectId);
  const list = metrics.data ?? [];

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <PageHeader
        title="Métricas"
        subtitle={
          <>
            <p className="sub">
              {project?.name}
              {metrics.data &&
                ` · ${list.length === 0 ? "nenhuma métrica" : `${list.length} ${list.length === 1 ? "métrica" : "métricas"}`}`}
            </p>
            <Live />
          </>
        }
      >
        <Seg label="Período" value={period} onChange={setPeriod} options={PERIOD_OPTIONS} />
      </PageHeader>

      {metrics.isError && (
        <LoadError message={metrics.error.message} onRetry={() => void metrics.refetch()} />
      )}
      {metrics.isPending && <Skel height={240} />}

      {list.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))",
            gap: 16,
          }}
        >
          {list.map((metric) => (
            <MetricCard key={metric.name} projectId={projectId} metric={metric} period={period} />
          ))}
        </div>
      )}

      {metrics.isSuccess && list.length === 0 && (
        <section
          className="card"
          style={{
            padding: "56px 24px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
            textAlign: "center",
          }}
        >
          <span
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: "var(--accent-t)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IconBars size={26} />
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 440 }}>
            <h2 className="t2" style={{ fontSize: 19 }}>
              Nenhuma métrica recebida ainda
            </h2>
            <p className="sub">
              Crie um counter, gauge ou histogram com a lib e os gráficos aparecem aqui assim que o
              primeiro envio chegar.
            </p>
          </div>
          <pre className="code" style={{ textAlign: "left", width: "100%", maxWidth: 620 }}>
            <span className="k">import</span> {"{ "}
            <span className="f">createBella</span>
            {" } "}
            <span className="k">from</span> <span className="s">"@bella-observability/core"</span>;
            {"\n\n"}
            <span className="k">const</span> <span className="v">bella</span> ={" "}
            <span className="f">createBella</span>
            {"({ service: "}
            <span className="s">"loja-api"</span>
            {" });\n\n"}
            <span className="c">// conta um pedido criado</span>
            {"\n"}
            <span className="v">bella</span>.metrics.<span className="f">counter</span>(
            <span className="s">"pedidos_criados"</span>).<span className="f">add</span>(
            <span className="n">1</span>
            {", { produto: "}
            <span className="s">"camiseta"</span>
            {" });"}
          </pre>
          <Link className="lnk" to={`/projects/${projectId}/settings`} style={{ fontSize: 13.5 }}>
            Ver como configurar a lib
          </Link>
        </section>
      )}
    </div>
  );
}

/** Ponto válido de um intervalo: contadores sem dado viram 0; gauge e histogram ficam vazios. */
function values(
  points: MetricPoint[],
  pick: (p: MetricPoint) => number | null | undefined,
): Array<number | null> {
  return points.map((p) => pick(p) ?? null);
}

function lastValue(data: Array<number | null>): number | null {
  for (let i = data.length - 1; i >= 0; i--) if (data[i] !== null) return data[i]!;
  return null;
}

function buildChart(data: MetricSeries) {
  const unit = data.unit ?? "";
  const isMs = unit === "ms";
  const fmt = (v: number) => (isMs ? `${formatMs(v)} ms` : formatNumber(Math.round(v * 100) / 100));
  const timestamps = data.points.map((p) => p.timestamp);

  if (data.type === "counter") {
    const grouped =
      data.series && !(data.series.length === 1 && data.series[0]!.key === "(sem valor)");
    const series: ChartSeries[] = grouped
      ? data.series!.map((s, i) => ({
          name: s.key,
          color: STATUS_COLORS[s.key] ?? EXTRA_COLORS[i % EXTRA_COLORS.length]!,
          data: s.points.map((p) => p.value ?? 0),
        }))
      : [{ name: data.name, color: "var(--accent)", data: data.points.map((p) => p.value ?? 0) }];
    const lastBucket = data.points.at(-1)?.value ?? 0;
    const total = data.points.reduce((sum, p) => sum + (p.value ?? 0), 0);
    return {
      kind: "bars" as const,
      series,
      timestamps,
      area: false,
      fmt,
      latest: formatNumber(lastBucket),
      latestUnit: "",
      note: `${formatNumber(total)} no período`,
      legend: grouped,
    };
  }

  if (data.type === "gauge") {
    const series = [
      { name: data.name, color: "var(--accent)", data: values(data.points, (p) => p.value) },
    ];
    const peak = Math.max(...series[0]!.data.map((v) => v ?? -Infinity));
    const latest = lastValue(series[0]!.data);
    return {
      kind: "lines" as const,
      series,
      timestamps,
      area: true,
      fmt,
      latest: latest === null ? "–" : formatNumber(latest),
      latestUnit: unit,
      note: Number.isFinite(peak) ? `pico de ${fmt(peak)}` : "sem dados no período",
      legend: false,
    };
  }

  const p50 = values(data.points, (p) => p.p50);
  const p95 = values(data.points, (p) => p.p95);
  const latestP95 = lastValue(p95);
  const latestP50 = lastValue(p50);
  return {
    kind: "lines" as const,
    series: [
      { name: "p50", color: "var(--accent)", data: p50 },
      { name: "p95", color: "var(--orange)", data: p95 },
    ],
    timestamps,
    area: false,
    fmt,
    latest: latestP95 === null ? "–" : isMs ? formatMs(latestP95) : formatNumber(latestP95),
    latestUnit: unit,
    note: latestP50 === null ? "sem dados no período" : `p95 · p50 de ${fmt(latestP50)}`,
    legend: true,
  };
}

function MetricCard({
  projectId,
  metric,
  period,
}: {
  projectId: string;
  metric: MetricInfo;
  period: Period;
}) {
  const series = useMetricSeries(
    projectId,
    metric.name,
    period,
    metric.type === "counter" ? "status" : undefined,
  );
  const [bg, ink] = TYPE_STYLE[metric.type];
  const chart = series.data ? buildChart(series.data) : null;
  const wide = metric.type === "histogram" && metric.name.startsWith("http_");

  return (
    <section
      className="card"
      aria-label={metric.name}
      style={{
        padding: "18px 20px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 14,
        gridColumn: wide ? "1 / -1" : "auto",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h2
              className="mono"
              style={{ margin: 0, fontSize: 14, fontWeight: 600, wordBreak: "break-all" }}
            >
              {metric.name}
            </h2>
            <span className="pill" style={{ background: bg, color: ink }}>
              {metric.type}
            </span>
            {metric.unit && (
              <span className="faint" style={{ fontSize: 12 }}>
                {metric.unit}
              </span>
            )}
          </div>
          {chart?.legend && (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {chart.series.map((s) => (
                <span
                  key={s.name}
                  className="muted"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}
                >
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color }} />
                  {s.name}
                </span>
              ))}
            </div>
          )}
        </div>
        {chart && (
          <div style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: 2 }}>
            <span className="num disp" style={{ fontSize: 30, fontWeight: 600, lineHeight: 1 }}>
              {chart.latest}
              <span className="muted" style={{ fontSize: 14, fontWeight: 500, marginLeft: 4 }}>
                {chart.latestUnit}
              </span>
            </span>
            <span className="faint" style={{ fontSize: 11.5 }}>
              {chart.note}
            </span>
          </div>
        )}
      </div>

      {series.isPending && <Skel height={170} />}
      {series.isError && (
        <p
          className="faint"
          style={{ margin: 0, padding: "60px 0", textAlign: "center", fontSize: 13 }}
        >
          Sem dados desta métrica no período.
        </p>
      )}
      {chart && (
        <Chart
          kind={chart.kind}
          series={chart.series}
          timestamps={chart.timestamps}
          area={chart.area}
          format={chart.fmt}
        />
      )}
    </section>
  );
}
