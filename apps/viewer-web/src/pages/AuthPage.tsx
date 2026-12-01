import { type FormEvent, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { useAuth } from "../auth";
import { IconAlertCircle, IconEye, IconEyeOff, IconWarning } from "../components/icons";
import { Logo } from "../components/ui";

/** Telas 1: Entrar e Criar conta (o mesmo card, em dois modos). */
export function AuthPage({ mode }: { mode: "entrar" | "criar" }) {
  const { user, login, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const criar = mode === "criar";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ banner?: string; email?: string; password?: string }>({});

  if (user) return <Navigate to="/projects" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError({});
    setLoading(true);
    try {
      await (criar ? signup : login)(email, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from ?? "/projects", { replace: true });
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : undefined;
      if (apiError?.code === "conflict") setError({ email: "Já existe uma conta com esse e-mail" });
      else if (apiError?.code === "invalid_credentials")
        setError({ banner: "E-mail ou senha incorretos" });
      else if (apiError?.code === "validation_error" && /senha/.test(apiError.message))
        setError({ password: "A senha precisa ter pelo menos 8 caracteres" });
      else if (apiError?.code === "validation_error")
        setError({ email: "Informe um e-mail válido" });
      else setError({ banner: "Não foi possível conectar ao Viewer. Tente de novo." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 28,
        padding: "48px 20px",
        background:
          "radial-gradient(900px 520px at 50% 18%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 70%), radial-gradient(700px 500px at 85% 90%, color-mix(in srgb, var(--svc-1) 12%, transparent), transparent 70%), var(--bg)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="disp" style={{ fontSize: 15, fontWeight: 600 }}>
          Bella Viewer
        </span>
        <span className="faint" style={{ fontSize: 13 }}>
          · observabilidade para TypeScript
        </span>
      </div>

      <form
        onSubmit={submit}
        noValidate
        className="glass"
        style={{
          width: "100%",
          maxWidth: 420,
          borderRadius: 28,
          padding: "36px 36px 28px",
          background: "var(--glass-strong)",
          boxShadow: "var(--shadow)",
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 14,
            textAlign: "center",
          }}
        >
          <span style={{ boxShadow: "0 6px 20px rgba(10,132,255,.25)", borderRadius: 20 }}>
            <Logo size={72} alt="Bella, a dálmata mascote" />
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <h1 className="disp" style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>
              {criar ? "Criar conta" : "Entrar"}
            </h1>
            <p className="sub">
              {criar ? "Comece a observar suas aplicações em minutos." : "Bem-vinda de volta."}
            </p>
          </div>
        </div>

        {error.banner && (
          <div
            role="alert"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px",
              borderRadius: 12,
              background: "color-mix(in srgb, var(--red) 14%, transparent)",
              color: "var(--red-t)",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            <IconWarning size={16} />
            {error.banner}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label className="lbl" htmlFor="email">
              E-mail
            </label>
            <input
              id="email"
              className={`field ${error.email ? "err" : ""}`}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={!!error.email}
              aria-describedby={error.email ? "email-error" : undefined}
              required
            />
            {error.email && <FieldError id="email-error" text={error.email} />}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label className="lbl" htmlFor="senha">
              Senha
            </label>
            <div style={{ position: "relative" }}>
              <input
                id="senha"
                className={`field ${error.password ? "err" : ""}`}
                type={showPassword ? "text" : "password"}
                autoComplete={criar ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={!!error.password}
                style={{ paddingRight: 44 }}
                required
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                onClick={() => setShowPassword(!showPassword)}
                style={{ position: "absolute", right: 5, top: 5 }}
              >
                {showPassword ? <IconEyeOff /> : <IconEye />}
              </button>
            </div>
            {error.password && <FieldError id="password-error" text={error.password} />}
            {criar && !error.password && (
              <span className="faint" style={{ fontSize: 12.5 }}>
                Mínimo de 8 caracteres
              </span>
            )}
          </div>
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-lg"
          style={{ width: "100%" }}
          disabled={loading}
        >
          {loading && <span className="spin" aria-hidden="true" />}
          {loading ? (criar ? "Criando conta…" : "Entrando…") : criar ? "Criar conta" : "Entrar"}
        </button>

        <p className="muted" style={{ margin: 0, textAlign: "center", fontSize: 13.5 }}>
          {criar ? "Já tem conta?" : "Não tem conta?"}{" "}
          <Link className="lnk" to={criar ? "/login" : "/signup"}>
            {criar ? "Entrar" : "Criar conta"}
          </Link>
        </p>
      </form>

      <p className="faint" style={{ margin: 0, fontSize: 12 }}>
        Logs, traces e métricas da sua aplicação em tempo quase real.
      </p>
    </div>
  );
}

function FieldError({ id, text }: { id: string; text: string }) {
  return (
    <div
      id={id}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12.5,
        color: "var(--red-t)",
      }}
    >
      <IconAlertCircle size={14} />
      {text}
    </div>
  );
}
