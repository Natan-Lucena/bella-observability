import { type FormEvent, useState } from "react";

import { ApiError } from "../api/client";
import { useCreateKey, useCreateProject } from "../api/hooks";
import type { NewApiKey, Project } from "../api/types";
import { IconCheck, IconWarning } from "./icons";
import { CopyButton, Dialog, Seg } from "./ui";

/** Endereço do Viewer que a lib deve usar: o próprio site (o rewrite da Vercel leva `/v1` à API). */
const ENDPOINT = window.location.origin;

/** Exemplo de configuração da lib, em duas abas: variáveis de ambiente e código. */
export function LibSnippet({ apiKey }: { apiKey: string }) {
  const [tab, setTab] = useState<"env" | "code">("env");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <span className="lbl">Configure a lib</span>
        <Seg
          label="Formato do exemplo"
          value={tab}
          onChange={setTab}
          options={[
            { value: "env", label: "Variáveis de ambiente" },
            { value: "code", label: "Código" },
          ]}
        />
      </div>
      {tab === "env" ? <EnvSnippet apiKey={apiKey} /> : <CodeSnippet />}
    </div>
  );
}

export function EnvSnippet({ apiKey, comment }: { apiKey: string; comment?: string }) {
  return (
    <pre className="code">
      {!comment && <span className="c"># .env{"\n"}</span>}
      <span className="v">BELLA_API_KEY</span>=<span className="s">{apiKey}</span>
      {comment && <span className="c">{`  # ${comment}`}</span>}
      {"\n"}
      <span className="v">BELLA_ENDPOINT</span>=<span className="s">{ENDPOINT}</span>
    </pre>
  );
}

export function CodeSnippet() {
  return (
    <pre className="code">
      <span className="k">import</span> {"{ "}
      <span className="f">createBella</span>
      {" } "}
      <span className="k">from</span> <span className="s">"@bella-observability/core"</span>;
      {"\n\n"}
      <span className="k">const</span> <span className="v">bella</span> ={" "}
      <span className="f">createBella</span>
      {"({ service: "}
      <span className="s">"minha-api"</span>
      {" });\n"}
      <span className="v">bella</span>.logger.<span className="f">info</span>(
      <span className="s">"olá, Bella!"</span>);
    </pre>
  );
}

/** Passo "key gerada": aviso, key com botão de copiar e o exemplo de configuração. */
export function ApiKeyReveal({
  title,
  subtitle,
  apiKey,
  onDone,
}: {
  title: string;
  subtitle: React.ReactNode;
  apiKey: NewApiKey;
  onDone: () => void;
}) {
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            background: "color-mix(in srgb, var(--green) 18%, transparent)",
            color: "var(--green-t)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flex: "none",
          }}
        >
          <IconCheck size={22} />
        </span>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <h2
            id="dialog-title"
            className="disp"
            style={{ margin: 0, fontSize: 22, fontWeight: 700 }}
          >
            {title}
          </h2>
          <p className="sub">{subtitle}</p>
        </div>
      </div>

      <div
        role="note"
        style={{
          display: "flex",
          gap: 10,
          alignItems: "flex-start",
          padding: "12px 14px",
          borderRadius: 14,
          background: "color-mix(in srgb, var(--orange) 14%, transparent)",
          border: "1px solid color-mix(in srgb, var(--orange) 30%, transparent)",
          color: "var(--orange-t)",
          fontSize: 13.5,
          fontWeight: 500,
        }}
      >
        <IconWarning size={18} style={{ flex: "none", marginTop: 1 }} />
        <span>Copie sua API key agora. Por segurança, ela não será exibida novamente.</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <label className="lbl" htmlFor="api-key">
          API key
        </label>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            id="api-key"
            className="field mono"
            type="text"
            readOnly
            value={apiKey.key}
            onFocus={(event) => event.target.select()}
            style={{ fontSize: 13, flex: 1, minWidth: 0 }}
          />
          <CopyButton value={apiKey.key} />
        </div>
      </div>

      <LibSnippet apiKey={apiKey.key} />

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          type="button"
          className="btn btn-primary"
          style={{ minWidth: 120 }}
          onClick={onDone}
        >
          Concluir
        </button>
      </div>
    </>
  );
}

/** Modal de novo projeto: passo 1 (nome) e passo 2 (key gerada, exibida uma única vez). */
export function NewProjectDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (project: Project) => void;
}) {
  const create = useCreateProject();
  const [name, setName] = useState("");
  const [created, setCreated] = useState<{ project: Project; apiKey: NewApiKey } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setCreated(await create.mutateAsync(name.trim()));
  };

  return (
    <Dialog
      onClose={created ? () => onDone(created.project) : onClose}
      labelledBy="dialog-title"
      maxWidth={created ? 600 : 500}
    >
      {created ? (
        <ApiKeyReveal
          title="Projeto criado"
          subtitle={
            <>
              <span className="mono" style={{ fontSize: 13, color: "var(--text)" }}>
                {created.project.name}
              </span>{" "}
              está pronto para receber dados.
            </>
          }
          apiKey={created.apiKey}
          onDone={() => onDone(created.project)}
        />
      ) : (
        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h2
              id="dialog-title"
              className="disp"
              style={{ margin: 0, fontSize: 22, fontWeight: 700 }}
            >
              Novo projeto
            </h2>
            <p className="sub">
              Cada projeto tem a sua API key e guarda os logs, traces e métricas de uma aplicação.
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label className="lbl" htmlFor="project-name">
              Nome do projeto
            </label>
            <input
              id="project-name"
              className="field"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="ex.: minha-api"
              maxLength={100}
              autoFocus
              required
            />
            {create.error && (
              <span role="alert" style={{ fontSize: 12.5, color: "var(--red-t)" }}>
                {create.error instanceof ApiError
                  ? create.error.message
                  : "Não foi possível criar o projeto."}
              </span>
            )}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!name.trim() || create.isPending}
            >
              {create.isPending && <span className="spin" aria-hidden="true" />}
              Criar projeto
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** Gera uma nova key para um projeto existente e a exibe uma única vez. */
export function NewKeyDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const create = useCreateKey(projectId);
  const [key, setKey] = useState<NewApiKey | null>(null);
  const generate = async () => setKey(await create.mutateAsync());

  return (
    <Dialog onClose={onClose} labelledBy="dialog-title" maxWidth={key ? 600 : 460}>
      {key ? (
        <ApiKeyReveal
          title="Nova key gerada"
          subtitle="Use-a no lugar da anterior ou em outro serviço."
          apiKey={key}
          onDone={onClose}
        />
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h2
              id="dialog-title"
              className="disp"
              style={{ margin: 0, fontSize: 22, fontWeight: 700 }}
            >
              Gerar nova key
            </h2>
            <p className="sub">
              As keys existentes continuam funcionando. Uma key por serviço facilita revogar só o
              que precisar.
            </p>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={generate}
              disabled={create.isPending}
            >
              {create.isPending && <span className="spin" aria-hidden="true" />}
              Gerar key
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
