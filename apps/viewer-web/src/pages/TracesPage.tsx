import { Fragment } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useSummary, useTraces } from "../api/hooks";
import { IconArrowRight } from "../components/icons";
import { Live, LoadError, PageHeader, Seg, ServicePill, Skel, StatusPill } from "../components/ui";
import {
  formatAgo,
  formatMs,
  formatNumber,
  type Period,
  PERIOD_IN,
  PERIOD_LABEL,
  PERIODS,
  shortId,
} from "../lib/format";
import { useProject } from "./project";

type StatusFilter = "" | "ok" | "error";

/** Tela 6: Traces. */
export function TracesPage() {
  const { projectId, project } = useProject();
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") ?? "") as StatusFilter;
  const service = params.get("service") ?? "";
  const period = (params.get("period") as Period | null) ?? "24h";
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const traces = useTraces(projectId, { status, service, period });
  const summary = useSummary(projectId, period);
  const rows = traces.data?.pages.flatMap((page) => page.items) ?? [];
  const maxMs = Math.max(...rows.map((t) => t.durationMs), 1);

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <PageHeader
        title="Traces"
        subtitle={
          <p className="sub">
            {project?.name}
            {summary.data && ` · ${formatNumber(summary.data.traces)} traces ${PERIOD_IN[period]}`}
          </p>
        }
      >
        <Live />
      </PageHeader>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <Seg
          label="Status"
          value={status}
          onChange={(value) => update("status", value)}
          options={[
            { value: "", label: "Todos" },
            { value: "error", label: "Com erro" },
            { value: "ok", label: "Sem erro" },
          ]}
        />
        <select
          className="popbtn"
          aria-label="Serviço"
          value={service}
          onChange={(event) => update("service", event.target.value)}
        >
          <option value="">Todos os serviços</option>
          {summary.data?.services.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          className="popbtn"
          aria-label="Período"
          value={period}
          onChange={(event) => update("period", event.target.value)}
        >
          {(Object.keys(PERIODS) as Period[]).map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABEL[p]}
            </option>
          ))}
        </select>
      </div>

      {traces.isError && (
        <LoadError message={traces.error.message} onRetry={() => void traces.refetch()} />
      )}

      <section
        className="card"
        aria-label="Lista de traces"
        style={{ padding: 8, overflowX: "auto" }}
      >
        <div style={{ minWidth: 860, display: "flex", flexDirection: "column", gap: 4 }}>
          <div className="trow cap" style={{ paddingTop: 8, paddingBottom: 6 }}>
            <span>Span raiz</span>
            <span>Serviços</span>
            <span>Spans</span>
            <span>Duração</span>
            <span>Status</span>
            <span style={{ textAlign: "right" }}>Quando</span>
          </div>

          {traces.isPending &&
            Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="trow">
                <Skel width="70%" height={14} />
                <Skel width="60%" height={14} />
                <Skel width={24} height={14} />
                <Skel height={6} radius={999} />
                <Skel width={44} height={20} radius={999} />
                <Skel width={60} height={12} />
              </div>
            ))}

          {rows.map((trace) => (
            <Link
              key={trace.traceId}
              className={`trow ${trace.services.length > 1 ? "multi" : ""}`}
              to={trace.traceId}
            >
              <span style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                <span
                  className="mono"
                  style={{
                    fontSize: 13.5,
                    fontWeight: 500,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {trace.rootName}
                </span>
                <span className="mono faint" style={{ fontSize: 11.5 }}>
                  {shortId(trace.traceId)}
                </span>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                {trace.services.map((s, i) => (
                  <Fragment key={s}>
                    {i > 0 && <IconArrowRight size={14} style={{ color: "var(--text3)" }} />}
                    <ServicePill name={s} />
                  </Fragment>
                ))}
              </span>
              <span className="num muted" style={{ fontSize: 13 }}>
                {trace.spanCount}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span className="num" style={{ fontSize: 13.5, fontWeight: 600, minWidth: 54 }}>
                  {formatMs(trace.durationMs)} ms
                </span>
                <span className="bar" style={{ flex: 1 }}>
                  <span
                    style={{
                      width: `${Math.max(4, Math.round((trace.durationMs / maxMs) * 100))}%`,
                      background: trace.status === "error" ? "var(--red)" : "var(--accent)",
                    }}
                  />
                </span>
              </span>
              <span style={{ justifySelf: "start" }}>
                <StatusPill status={trace.status} />
              </span>
              <span className="faint" style={{ fontSize: 12.5, textAlign: "right" }}>
                {formatAgo(trace.startTime)}
              </span>
            </Link>
          ))}

          {traces.isSuccess && rows.length === 0 && (
            <p
              className="faint"
              style={{ margin: 0, padding: "48px 16px", textAlign: "center", fontSize: 13.5 }}
            >
              Nenhum trace com esses filtros. Use <span className="mono">bella.trace()</span> ou o
              middleware Express na sua aplicação.
            </p>
          )}

          {traces.hasNextPage && (
            <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 6px" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void traces.fetchNextPage()}
                disabled={traces.isFetchingNextPage}
              >
                {traces.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
              </button>
            </div>
          )}
        </div>
      </section>
      <p
        className="faint"
        style={{ margin: 0, fontSize: 12.5, display: "flex", alignItems: "center", gap: 8 }}
      >
        <span
          style={{
            width: 12,
            height: 12,
            borderRadius: 4,
            background: "color-mix(in srgb, var(--svc-1) 18%, transparent)",
            border: "1px solid color-mix(in srgb, var(--svc-1) 40%, transparent)",
          }}
        />
        Traces que passam por mais de um serviço ficam destacados.
      </p>
    </div>
  );
}
