import { useState } from "react";
import { Link } from "react-router-dom";

import { useRecentErrors, useSummary, useTraces } from "../api/hooks";
import type { Summary } from "../api/types";
import { LevelPill, Live, LoadError, PageHeader, Seg, ServicePill, Skel } from "../components/ui";
import { formatMs, formatNumber, formatTime, type Period, PERIODS } from "../lib/format";
import { useProject } from "./project";

const PERIOD_OPTIONS = (Object.keys(PERIODS) as Period[]).map((p) => ({ value: p, label: p }));

/** Tela 4: Painel do projeto. */
export function DashboardPage() {
  const { projectId, project } = useProject();
  const [period, setPeriod] = useState<Period>("24h");
  const current = useSummary(projectId, period);
  const previous = useSummary(projectId, period, 1);
  const errors = useRecentErrors(projectId, period);
  const slow = useTraces(projectId, { period, status: "", service: "", sort: "slowest", limit: 5 });
  const slowest = slow.data?.pages[0]?.items ?? [];
  const maxMs = Math.max(...slowest.map((t) => t.durationMs), 1);
  const base = `/projects/${projectId}`;

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      <PageHeader
        title="Painel"
        subtitle={
          <>
            <p className="sub">{project?.name}</p>
            <Live text={current.isPending ? "Carregando…" : undefined} />
          </>
        }
      >
        <Seg label="Período" value={period} onChange={setPeriod} options={PERIOD_OPTIONS} />
      </PageHeader>

      {current.isError && (
        <LoadError message={current.error.message} onRetry={() => void current.refetch()} />
      )}

      <section
        aria-label="Números principais"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 16,
        }}
      >
        {kpis(current.data, previous.data, period).map((kpi) => (
          <div
            key={kpi.label}
            className="card"
            style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10 }}
          >
            <span className="cap" style={{ fontSize: 13, color: "var(--text2)" }}>
              {kpi.label}
            </span>
            {current.data ? (
              <>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span
                    className="num disp"
                    style={{ fontSize: 36, fontWeight: 600, lineHeight: 1, color: kpi.color }}
                  >
                    {kpi.value}
                  </span>
                  <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>
                    {kpi.unit}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <span className="num" style={{ fontWeight: 600, color: kpi.deltaColor }}>
                    {kpi.delta}
                  </span>
                  <span className="faint">{kpi.note}</span>
                </div>
              </>
            ) : (
              <>
                <Skel width="60%" height={34} />
                <Skel width="80%" />
              </>
            )}
          </div>
        ))}
      </section>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(400px, 100%), 1fr))",
          gap: 16,
        }}
      >
        <section
          className="card"
          aria-labelledby="h-err"
          style={{ padding: "18px 12px 12px", display: "flex", flexDirection: "column", gap: 8 }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 8px 6px",
            }}
          >
            <h2 id="h-err" className="t2">
              Erros recentes
            </h2>
            <Link className="lnk" to={`${base}/logs?level=error,fatal`} style={{ fontSize: 13 }}>
              Ver todos
            </Link>
          </div>
          {errors.isPending && <SkeletonRows />}
          {errors.data?.length === 0 && <Empty text="Nenhum erro no período." />}
          {errors.data?.map((log) => (
            <Link
              key={log.id}
              className="rowh"
              to={log.traceId ? `${base}/traces/${log.traceId}` : `${base}/logs?level=error,fatal`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 8px",
                color: "inherit",
                textDecoration: "none",
              }}
            >
              <LevelPill level={log.level} className="justify-center" />
              <div
                style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}
              >
                <span
                  style={{
                    fontSize: 13.5,
                    fontWeight: 500,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {log.message}
                </span>
                <span style={{ alignSelf: "flex-start" }}>
                  <ServicePill name={log.service} small />
                </span>
              </div>
              <span className="mono faint" style={{ fontSize: 12 }}>
                {formatTime(log.timestamp).slice(0, 8)}
              </span>
            </Link>
          ))}
        </section>

        <section
          className="card"
          aria-labelledby="h-slow"
          style={{ padding: "18px 12px 12px", display: "flex", flexDirection: "column", gap: 8 }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 8px 6px",
            }}
          >
            <h2 id="h-slow" className="t2">
              Traces mais lentos
            </h2>
            <Link className="lnk" to={`${base}/traces`} style={{ fontSize: 13 }}>
              Ver todos
            </Link>
          </div>
          {slow.isPending && <SkeletonRows />}
          {slow.isSuccess && slowest.length === 0 && <Empty text="Nenhum trace no período." />}
          {slowest.map((trace) => (
            <Link
              key={trace.traceId}
              className="rowh"
              to={`${base}/traces/${trace.traceId}`}
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)",
                alignItems: "center",
                gap: 16,
                padding: "10px 8px",
                color: "inherit",
                textDecoration: "none",
              }}
            >
              <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                <span
                  className="mono"
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {trace.rootName}
                </span>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {trace.services.map((s) => (
                    <ServicePill key={s} name={s} small />
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div className="bar" style={{ flex: 1 }}>
                  <span
                    style={{
                      width: `${Math.max(4, Math.round((trace.durationMs / maxMs) * 100))}%`,
                      background: trace.status === "error" ? "var(--red)" : "var(--accent)",
                    }}
                  />
                </div>
                <span
                  className="num"
                  style={{ fontSize: 13, fontWeight: 600, minWidth: 54, textAlign: "right" }}
                >
                  {formatMs(trace.durationMs)} ms
                </span>
              </div>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}

function SkeletonRows() {
  return (
    <>
      {["70%", "55%", "80%", "62%"].map((w) => (
        <div
          key={w}
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 8px" }}
        >
          <Skel width={48} height={20} radius={999} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <Skel width={w} />
            <Skel width={72} height={10} />
          </div>
        </div>
      ))}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="faint" style={{ margin: 0, padding: "18px 8px", fontSize: 13 }}>
      {text}
    </p>
  );
}

const PERIOD_NOTE: Record<Period, string> = {
  "1h": "vs. hora anterior",
  "24h": "vs. 24 h anteriores",
  "7d": "vs. 7 dias anteriores",
  "30d": "vs. 30 dias anteriores",
};

/** Os 4 números do Painel, com a variação em relação ao período anterior. */
function kpis(now: Summary | undefined, before: Summary | undefined, period: Period) {
  const note = PERIOD_NOTE[period];
  const pct = (a: number, b: number | undefined) => {
    if (b === undefined) return "";
    if (b === 0) return a === 0 ? "=" : "novo";
    const change = Math.round(((a - b) / b) * 100);
    return change === 0 ? "=" : `${change > 0 ? "↑" : "↓"} ${Math.abs(change)}%`;
  };
  const neutral = "var(--text2)";
  const logs = now?.logs ?? 0;
  const errors = now?.errors ?? 0;
  const errorDiff = before ? errors - before.errors : 0;
  const p95 = now?.p95DurationMs ?? null;
  const p95Before = before?.p95DurationMs ?? null;
  const p95Diff = p95 !== null && p95Before !== null ? Math.round(p95 - p95Before) : null;

  return [
    {
      label: "Logs",
      value: formatNumber(logs),
      unit: "",
      color: "var(--text)",
      delta: pct(logs, before?.logs),
      deltaColor: neutral,
      note,
    },
    {
      label: "Erros",
      value: formatNumber(errors),
      unit: "",
      color: errors > 0 ? "var(--red-t)" : "var(--text)",
      delta: before
        ? errorDiff === 0
          ? "="
          : `${errorDiff > 0 ? "↑" : "↓"} ${Math.abs(errorDiff)}`
        : "",
      deltaColor: errorDiff > 0 ? "var(--red-t)" : errorDiff < 0 ? "var(--green-t)" : neutral,
      note: logs > 0 ? `${((errors / logs) * 100).toFixed(1).replace(".", ",")}% dos logs` : note,
    },
    {
      label: "Traces",
      value: formatNumber(now?.traces ?? 0),
      unit: "",
      color: "var(--text)",
      delta: pct(now?.traces ?? 0, before?.traces),
      deltaColor: neutral,
      note,
    },
    {
      label: "Duração p95",
      value: p95 === null ? "–" : formatMs(p95),
      unit: p95 === null ? "" : "ms",
      color: "var(--text)",
      delta:
        p95Diff === null
          ? ""
          : p95Diff === 0
            ? "="
            : `${p95Diff > 0 ? "↑" : "↓"} ${Math.abs(p95Diff)} ms`,
      deltaColor:
        p95Diff === null || p95Diff === 0
          ? neutral
          : p95Diff > 0
            ? "var(--red-t)"
            : "var(--green-t)",
      note,
    },
  ];
}
