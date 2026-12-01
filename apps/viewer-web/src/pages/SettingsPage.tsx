import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useDeleteProject, useKeys, useRenameProject, useRevokeKey } from "../api/hooks";
import type { ApiKeyInfo } from "../api/types";
import { IconKey, IconPlus } from "../components/icons";
import { CodeSnippet, EnvSnippet, NewKeyDialog } from "../components/NewProjectDialog";
import { ConfirmAlert, PageHeader, Skel } from "../components/ui";
import { formatDate } from "../lib/format";
import { useProject } from "./project";

/** Tela 9: Configurações do projeto, em grupos no estilo do app Ajustes. */
export function SettingsPage() {
  const { projectId, project } = useProject();
  const navigate = useNavigate();
  const keys = useKeys(projectId);
  const rename = useRenameProject(projectId);
  const revoke = useRevokeKey(projectId);
  const remove = useDeleteProject(projectId);

  // null = sem edição: mostra o nome atual do projeto.
  const [draft, setName] = useState<string | null>(null);
  const name = draft ?? project?.name ?? "";
  const [saved, setSaved] = useState(false);
  const [newKey, setNewKey] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<ApiKeyInfo | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    await rename.mutateAsync(name.trim());
    setName(null);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const firstActive = keys.data?.find((k) => !k.revokedAt);

  return (
    <div className="page">
      <div style={{ maxWidth: 760, display: "flex", flexDirection: "column", gap: 30 }}>
        <PageHeader title="Configurações" subtitle={<p className="sub">{project?.name}</p>} />

        <Group
          id="g-proj"
          title="Projeto"
          hint="O nome aparece no seletor de projetos e não muda a API key."
        >
          <form className="group-row" style={{ flexWrap: "wrap" }} onSubmit={save}>
            <label htmlFor="cfg-nome" style={{ fontSize: 14, fontWeight: 500, width: 140 }}>
              Nome
            </label>
            <input
              id="cfg-nome"
              className="field"
              type="text"
              value={name}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
              style={{ flex: "1 1 220px", width: "auto" }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!name.trim() || name.trim() === project?.name || rename.isPending}
            >
              {saved ? "Salvo" : "Salvar"}
            </button>
          </form>
        </Group>

        <Group
          id="g-keys"
          title="API keys"
          hint="Só o prefixo fica visível. A key completa aparece uma única vez, quando é gerada."
        >
          {keys.isPending && (
            <div className="group-row">
              <Skel width="60%" height={16} />
            </div>
          )}
          {keys.data?.map((key) => (
            <div key={key.id} className="group-row" style={{ flexWrap: "wrap" }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: "var(--fill2)",
                  color: "var(--text2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flex: "none",
                }}
              >
                <IconKey size={17} />
              </span>
              <div
                style={{ flex: 1, minWidth: 160, display: "flex", flexDirection: "column", gap: 2 }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 13.5,
                    fontWeight: 500,
                    color: key.revokedAt ? "var(--text3)" : "var(--text)",
                  }}
                >
                  {key.prefix}…
                </span>
                <span className="faint" style={{ fontSize: 12.5 }}>
                  Criada em {formatDate(key.createdAt)}
                  {key.revokedAt && ` · revogada em ${formatDate(key.revokedAt)}`}
                </span>
              </div>
              <span className={`pill ${key.revokedAt ? "st-unset" : "st-ok"}`}>
                {key.revokedAt ? "Revogada" : "Ativa"}
              </span>
              {key.revokedAt ? (
                <span style={{ width: 84 }} />
              ) : (
                <button
                  type="button"
                  className="btn btn-danger-soft"
                  onClick={() => setConfirmRevoke(key)}
                >
                  Revogar
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            className="group-row"
            onClick={() => setNewKey(true)}
            style={{
              width: "100%",
              border: 0,
              background: "transparent",
              color: "var(--accent-t)",
              fontSize: 14,
              fontWeight: 500,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <IconPlus size={18} />
            Gerar nova key
          </button>
        </Group>

        <Group id="g-lib" title="Configurar a lib">
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
            <Step title="1. Instale o pacote">
              <pre className="code">
                <span className="f">pnpm</span> add @bella-observability/core
              </pre>
            </Step>
            <Step title="2. Defina as variáveis de ambiente">
              <EnvSnippet
                apiKey={firstActive ? `${firstActive.prefix}…` : "bella_…"}
                comment="a key completa que você copiou"
              />
            </Step>
            <Step title="3. Crie a instância e envie o primeiro log">
              <CodeSnippet />
            </Step>
          </div>
        </Group>

        <section
          aria-labelledby="g-danger"
          style={{ display: "flex", flexDirection: "column", gap: 8 }}
        >
          <h2
            id="g-danger"
            className="cap"
            style={{ margin: 0, padding: "0 16px", fontSize: 13, color: "var(--red-t)" }}
          >
            Zona de perigo
          </h2>
          <div
            className="group"
            style={{ borderColor: "color-mix(in srgb, var(--red) 30%, transparent)" }}
          >
            <div className="group-row" style={{ flexWrap: "wrap", padding: "14px 16px" }}>
              <div
                style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 2 }}
              >
                <span style={{ fontSize: 14, fontWeight: 600 }}>Excluir projeto</span>
                <span className="muted" style={{ fontSize: 13 }}>
                  Apaga o projeto e todos os logs, traces, métricas e API keys. Não dá para
                  desfazer.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmDelete(true)}
              >
                Excluir projeto
              </button>
            </div>
          </div>
        </section>
      </div>

      {newKey && <NewKeyDialog projectId={projectId} onClose={() => setNewKey(false)} />}
      {confirmRevoke && (
        <ConfirmAlert
          title={`Revogar a key ${confirmRevoke.prefix}…?`}
          text="As aplicações que usam essa key vão parar de enviar dados na hora."
          action="Revogar"
          busy={revoke.isPending}
          onCancel={() => setConfirmRevoke(null)}
          onConfirm={async () => {
            await revoke.mutateAsync(confirmRevoke.id);
            setConfirmRevoke(null);
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmAlert
          title={`Excluir “${project?.name ?? ""}”?`}
          text="Todos os logs, traces, métricas e API keys deste projeto serão apagados para sempre. Essa ação não pode ser desfeita."
          action="Excluir"
          busy={remove.isPending}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await remove.mutateAsync();
            navigate("/projects", { replace: true });
          }}
        />
      )}
    </div>
  );
}

function Group({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <h2 id={id} className="cap" style={{ margin: 0, padding: "0 16px", fontSize: 13 }}>
        {title}
      </h2>
      <div className="group">{children}</div>
      {hint && (
        <p className="faint" style={{ margin: 0, padding: "0 16px", fontSize: 12.5 }}>
          {hint}
        </p>
      )}
    </section>
  );
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span className="lbl">{title}</span>
      {children}
    </div>
  );
}
