import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  PORT: z.coerce.number().int().positive().default(3333),
  /** Segredo dos JWT do painel. Gere com: node -e "console.log(crypto.randomBytes(32).toString('hex'))" */
  JWT_SECRET: z.string().min(32, "JWT_SECRET precisa ter pelo menos 32 caracteres"),
  /** Segredo da Vercel Cron (rota de limpeza). Opcional em desenvolvimento. */
  CRON_SECRET: z.string().min(16).optional(),
  /** Requisições de ingestão por minuto, por projeto. */
  INGEST_RATE_LIMIT: z.coerce.number().int().positive().optional(),
});

/** Variáveis de ambiente da API. */
export type Env = z.infer<typeof EnvSchema>;

/** Lê e valida as variáveis de ambiente; falha com uma mensagem clara se faltar algo. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`variáveis de ambiente inválidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
