import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useLogs, useSummary } from "../api/hooks";
import { LOG_LEVELS, type LogItem, type LogLevel } from "../api/types";
import { IconClose, IconLink, IconSearch, IconSearchMinus } from "../components/icons";
import {
  AttrChips,
  CopyButton,
  KeyValues,
  LevelPill,
  Live,
  LoadError,
  PageHeader,
  ServicePill,
  Skel,
  StackTrace,
} from "../components/ui";
import {
  formatDateTime,
  formatNumber,
  formatTime,
  type Period,
  PERIOD_IN,
  PERIOD_LABEL,
  PERIODS,
  shortId,
} from "../lib/format";
import { useProject } from "./project";

/** Tela 5: Logs, com filtros, lista densa e painel lateral de detalhes. */
export function LogsPage() {
  const { projectId, project } = useProject();
  const [params, setParams] = useSearchParams();
  const levelsParam = params.get("level");
  const levels = useMemo(
    () =>
      levelsParam
        ? (levelsParam.split(",").filter((l) => LOG_LEVELS.includes(l as LogLevel)) as LogLevel[])
        : LOG_LEVELS,
    [levelsParam],
  );
  const service = params.get("service") ?? "";
  const period = (params.get("period") as Period | null) ?? "24h";
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [q, setQ] = useState(search);
  const [selected, setSelected] = useState<LogItem | null>(null);

  // Busca com pequena espera, para não consultar a cada tecla.
  useEffect(() => {
    const timer = setTimeout(() => setQ(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  const toggleLevel = (level: LogLevel) => {
    const next = levels.includes(level) ? levels.filter((l) => l !== level) : [...levels, level];
    update({ level: next.length === LOG_LEVELS.length ? null : next.join(",") });
  };

  const logs = useLogs(projectId, { levels, q, service, period });
  const summary = useSummary(projectId, period);
  const rows = logs.data?.pages.flatMap((page) => page.items) ?? [];
  const noLevels = levels.length === 0;
  const base = `/projects/${projectId}`;

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <PageHeader
        title="Logs"
        subtitle={
          <p className="sub">
            {project?.name}
            {summary.data && ` · ${formatNumber(summary.data.logs)} logs ${PERIOD_IN[period]}`}
          </p>
        }
      >
        <Live />
      </PageHeader>

      <div
        role="search"
        style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}
      >
        <label className="search" style={{ flex: "1 1 260px", maxWidth: 360 }}>
          <IconSearch size={16} />
          <span className="sr-only">Buscar nas mensagens</span>
          <input
            type="search"
            placeholder="Buscar nas mensagens"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              update({ q: event.target.value || null });
            }}
          />
        </label>
        <div role="group" aria-label="Nível" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {LOG_LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              className={`pill lvbtn lv-${level} ${levels.includes(level) ? "on" : ""}`}
              aria-pressed={levels.includes(level)}
              onClick={() => toggleLevel(level)}
            >
              {level}
            </button>
          ))}
        </div>
        <select
          className="popbtn"
          aria-label="Serviço"
          value={service}
          onChange={(event) => update({ service: event.target.value })}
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
          onChange={(event) => update({ period: event.target.value })}
        >
          {(Object.keys(PERIODS) as Period[]).map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABEL[p]}
            </option>
          ))}
        </select>
      </div>

      {logs.isError && (
        <LoadError message={logs.error.message} onRetry={() => void logs.refetch()} />
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <section
          className="card"
          aria-label="Lista de logs"
          style={{ flex: "999 1 560px", minWidth: 0, padding: 8, overflowX: "auto" }}
        >
          {logs.isPending && !noLevels && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: 12 }}>
              {Array.from({ length: 8 }, (_, i) => (
                <Skel key={i} height={16} width={`${60 + ((i * 7) % 35)}%`} />
              ))}
            </div>
          )}

          {rows.length > 0 && !noLevels && (
            <>
              <div style={{ minWidth: 700, display: "flex", flexDirection: "column", gap: 1 }}>
                <div className="lrow cap" style={{ minHeight: 30 }}>
                  <span>Hora</span>
                  <span>Nível</span>
                  <span>Serviço</span>
                  <span>Mensagem</span>
                  <span />
                </div>
                {rows.map((log) => (
                  // A linha inteira é clicável com o mouse (inclusive os espaços entre colunas);
                  // o botão dentro dela é o alvo acessível pelo teclado.
                  <div
                    key={log.id}
                    className={`lrow ${selected?.id === log.id ? "sel" : ""}`}
                    style={{ cursor: "pointer" }}
                    onClick={(event) => {
                      if (!(event.target as HTMLElement).closest("a")) setSelected(log);
                    }}
                  >
                    <button
                      type="button"
                      className="hit"
                      onClick={() => setSelected(log)}
                      aria-label={`Ver detalhes: ${log.message}`}
                    >
                      <span className="mono muted" style={{ fontSize: 12 }}>
                        {formatTime(log.timestamp)}
                      </span>
                      <LevelPill level={log.level} className="justify-center" />
                      <span
                        style={{
                          justifySelf: "start",
                          minWidth: 0,
                          maxWidth: "100%",
                          overflow: "hidden",
                        }}
                      >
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
                    </button>
                    <span style={{ minWidth: 86, display: "flex", justifyContent: "flex-end" }}>
                      {log.traceId && (
                        <Link
                          className="lnk"
                          to={`${base}/traces/${log.traceId}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 12.5,
                          }}
                        >
                          <IconLink size={13} />
                          Ver trace
                        </Link>
                      )}
                    </span>
                  </div>
                ))}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 14,
                  padding: "16px 0 8px",
                }}
              >
                <span className="faint" style={{ fontSize: 12.5 }}>
                  Mostrando {formatNumber(rows.length)}
                  {summary.data && ` de ${formatNumber(summary.data.logs)}`}
                </span>
                {logs.hasNextPage && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void logs.fetchNextPage()}
                    disabled={logs.isFetchingNextPage}
                  >
                    {logs.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
                  </button>
                )}
              </div>
            </>
          )}

          {(noLevels || (logs.isSuccess && rows.length === 0)) && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 12,
                textAlign: "center",
                padding: "96px 20px",
              }}
            >
              <span
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: "50%",
                  background: "var(--fill2)",
                  color: "var(--text3)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <IconSearchMinus size={26} />
              </span>
              <h2 className="t2">Nenhum log encontrado com esses filtros</h2>
              <p className="sub" style={{ maxWidth: 360 }}>
                Tente outro termo de busca, inclua mais níveis ou aumente o período.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSearch("");
                  setParams(new URLSearchParams(), { replace: true });
                }}
              >
                Limpar filtros
              </button>
            </div>
          )}
        </section>

        {selected && <LogDetails log={selected} base={base} onClose={() => setSelected(null)} />}
      </div>
    </div>
  );
}

function LogDetails({ log, base, onClose }: { log: LogItem; base: string; onClose: () => void }) {
  const stack = Object.entries(log.attributes ?? {}).find(([key]) => key.endsWith(".stack"))?.[1];
  return (
    <aside
      className="glass"
      aria-label="Detalhes do log"
      style={{
        flex: "1 1 360px",
        maxWidth: "100%",
        position: "sticky",
        top: 20,
        borderRadius: 28,
        background: "var(--glass-strong)",
        boxShadow: "var(--shadow)",
        padding: "20px 22px 22px",
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span className="cap">Detalhes do log</span>
        <button type="button" className="icon-btn" aria-label="Fechar painel" onClick={onClose}>
          <IconClose size={16} />
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span style={{ alignSelf: "flex-start" }}>
          <LevelPill level={log.level} />
        </span>
        <h2
          className="disp"
          style={{
            margin: 0,
            fontSize: 20,
            fontWeight: 600,
            lineHeight: 1.3,
            wordBreak: "break-word",
          }}
        >
          {log.message}
        </h2>
      </div>
      <div className="group" style={{ background: "var(--fill3)" }}>
        <Row label="Horário">
          <span className="mono" style={{ fontSize: 12.5 }}>
            {formatDateTime(log.timestamp)}
          </span>
        </Row>
        <Row label="Serviço">
          <ServicePill name={log.service} />
        </Row>
        <Row label="Ambiente">
          <span style={{ fontSize: 13 }}>{log.environment ?? "–"}</span>
        </Row>
        {log.traceId && (
          <Row label="Trace">
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span className="mono" style={{ fontSize: 12.5 }}>
                {shortId(log.traceId)}
              </span>
              <CopyButton value={log.traceId} label="Copiar ID do trace" iconOnly />
            </span>
          </Row>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span className="cap">Atributos</span>
        <KeyValues attributes={log.attributes} />
      </div>
      {typeof stack === "string" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span className="cap">Stack trace</span>
          <StackTrace stack={stack} />
        </div>
      )}
      {log.traceId && (
        <Link
          className="btn btn-primary btn-lg"
          to={`${base}/traces/${log.traceId}`}
          style={{ width: "100%" }}
        >
          Abrir trace
        </Link>
      )}
    </aside>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="group-row" style={{ minHeight: 40, justifyContent: "space-between" }}>
      <span className="muted" style={{ fontSize: 13 }}>
        {label}
      </span>
      {children}
    </div>
  );
}
