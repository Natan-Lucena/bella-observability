import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { useTrace } from "../api/hooks";
import type { SpanItem } from "../api/types";
import { IconCaret, IconChevronLeft } from "../components/icons";
import {
  AttrChips,
  CopyButton,
  KeyValues,
  LevelPill,
  LoadError,
  ServicePill,
  Skel,
  StackTrace,
  StatusPill,
} from "../components/ui";
import { formatDate, formatMs, formatTime, shortId } from "../lib/format";
import { serviceColor, serviceInk } from "../lib/services";
import { useProject } from "./project";

interface Row {
  span: SpanItem;
  depth: number;
  hasChildren: boolean;
  /** Início relativo ao começo do trace, em ms. */
  offset: number;
}

/** Ordena os spans como árvore (pai, depois os filhos por início) e calcula a profundidade. */
function buildTree(spans: SpanItem[]): Row[] {
  const start = Math.min(...spans.map((s) => Date.parse(s.startTime)));
  const ids = new Set(spans.map((s) => s.spanId));
  const children = new Map<string | null, SpanItem[]>();
  for (const span of spans) {
    // Pai que não está no trace (ex.: veio de outro projeto) vira raiz.
    const parent = span.parentSpanId && ids.has(span.parentSpanId) ? span.parentSpanId : null;
    children.set(parent, [...(children.get(parent) ?? []), span]);
  }
  const rows: Row[] = [];
  const visit = (parent: string | null, depth: number) => {
    const list = (children.get(parent) ?? []).sort(
      (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime),
    );
    for (const span of list) {
      rows.push({
        span,
        depth,
        hasChildren: children.has(span.spanId),
        offset: Date.parse(span.startTime) - start,
      });
      visit(span.spanId, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}

/** Tela 7: Detalhe do trace. */
export function TraceDetailPage() {
  const { projectId } = useProject();
  const { traceId = "" } = useParams();
  const trace = useTrace(projectId, traceId);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rows = useMemo(() => buildTree(trace.data?.spans ?? []), [trace.data]);
  const traceStart = rows.length ? Math.min(...rows.map((r) => Date.parse(r.span.startTime))) : 0;
  const total = rows.length ? Math.max(...rows.map((r) => r.offset + r.span.durationMs), 0.001) : 0;
  const services = [...new Set(rows.map((r) => r.span.service))];
  const root = rows[0]?.span;
  const hasError = rows.some((r) => r.span.statusCode === "error");
  const selected =
    rows.find((r) => r.span.spanId === selectedId) ??
    rows.find((r) => r.span.statusCode === "error") ??
    rows[0];
  const base = `/projects/${projectId}`;

  return (
    <div
      className="page"
      style={{ display: "flex", flexDirection: "column", gap: 22, paddingTop: 28 }}
    >
      <nav
        aria-label="Caminho"
        style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}
      >
        <Link
          className="lnk"
          to={`${base}/traces`}
          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
        >
          <IconChevronLeft size={14} />
          Traces
        </Link>
      </nav>

      {trace.isError && (
        <LoadError message={trace.error.message} onRetry={() => void trace.refetch()} />
      )}
      {trace.isPending && <Skel height={200} />}

      {root && selected && (
        <>
          <header style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
              <h1
                className="t1 mono"
                style={{
                  fontSize: 26,
                  fontWeight: 600,
                  letterSpacing: "-.01em",
                  wordBreak: "break-all",
                }}
              >
                {root.name}
              </h1>
              <span style={{ display: "inline-flex" }}>
                <StatusPill status={hasError ? "error" : "ok"} />
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 2, marginLeft: 4 }}>
                <span className="mono muted" style={{ fontSize: 13 }}>
                  {shortId(traceId)}
                </span>
                <CopyButton value={traceId} label="Copiar ID do trace" iconOnly />
              </span>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                gap: 12,
              }}
            >
              <Stat label="Duração total">
                <span className="num disp" style={{ fontSize: 22, fontWeight: 600 }}>
                  {formatMs(total)}{" "}
                  <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>
                    ms
                  </span>
                </span>
              </Stat>
              <Stat label="Spans">
                <span className="num disp" style={{ fontSize: 22, fontWeight: 600 }}>
                  {rows.length}
                </span>
              </Stat>
              <Stat label="Serviços">
                <span style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {services.map((s) => (
                    <ServicePill key={s} name={s} />
                  ))}
                </span>
              </Stat>
              <Stat label="Início">
                <span className="mono" style={{ fontSize: 13, paddingTop: 5 }}>
                  {formatDate(root.startTime)}, {formatTime(root.startTime)}
                </span>
              </Stat>
            </div>
          </header>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
            <section
              className="card"
              aria-labelledby="h-wf"
              style={{ flex: "999 1 620px", minWidth: 0, padding: 0, overflow: "hidden" }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  padding: "16px 18px 12px",
                }}
              >
                <h2 id="h-wf" className="t2">
                  Cascata de spans
                </h2>
                <div
                  className="muted"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    fontSize: 12,
                    flexWrap: "wrap",
                  }}
                >
                  {services.map((s) => (
                    <Legend key={s} color={serviceColor(s)} label={s} />
                  ))}
                  <Legend color="var(--red)" label="erro" />
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <div style={{ minWidth: 760 }}>
                  <div
                    className="wf"
                    style={{
                      height: 30,
                      borderTop: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line)",
                      background: "var(--fill3)",
                    }}
                  >
                    <div
                      className="cap"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        paddingLeft: 16,
                        borderRight: "1px solid var(--line)",
                      }}
                    >
                      Span
                    </div>
                    <div style={{ position: "relative", marginRight: 34 }}>
                      {[0, 1, 2, 3, 4, 5, 6].map((k) => (
                        <span
                          key={k}
                          className="mono faint"
                          style={{
                            position: "absolute",
                            top: 8,
                            left: `${(k / 6) * 100}%`,
                            transform: `translateX(${k === 0 ? "4px" : k === 6 ? "-100%" : "-50%"})`,
                            fontSize: 10.5,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {formatMs((total * k) / 6)} ms
                        </span>
                      ))}
                    </div>
                  </div>
                  <div
                    role="listbox"
                    aria-label="Spans do trace"
                    style={{ display: "flex", flexDirection: "column", paddingBottom: 6 }}
                  >
                    {rows.map((row) => (
                      <WaterfallRow
                        key={row.span.spanId}
                        row={row}
                        total={total}
                        selected={row === selected}
                        onSelect={() => setSelectedId(row.span.spanId)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <SpanDetails row={selected} />
          </div>

          <section
            className="card"
            aria-labelledby="h-tl"
            style={{ padding: "18px 12px 10px", display: "flex", flexDirection: "column", gap: 6 }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 8px 6px",
              }}
            >
              <h2 id="h-tl" className="t2">
                Logs deste trace
              </h2>
            </div>
            {!trace.data?.logs.length ? (
              <p className="faint" style={{ margin: 0, padding: "8px 8px 14px", fontSize: 13 }}>
                Nenhum log ligado a este trace.
              </p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <div style={{ minWidth: 680, display: "flex", flexDirection: "column" }}>
                  {(trace.data?.logs ?? []).map((log) => (
                    <div
                      key={log.id}
                      className="rowh"
                      style={{
                        display: "grid",
                        gridTemplateColumns: "104px 64px 58px 116px minmax(0, 1fr)",
                        alignItems: "center",
                        gap: 12,
                        padding: "0 8px",
                        minHeight: 42,
                      }}
                    >
                      <span className="mono muted" style={{ fontSize: 12 }}>
                        {formatTime(log.timestamp)}
                      </span>
                      <span className="mono faint" style={{ fontSize: 11.5 }}>
                        +{formatMs(Math.max(0, Date.parse(log.timestamp) - traceStart))} ms
                      </span>
                      <LevelPill level={log.level} className="justify-center" />
                      <span style={{ justifySelf: "start" }}>
                        <ServicePill name={log.service} />
                      </span>
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          minWidth: 0,
                          overflow: "hidden",
                        }}
                      >
                        <span style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: "nowrap" }}>
                          {log.message}
                        </span>
                        <AttrChips attributes={log.attributes} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function WaterfallRow({
  row,
  total,
  selected,
  onSelect,
}: {
  row: Row;
  total: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const { span } = row;
  const left = (row.offset / total) * 100;
  const width = Math.max(0.8, (span.durationMs / total) * 100);
  const inside = width >= 14;
  const error = span.statusCode === "error";
  const color = error ? "var(--red)" : serviceColor(span.service);
  const label = `${formatMs(span.durationMs)} ms`;

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className={`wrow ${selected ? "sel" : ""}`}
      onClick={onSelect}
    >
      <span className="tree" style={{ paddingLeft: 14 + row.depth * 18 }}>
        {row.hasChildren ? <IconCaret size={10} /> : <span style={{ width: 10, flex: "none" }} />}
        <span style={{ width: 8, height: 8, borderRadius: 3, background: color, flex: "none" }} />
        <span
          className="mono"
          style={{
            fontSize: 12.5,
            fontWeight: 500,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            flex: 1,
            minWidth: 0,
          }}
        >
          {span.name}
        </span>
      </span>
      <span className="lane" style={{ marginRight: 34 }}>
        <span
          className="sbar"
          style={{
            left: `${left}%`,
            width: `${width}%`,
            background: color,
            color: error ? "#fff" : serviceInk(span.service),
          }}
        >
          {inside && label}
        </span>
        {!inside && (
          <span className="blab" style={{ left: `calc(${left + width}% + 6px)` }}>
            {label}
          </span>
        )}
      </span>
    </button>
  );
}

function SpanDetails({ row }: { row: Row }) {
  const { span } = row;
  return (
    <aside
      className="glass"
      aria-label="Detalhes do span"
      style={{
        flex: "1 1 340px",
        maxWidth: "100%",
        borderRadius: 28,
        background: "var(--glass-strong)",
        boxShadow: "var(--shadow)",
        padding: "20px 22px 22px",
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="cap">Span selecionado</span>
        <h2
          className="mono"
          style={{
            margin: 0,
            fontSize: 17,
            fontWeight: 600,
            lineHeight: 1.35,
            wordBreak: "break-all",
          }}
        >
          {span.name}
        </h2>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <ServicePill name={span.service} />
          <span className="pill st-unset" style={{ height: 22 }}>
            {span.kind}
          </span>
          <StatusPill status={span.statusCode} />
        </div>
      </div>
      <div className="group" style={{ background: "var(--fill3)" }}>
        <DetailRow label="Início" value={`+${formatMs(row.offset)} ms`} />
        <DetailRow label="Duração" value={`${formatMs(span.durationMs)} ms`} />
        <DetailRow label="Span ID" value={shortId(span.spanId)} />
        {span.statusMessage && <DetailRow label="Mensagem" value={span.statusMessage} />}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="cap">Atributos</span>
        <KeyValues attributes={span.attributes} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="cap">Eventos</span>
        {!span.events?.length && (
          <span className="faint" style={{ fontSize: 13 }}>
            Nenhum evento neste span.
          </span>
        )}
        {span.events?.map((event, i) => {
          const isException = event.name === "exception";
          const message = event.attributes?.["exception.message"];
          const stack = event.attributes?.["exception.stacktrace"];
          return (
            <div
              key={i}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                padding: 12,
                borderRadius: 14,
                background: isException
                  ? "color-mix(in srgb, var(--red) 12%, transparent)"
                  : "var(--fill3)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: isException ? "var(--red-t)" : "var(--accent-t)",
                  }}
                >
                  {event.name}
                </span>
                <span className="mono faint" style={{ fontSize: 11.5 }}>
                  +{formatMs(Math.max(0, Date.parse(event.timestamp) - Date.parse(span.startTime)))}{" "}
                  ms
                </span>
              </div>
              {typeof message === "string" && <span style={{ fontSize: 13 }}>{message}</span>}
              {typeof stack === "string" ? (
                <StackTrace stack={stack} small />
              ) : (
                !isException &&
                event.attributes && <AttrChips attributes={event.attributes} max={6} />
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="group-row" style={{ minHeight: 40, justifyContent: "space-between" }}>
      <span className="muted" style={{ fontSize: 13 }}>
        {label}
      </span>
      <span className="mono" style={{ fontSize: 12.5, textAlign: "right" }}>
        {value}
      </span>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      className="card"
      style={{
        padding: "12px 16px",
        borderRadius: 16,
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <span className="cap">{label}</span>
      {children}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: color }} />
      {label}
    </span>
  );
}
