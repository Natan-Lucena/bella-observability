import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { Attributes, LogLevel } from "../api/types";
import { serviceColor } from "../lib/services";
import { IconCheck, IconCopy } from "./icons";

/** A Bella em pixel art, num azulejo azul-claro (decorativa, ou com texto alternativo). */
export function Logo({ size = 30, alt = "" }: { size?: number; alt?: string }) {
  return (
    <span className="logo-tile" style={{ width: size, height: size, borderRadius: size * 0.3 }}>
      <img
        src="/bella.png"
        alt={alt}
        aria-hidden={alt ? undefined : true}
        style={{ width: size * 0.86, height: size * 0.86 }}
      />
    </span>
  );
}

/** Indicador "ao vivo": ponto verde pulsando. */
export function Live({ text = "Atualizando a cada 5 s" }: { text?: string | undefined }) {
  return (
    <span className="live">
      <i />
      {text}
    </span>
  );
}

/** Segmented control no estilo Apple. */
export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={option.value === value ? "on" : ""}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function LevelPill({ level, className = "" }: { level: LogLevel; className?: string }) {
  return <span className={`pill lv-${level} ${className}`}>{level}</span>;
}

export function StatusPill({
  status,
  dot = true,
}: {
  status: "ok" | "error" | "unset";
  dot?: boolean;
}) {
  return (
    <span className={`pill st-${status}`}>
      {dot && <span className="dot" />}
      {status}
    </span>
  );
}

export function ServicePill({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span
      className="svc"
      style={small ? { height: 18, fontSize: 11, padding: "0 7px" } : undefined}
    >
      <span className="dot" style={{ background: serviceColor(name) }} />
      {name}
    </span>
  );
}

/** Atributo em chip cinza: `pedidoId=42`. */
export function AttrChips({
  attributes,
  max = 2,
}: {
  attributes: Attributes | null;
  max?: number;
}) {
  const entries = Object.entries(attributes ?? {})
    .filter(([key]) => !key.endsWith(".stack"))
    .slice(0, max);
  return (
    <>
      {entries.map(([key, value]) => (
        <span key={key} className="chip">
          {key}=<b>{String(value)}</b>
        </span>
      ))}
    </>
  );
}

/** Lista chave/valor com cores por tipo (texto laranja, número azul). */
export function KeyValues({ attributes }: { attributes: Attributes | null }) {
  const entries = Object.entries(attributes ?? {}).filter(([key]) => !key.endsWith(".stack"));
  if (entries.length === 0)
    return (
      <span className="faint" style={{ fontSize: 13 }}>
        Sem atributos.
      </span>
    );
  return (
    <div className="kv">
      {entries.map(([key, value]) => (
        <KeyValueRow key={key} name={key} value={value} />
      ))}
    </div>
  );
}

function KeyValueRow({ name, value }: { name: string; value: Attributes[string] }) {
  const cls = typeof value === "string" ? "vs" : typeof value === "number" ? "vn" : "v";
  return (
    <>
      <span className="k">{name}</span>
      <span className={cls}>{typeof value === "string" ? `"${value}"` : String(value)}</span>
    </>
  );
}

/** Stack trace formatado: primeira linha em vermelho, linhas `at ...` indentadas. */
export function StackTrace({ stack, small = false }: { stack: string; small?: boolean }) {
  const [first, ...frames] = stack.split("\n");
  return (
    <div
      className="code"
      style={{
        whiteSpace: "normal",
        display: "flex",
        flexDirection: "column",
        gap: 2,
        fontSize: small ? 11.5 : 12,
        lineHeight: 1.6,
        ...(small && { padding: "10px 12px" }),
      }}
    >
      <span style={{ color: "#FF6961", fontWeight: 500 }}>{first}</span>
      {frames.map((frame, i) => {
        const text = frame.trim().replace(/^at\s+/, "");
        const app = !/node_modules|node:internal/.test(text);
        return (
          <span
            key={i}
            style={{
              paddingLeft: 16,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            <span style={{ color: "#8A97A3" }}>at</span>{" "}
            <span style={{ color: app ? "#67E2FF" : "#8A97A3" }}>{text}</span>
          </span>
        );
      })}
    </div>
  );
}

/** Botão de copiar com retorno "Copiado!". */
export function CopyButton({
  value,
  label = "Copiar",
  iconOnly = false,
}: {
  value: string;
  label?: string;
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // sem permissão de área de transferência: o usuário seleciona e copia à mão
    }
  };

  if (iconOnly) {
    return (
      <button
        type="button"
        className="icon-btn"
        aria-label={copied ? "Copiado" : label}
        onClick={copy}
        style={{ width: 26, height: 26 }}
      >
        {copied ? (
          <IconCheck size={14} style={{ color: "var(--green-t)" }} />
        ) : (
          <IconCopy size={14} />
        )}
      </button>
    );
  }
  if (copied) {
    return (
      <span
        role="status"
        className="btn"
        style={{
          height: 40,
          background: "color-mix(in srgb, var(--green) 18%, transparent)",
          color: "var(--green-t)",
          cursor: "default",
        }}
      >
        <IconCheck size={15} />
        Copiado!
      </span>
    );
  }
  return (
    <button type="button" className="btn btn-secondary" onClick={copy} style={{ height: 40 }}>
      <IconCopy size={15} />
      {label}
    </button>
  );
}

/** Bloco de skeleton com shimmer. */
export function Skel({
  width = "100%",
  height = 12,
  radius,
}: {
  width?: number | string;
  height?: number;
  radius?: number;
}) {
  return (
    <span
      className="skel"
      style={{ width, height, ...(radius !== undefined && { borderRadius: radius }) }}
    />
  );
}

/** Diálogo modal com fundo escurecido e vidro (sheet no estilo macOS). Esc fecha. */
export function Dialog({
  children,
  onClose,
  labelledBy,
  maxWidth = 500,
  role = "dialog",
}: {
  children: ReactNode;
  onClose: () => void;
  labelledBy: string;
  maxWidth?: number;
  role?: "dialog" | "alertdialog";
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Portal no <body>: um ancestral com backdrop-filter (a sidebar de vidro) prenderia o
  // position: fixed do scrim à área dele, em vez da janela.
  return createPortal(
    <div
      className="scrim"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        WebkitBackdropFilter: "blur(4px)",
        backdropFilter: "blur(4px)",
      }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="glass"
        style={{
          width: "100%",
          maxWidth,
          maxHeight: "calc(100vh - 48px)",
          overflowY: "auto",
          borderRadius: 28,
          background: "var(--glass-strong)",
          boxShadow: "var(--shadow)",
          padding: 28,
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        {children}
      </section>
    </div>,
    document.body,
  );
}

/** Alerta de confirmação no estilo Apple (com a Bella e um selo vermelho). */
export function ConfirmAlert({
  title,
  text,
  action,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  text: string;
  action: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog onClose={onCancel} labelledBy="alert-title" maxWidth={320} role="alertdialog">
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          textAlign: "center",
        }}
      >
        <span style={{ position: "relative" }}>
          <Logo size={60} />
          <span
            style={{
              position: "absolute",
              right: -6,
              bottom: -6,
              width: 26,
              height: 26,
              borderRadius: "50%",
              background: "var(--red)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 0 3px var(--card)",
              fontWeight: 700,
            }}
            aria-hidden="true"
          >
            !
          </span>
        </span>
        <h2 id="alert-title" style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 700 }}>
          {title}
        </h2>
        <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.45 }}>
          {text}
        </p>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 8,
            width: "100%",
            marginTop: 8,
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            style={{ height: 36 }}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={onConfirm}
            disabled={busy}
            style={{ height: 36 }}
          >
            {busy && <span className="spin" aria-hidden="true" />}
            {action}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Cabeçalho padrão das telas: título grande, subtítulo e ações à direita. */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 16,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h1 className="t1 disp">{title}</h1>
        {subtitle && (
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            {subtitle}
          </div>
        )}
      </div>
      {children}
    </header>
  );
}

/** Mensagem de erro de carregamento, com nova tentativa. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="card"
      style={{ padding: 20, display: "flex", alignItems: "center", gap: 12, color: "var(--red-t)" }}
    >
      <span style={{ flex: 1, fontSize: 13.5 }}>Não foi possível carregar: {message}</span>
      {onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Tentar de novo
        </button>
      )}
    </div>
  );
}
