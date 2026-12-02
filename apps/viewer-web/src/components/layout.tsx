import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useNavigate, useParams } from "react-router-dom";

import { useProjects } from "../api/hooks";
import type { Project } from "../api/types";
import { useAuth } from "../auth";
import { useTheme } from "../lib/theme";
import {
  IconBars,
  IconCheck,
  IconGear,
  IconGrid,
  IconList,
  IconMoon,
  IconPlus,
  IconSun,
  IconMap,
  IconTraces,
  IconUpDown,
} from "./icons";
import { Logo } from "./ui";
import { NewProjectDialog } from "./NewProjectDialog";

const GRADIENTS = [
  "linear-gradient(180deg, #3D9BFF, #0A6CE0)",
  "linear-gradient(180deg, #3DDC84, #1FA855)",
  "linear-gradient(180deg, #B78CFF, #8752E0)",
  "linear-gradient(180deg, #FFB35C, #F07D1A)",
  "linear-gradient(180deg, #FF7AA8, #E0457B)",
];

/** Quadradinho colorido com a inicial do projeto. */
export function ProjectBadge({
  project,
  size = 22,
}: {
  project: Pick<Project, "id" | "name">;
  size?: number;
}) {
  let hash = 0;
  for (const char of project.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        background: GRADIENTS[hash % GRADIENTS.length],
        color: "#fff",
        fontSize: size * 0.5,
        fontWeight: 700,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flex: "none",
      }}
    >
      {project.name.charAt(0).toUpperCase()}
    </span>
  );
}

const NAV = [
  { to: "", label: "Painel", icon: IconGrid, end: true },
  { to: "logs", label: "Logs", icon: IconList, end: false },
  { to: "traces", label: "Traces", icon: IconTraces, end: false },
  { to: "map", label: "Mapa", icon: IconMap, end: false },
  { to: "metrics", label: "Métricas", icon: IconBars, end: false },
  { to: "settings", label: "Configurações", icon: IconGear, end: false },
];

/** Pop-over de projetos (V08): troca de projeto, todos os projetos e novo projeto. */
function ProjectSwitcher({ current }: { current: Project | undefined }) {
  const { data: projects = [] } = useProjects();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={ref}
      style={{ position: "relative", display: "flex", flexDirection: "column", gap: 6 }}
    >
      <span className="cap" style={{ padding: "0 8px" }}>
        Projeto
      </span>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          height: 40,
          padding: "0 10px",
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "var(--fill2)",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        {current ? <ProjectBadge project={current} /> : null}
        <span
          style={{
            flex: 1,
            fontSize: 13.5,
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {current?.name ?? "Escolher projeto"}
        </span>
        <IconUpDown size={14} style={{ color: "var(--text3)" }} />
      </button>

      {open && (
        <div
          role="menu"
          className="glass"
          style={{
            position: "absolute",
            zIndex: 20,
            left: 0,
            top: 70,
            width: 260,
            padding: 6,
            borderRadius: 14,
            background: "var(--glass-strong)",
            boxShadow: "var(--shadow)",
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <span className="cap" style={{ padding: "6px 10px 4px" }}>
            Seus projetos
          </span>
          {projects.map((project) => (
            <Link
              key={project.id}
              role="menuitem"
              className="nav"
              to={`/projects/${project.id}`}
              onClick={() => setOpen(false)}
              style={{ height: 34 }}
            >
              <ProjectBadge project={project} size={20} />
              <span
                style={{
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {project.name}
              </span>
              {project.id === current?.id && <IconCheck size={14} />}
            </Link>
          ))}
          <hr className="sep" style={{ margin: "4px 6px" }} />
          <Link
            role="menuitem"
            className="nav"
            to="/projects"
            onClick={() => setOpen(false)}
            style={{ height: 34 }}
          >
            Todos os projetos
          </Link>
          <button
            type="button"
            role="menuitem"
            className="nav"
            style={{ height: 34, color: "var(--accent-t)" }}
            onClick={() => {
              setOpen(false);
              setCreating(true);
            }}
          >
            <IconPlus size={16} />
            Novo projeto
          </button>
        </div>
      )}
      {creating && (
        <NewProjectDialog
          onClose={() => setCreating(false)}
          onDone={(project) => {
            setCreating(false);
            navigate(`/projects/${project.id}`);
          }}
        />
      )}
    </div>
  );
}

/** Barra lateral translúcida (estilo Finder). No celular, vira a tab bar inferior. */
function Sidebar({ project }: { project: Project | undefined }) {
  const { user, logout } = useAuth();
  const [theme, toggleTheme] = useTheme();

  return (
    <nav
      aria-label="Navegação do projeto"
      className="sidebar"
      style={{
        position: "sticky",
        top: 0,
        height: "100vh",
        width: 240,
        flex: "none",
        display: "flex",
        flexDirection: "column",
        gap: 18,
        padding: "18px 12px 14px",
        background: "var(--sb)",
        WebkitBackdropFilter: "blur(30px) saturate(180%)",
        backdropFilter: "blur(30px) saturate(180%)",
        borderRight: "1px solid var(--line)",
      }}
    >
      <Link
        to="/projects"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "0 6px",
          color: "inherit",
          textDecoration: "none",
        }}
      >
        <Logo size={30} />
        <span className="disp" style={{ fontSize: 15, fontWeight: 700 }}>
          Bella Viewer
        </span>
      </Link>

      <ProjectSwitcher current={project} />

      {project && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={label}
              to={`/projects/${project.id}${to ? `/${to}` : ""}`}
              end={end}
              className={({ isActive }) => `nav ${isActive ? "on" : ""}`}
            >
              <Icon />
              {label}
            </NavLink>
          ))}
        </div>
      )}

      <div
        style={{
          marginTop: "auto",
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 8px 0",
          borderTop: "1px solid var(--line)",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 30,
            height: 30,
            borderRadius: "50%",
            background: "linear-gradient(180deg, #8E8E93, #636366)",
            color: "#fff",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flex: "none",
          }}
        >
          {user?.email.charAt(0).toUpperCase()}
        </span>
        <span
          className="muted"
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 12.5,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {user?.email}
        </span>
        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
        >
          {theme === "dark" ? <IconSun size={16} /> : <IconMoon size={16} />}
        </button>
        <button
          type="button"
          className="btn btn-plain"
          style={{ height: 28, fontSize: 12.5 }}
          onClick={logout}
        >
          Sair
        </button>
      </div>
    </nav>
  );
}

/** Tab bar inferior do celular (prancheta "Celular" do design). */
function TabBar({ project }: { project: Project }) {
  return (
    <nav
      aria-label="Navegação do projeto"
      className="tabbar glass"
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 30,
        borderWidth: "1px 0 0",
        background: "var(--glass-strong)",
      }}
    >
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={label}
          to={`/projects/${project.id}${to ? `/${to}` : ""}`}
          end={end}
          className={({ isActive }) => `tab ${isActive ? "on" : ""}`}
        >
          <Icon size={22} />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Esqueleto das telas autenticadas: barra lateral + conteúdo. */
export function AppShell() {
  const { projectId } = useParams();
  const { data: projects } = useProjects();
  const project = projects?.find((p) => p.id === projectId);
  const navigate = useNavigate();

  // Projeto inexistente (apagado, ou de outro usuário): volta para a lista.
  useEffect(() => {
    if (projectId && projects && !project) navigate("/projects", { replace: true });
  }, [projectId, projects, project, navigate]);

  return (
    <div style={{ minHeight: "100vh", display: "flex", background: "var(--bg)" }}>
      <div className="sidebar-wrap">
        <Sidebar project={project} />
      </div>
      <main className="app-main" style={{ flex: 1, minWidth: 0 }}>
        <Outlet context={{ project }} />
      </main>
      {project && (
        <div className="tabbar-wrap">
          <TabBar project={project} />
        </div>
      )}
    </div>
  );
}
