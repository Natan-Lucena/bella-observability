import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useProjects, useSummary } from "../api/hooks";
import type { Project } from "../api/types";
import { IconChevronRight, IconPlus } from "../components/icons";
import { ProjectBadge } from "../components/layout";
import { NewProjectDialog } from "../components/NewProjectDialog";
import { LoadError, Logo, PageHeader, Skel } from "../components/ui";
import { formatDate, formatNumber } from "../lib/format";

/** Tela 2: Meus projetos (lista em cards, ou estado vazio com a Bella). */
export function ProjectsPage() {
  const projects = useProjects();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const list = projects.data ?? [];
  const empty = projects.isSuccess && list.length === 0;

  return (
    <div
      className="page"
      style={{ minHeight: "100vh", display: "flex", flexDirection: "column", gap: 28 }}
    >
      <PageHeader
        title="Meus projetos"
        subtitle={
          <p className="sub">
            {empty
              ? "Você ainda não tem projetos."
              : `${list.length} ${list.length === 1 ? "projeto" : "projetos"} · resumo das últimas 24 h`}
          </p>
        }
      >
        {!empty && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <IconPlus size={15} />
            Novo projeto
          </button>
        )}
      </PageHeader>

      {projects.isError && (
        <LoadError message={projects.error.message} onRetry={() => void projects.refetch()} />
      )}

      {projects.isPending && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
            gap: 20,
          }}
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="card"
              style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}
            >
              <Skel width="50%" height={18} />
              <Skel height={52} />
              <Skel width="80%" />
            </div>
          ))}
        </div>
      )}

      {list.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
            gap: 20,
          }}
        >
          {list.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}

      {empty && (
        <section
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 18,
            padding: "60px 20px",
          }}
        >
          <Spots />
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 380 }}>
            <h2 className="disp" style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
              Nenhum projeto ainda
            </h2>
            <p className="sub">Crie um projeto para gerar sua API key e começar a enviar dados.</p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => setCreating(true)}
          >
            Criar primeiro projeto
          </button>
        </section>
      )}

      {creating && (
        <NewProjectDialog
          onClose={() => setCreating(false)}
          onDone={(project) => navigate(`/projects/${project.id}`)}
        />
      )}
    </div>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const summary = useSummary(project.id, "24h");
  const data = summary.data;

  return (
    <Link
      className="card hov"
      to={`/projects/${project.id}`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 18,
        padding: 20,
        color: "inherit",
        textDecoration: "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <ProjectBadge project={project} size={40} />
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          <span
            style={{
              fontSize: 16,
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {project.name}
          </span>
          <span className="faint" style={{ fontSize: 12.5 }}>
            Criado em {formatDate(project.createdAt)}
            {project.role === "viewer" && " · compartilhado com você"}
          </span>
        </div>
        <IconChevronRight size={16} style={{ color: "var(--text3)" }} />
      </div>

      {data ? <Sparkline values={data.logSeries} /> : <Skel height={52} />}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 8,
          paddingTop: 14,
          borderTop: "1px solid var(--line)",
        }}
      >
        <Stat label="Logs" value={data?.logs} />
        <Stat label="Erros" value={data?.errors} danger={!!data?.errors} />
        <Stat label="Traces" value={data?.traces} />
      </div>
      <span className="faint" style={{ fontSize: 12, marginTop: -8 }}>
        Últimas 24 h
      </span>
    </Link>
  );
}

function Stat({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: number | undefined;
  danger?: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span className="cap">{label}</span>
      <span
        className="num"
        style={{ fontSize: 17, fontWeight: 600, color: danger ? "var(--red-t)" : "var(--text)" }}
      >
        {value === undefined ? "–" : formatNumber(value)}
      </span>
    </div>
  );
}

/** Volume de logs nas últimas 24 h, como no design. */
function Sparkline({ values }: { values: number[] }) {
  const W = 280;
  const H = 52;
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => [
    (i / Math.max(1, values.length - 1)) * W,
    H - 4 - (v / max) * (H - 10),
  ]);
  const line = points
    .map(([x, y], i) => `${i ? "L" : "M"}${x!.toFixed(1)} ${y!.toFixed(1)}`)
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      style={{ width: "100%", height: H, display: "block" }}
      role="img"
      aria-label="Volume de logs nas últimas 24 h"
    >
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="var(--accent)" fillOpacity={0.12} />
      <path
        d={line}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Estado vazio: a Bella com manchinhas de dálmata em volta. */
function Spots() {
  const spot = (style: React.CSSProperties) => (
    <span
      style={{ position: "absolute", background: "var(--text)", ...style }}
      aria-hidden="true"
    />
  );
  return (
    <div style={{ position: "relative", width: 168, height: 168 }}>
      {spot({
        left: 4,
        top: 22,
        width: 14,
        height: 11,
        borderRadius: "55% 45% 60% 40%",
        opacity: 0.1,
      })}
      {spot({
        right: 2,
        top: 46,
        width: 10,
        height: 9,
        borderRadius: "45% 55% 40% 60%",
        opacity: 0.12,
      })}
      {spot({
        left: 18,
        bottom: 10,
        width: 9,
        height: 8,
        borderRadius: "50% 40% 55% 45%",
        opacity: 0.09,
      })}
      {spot({
        right: 22,
        bottom: 2,
        width: 13,
        height: 10,
        borderRadius: "40% 60% 45% 55%",
        opacity: 0.1,
      })}
      <span
        style={{
          position: "absolute",
          inset: 20,
          borderRadius: "50%",
          overflow: "hidden",
          boxShadow: "0 10px 40px color-mix(in srgb, var(--accent) 25%, transparent)",
          display: "flex",
        }}
      >
        <Logo size={128} alt="Bella, a dálmata, esperando o primeiro projeto" />
      </span>
    </div>
  );
}
