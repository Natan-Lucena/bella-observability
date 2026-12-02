import { useNavigate, useSearchParams } from "react-router-dom";

import { useServiceMap } from "../api/hooks";
import type { ServiceMapEdge } from "../api/types";
import { Live, LoadError, PageHeader, ServicePill, Skel } from "../components/ui";
import {
  formatMs,
  formatNumber,
  type Period,
  PERIOD_IN,
  PERIOD_LABEL,
  PERIODS,
} from "../lib/format";
import {
  edgePath,
  errorRate,
  layoutServiceMap,
  NODE_H,
  NODE_W,
  type PlacedNode,
} from "../lib/service-map";
import { serviceColor } from "../lib/services";
import { useProject } from "./project";

/** Tela do mapa de serviços (M13): quem chama quem, com chamadas, erros e latência. */
export function ServiceMapPage() {
  const { projectId, project } = useProject();
  const [params, setParams] = useSearchParams();
  const period = (params.get("period") as Period | null) ?? "24h";
  const map = useServiceMap(projectId, period);
  const data = map.data;
  const names = new Map(data?.nodes.map((n) => [n.id, n.name]));
  const services = data?.nodes.filter((n) => n.kind === "service").length ?? 0;

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <PageHeader
        title="Mapa de serviços"
        subtitle={
          <p className="sub">
            {project?.name}
            {data &&
              ` · ${formatNumber(services)} ${services === 1 ? "serviço" : "serviços"} e ${formatNumber(data.edges.length)} ${data.edges.length === 1 ? "ligação" : "ligações"} ${PERIOD_IN[period]}`}
          </p>
        }
      >
        <Live />
      </PageHeader>

      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <select
          className="popbtn"
          aria-label="Período"
          value={period}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            next.set("period", event.target.value);
            setParams(next, { replace: true });
          }}
        >
          {(Object.keys(PERIODS) as Period[]).map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABEL[p]}
            </option>
          ))}
        </select>
      </div>

      {map.isError && <LoadError message={map.error.message} onRetry={() => void map.refetch()} />}

      <section className="card" aria-label="Mapa" style={{ padding: 16, overflowX: "auto" }}>
        {map.isPending && <Skel height={220} radius={16} />}
        {data && data.nodes.length === 0 && (
          <p className="faint" style={{ margin: 0, padding: "18px 8px", fontSize: 13 }}>
            Nenhum span no período. As ligações aparecem quando um serviço chama outro com o trace
            propagado (<span className="mono">instrumentFetch</span> ou{" "}
            <span className="mono">traceHeaders</span>) ou consulta o banco com o{" "}
            <span className="mono">pgPlugin</span>.
          </p>
        )}
        {data && data.nodes.length > 0 && (
          <MapGraph nodes={data.nodes} edges={data.edges} period={period} projectId={projectId} />
        )}
      </section>

      {data && data.edges.length > 0 && (
        <section className="card" aria-label="Ligações" style={{ padding: 8, overflowX: "auto" }}>
          <table className="maptable">
            <thead>
              <tr className="cap">
                <th>Origem</th>
                <th>Destino</th>
                <th>Chamadas</th>
                <th>Erros</th>
                <th>Média</th>
                <th>p95</th>
              </tr>
            </thead>
            <tbody>
              {data.edges.map((edge) => (
                <tr key={`${edge.source}>${edge.target}`}>
                  <td>
                    <ServicePill name={edge.source} small />
                  </td>
                  <td>
                    {edge.kind === "database" ? (
                      <span className="mono">{names.get(edge.target)}</span>
                    ) : (
                      <ServicePill name={edge.target} small />
                    )}
                  </td>
                  <td className="num">{formatNumber(edge.calls)}</td>
                  <td
                    className="num"
                    style={edge.errors > 0 ? { color: "var(--red-t)" } : undefined}
                  >
                    {formatNumber(edge.errors)} ({errorRate(edge.errors, edge.calls)})
                  </td>
                  <td className="num">{formatMs(edge.avgMs)} ms</td>
                  <td className="num">{formatMs(edge.p95Ms)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function MapGraph({
  nodes,
  edges,
  period,
  projectId,
}: {
  nodes: Parameters<typeof layoutServiceMap>[0];
  edges: ServiceMapEdge[];
  period: Period;
  projectId: string;
}) {
  const navigate = useNavigate();
  const layout = layoutServiceMap(nodes, edges);
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const maxCalls = Math.max(1, ...edges.map((e) => e.calls));

  return (
    <svg
      role="img"
      aria-label={`Mapa com ${nodes.length} nós e ${edges.length} ligações`}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width={layout.width}
      style={{ display: "block", maxWidth: "100%", height: "auto", margin: "0 auto" }}
    >
      <defs>
        {(["ok", "error"] as const).map((kind) => (
          <marker
            key={kind}
            id={`map-arrow-${kind}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path d="M0 0L10 5L0 10z" fill={kind === "ok" ? "var(--text3)" : "var(--red)"} />
          </marker>
        ))}
      </defs>

      {edges.map((edge) => {
        const from = byId.get(edge.source);
        const to = byId.get(edge.target);
        if (!from || !to) return null;
        const d = edgePath(from, to);
        const color = edge.errors > 0 ? "var(--red)" : "var(--text3)";
        return (
          <g key={`${edge.source}>${edge.target}`}>
            <title>
              {`${from.name} → ${to.name}: ${formatNumber(edge.calls)} chamadas, ${formatNumber(edge.errors)} com erro, média ${formatMs(edge.avgMs)} ms, p95 ${formatMs(edge.p95Ms)} ms`}
            </title>
            <path
              d={d}
              fill="none"
              stroke={color}
              strokeOpacity={0.75}
              strokeWidth={1.5 + (edge.calls / maxCalls) * 4}
              strokeLinecap="round"
              markerEnd={`url(#map-arrow-${edge.errors > 0 ? "error" : "ok"})`}
            />
            <EdgeLabel from={from} to={to} edge={edge} />
          </g>
        );
      })}

      {layout.nodes.map((node) => {
        const isService = node.kind === "service";
        const accent = isService ? serviceColor(node.name) : "var(--purple)";
        const open = isService
          ? () =>
              void navigate(
                `/projects/${projectId}/traces?service=${encodeURIComponent(node.name)}&period=${period}`,
              )
          : undefined;
        return (
          <g
            key={node.id}
            transform={`translate(${node.x} ${node.y})`}
            style={open ? { cursor: "pointer" } : undefined}
            onClick={open}
            onKeyDown={open ? (event) => (event.key === "Enter" ? open() : undefined) : undefined}
            tabIndex={open ? 0 : undefined}
            role={open ? "link" : undefined}
            aria-label={open ? `Traces de ${node.name}` : undefined}
          >
            <rect
              width={NODE_W}
              height={NODE_H}
              rx={16}
              fill="var(--card2)"
              stroke="var(--line2)"
            />
            <rect x={0} y={14} width={4} height={NODE_H - 28} rx={2} fill={accent} />
            <text x={16} y={26} fill="var(--text)" fontSize={13.5} fontWeight={600}>
              {node.name.length > 20 ? `${node.name.slice(0, 19)}…` : node.name}
            </text>
            <text x={16} y={46} fill="var(--text3)" fontSize={11.5}>
              {isService ? "" : "banco · "}
              {formatNumber(node.requests)} {isService ? "req." : "consultas"}
              {node.errors > 0 && (
                <tspan fill="var(--red-t)"> · {formatNumber(node.errors)} erros</tspan>
              )}
              {node.avgMs !== null && node.requests > 0 && ` · ${formatMs(node.avgMs)} ms`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Chamadas e latência média no meio da aresta. */
function EdgeLabel({ from, to, edge }: { from: PlacedNode; to: PlacedNode; edge: ServiceMapEdge }) {
  const x = (from.x + NODE_W + to.x) / 2;
  const y = (from.y + to.y) / 2 + NODE_H / 2 - 8;
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontSize={11}
      fill={edge.errors > 0 ? "var(--red-t)" : "var(--text2)"}
      stroke="var(--card)"
      strokeWidth={4}
      paintOrder="stroke"
    >
      {formatNumber(edge.calls)}× · {formatMs(edge.avgMs)} ms
    </text>
  );
}
