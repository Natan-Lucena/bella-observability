import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Clock } from "./clock.js";
import type { BellaError } from "./diagnostics.js";
import type { Exporter } from "./exporters/exporter.js";
import type { IdGenerator } from "./ids.js";
import type { BellaPlugin } from "./plugin.js";
import type { Processor } from "./processors/processor.js";

/** Nome do arquivo de configuração procurado por padrão no diretório atual. */
export const DEFAULT_CONFIG_FILE = "bella.config.json";

/** Opções de {@link createBella}. Tudo é opcional: o que faltar vem do ambiente ou de padrões. */
export interface BellaOptions {
  /** Nome do serviço. Env: `BELLA_SERVICE`. */
  service?: string;
  /** Versão do serviço. Env: `BELLA_VERSION`. */
  version?: string;
  /** Ambiente. Env: `BELLA_ENVIRONMENT`, depois `NODE_ENV`. Padrão: `"development"`. */
  environment?: string;
  /** API key do projeto no Bella Viewer. Env: `BELLA_API_KEY`. **Nunca** coloque no arquivo JSON. */
  apiKey?: string;
  /** URL do Bella Viewer. Env: `BELLA_ENDPOINT`. */
  endpoint?: string;
  /**
   * Destinos dos eventos. Se informado, substitui os padrões. Se omitido: console fora de
   * produção + Bella Viewer quando houver `apiKey` e `endpoint`.
   */
  exporters?: Exporter[];
  /** Mensagens detalhadas da própria lib. Env: `BELLA_DEBUG=true`. */
  debug?: boolean;
  /** Recebe os erros internos da lib (que nunca são lançados para a aplicação). */
  onError?: (error: BellaError) => void;
  /** Arquivo de configuração. `false` desliga. Padrão: `bella.config.json`, se existir. */
  configFile?: string | false;
  /** Registra esta instância como global (usada pelos decorators). Padrão: `true`. */
  global?: boolean;
  /** Transformações aplicadas, em ordem, a todo evento antes dos exporters. */
  processors?: Processor[];
  /** Plugins aplicados na criação (equivale a chamar `bella.use()` para cada um). */
  plugins?: BellaPlugin[];
  /** Identificação da máquina no `resource`. Padrão: `os.hostname()`. `false` omite. */
  host?: string | false;
  /** Intervalo de envio das métricas agregadas, em ms. `0` envia só no `flush()`. Padrão: 10 000. */
  metricsIntervalMs?: number;
  /**
   * Chama `shutdown()` sozinha quando o Node termina o trabalho (`beforeExit`), para não perder
   * eventos em scripts e workers. Padrão: `true`.
   */
  flushOnExit?: boolean;
  /** Relógio (injeção de dependência, útil em testes). */
  clock?: Clock;
  /** Gerador de IDs (injeção de dependência, útil em testes). */
  idGenerator?: IdGenerator;
  /** Implementação de `fetch` (injeção de dependência, útil em testes). */
  fetch?: typeof globalThis.fetch;
  /** Variáveis de ambiente. Padrão: `process.env`. */
  env?: Record<string, string | undefined>;
  /** Diretório base do arquivo de configuração. Padrão: `process.cwd()`. */
  cwd?: string;
}

/** Configuração final, depois de juntar opções, ambiente, arquivo e padrões. */
export interface ResolvedConfig {
  service: string;
  version: string | undefined;
  environment: string;
  apiKey: string | undefined;
  endpoint: string | undefined;
  debug: boolean;
}

/** Campos aceitos no `bella.config.json`. */
interface FileConfig {
  service?: string;
  version?: string;
  environment?: string;
  endpoint?: string;
  debug?: boolean;
}

/** Resultado de {@link resolveConfig}: a configuração e os avisos para o usuário. */
export interface ConfigResolution {
  config: ResolvedConfig;
  warnings: string[];
}

/** Dependências de I/O de {@link resolveConfig}, substituíveis em testes. */
export interface ConfigIo {
  readFile?: (path: string) => string;
}

const FILE_KEYS = new Set(["service", "version", "environment", "endpoint", "debug"]);

/**
 * Junta as fontes de configuração. Prioridade: **opções > variáveis `BELLA_*` > arquivo > padrões**
 * (decisão Q18). Nunca lança: problemas viram avisos.
 */
export function resolveConfig(options: BellaOptions, io: ConfigIo = {}): ConfigResolution {
  const warnings: string[] = [];
  const env = options.env ?? process.env;
  const file = readConfigFile(options, io, warnings);

  const pick = (key: keyof FileConfig, envName: string): string | undefined =>
    nonEmpty(options[key] as string | undefined) ??
    nonEmpty(env[envName]) ??
    nonEmpty(file[key] as string | undefined);

  let service = pick("service", "BELLA_SERVICE");
  if (!service) {
    warnings.push(
      'nenhum nome de serviço configurado (opção "service" ou BELLA_SERVICE); usando "unknown-service"',
    );
    service = "unknown-service";
  }

  let endpoint = pick("endpoint", "BELLA_ENDPOINT");
  if (endpoint && !isHttpUrl(endpoint)) {
    warnings.push(`endpoint inválido ("${endpoint}"); o envio ao Bella Viewer foi desligado`);
    endpoint = undefined;
  }

  const envDebug = env.BELLA_DEBUG;
  const debug =
    options.debug ??
    (envDebug !== undefined ? ["1", "true", "yes"].includes(envDebug.toLowerCase()) : undefined) ??
    file.debug ??
    false;

  return {
    config: {
      service,
      version: pick("version", "BELLA_VERSION"),
      environment:
        nonEmpty(options.environment) ??
        nonEmpty(env.BELLA_ENVIRONMENT) ??
        nonEmpty(file.environment) ??
        nonEmpty(env.NODE_ENV) ??
        "development",
      apiKey: nonEmpty(options.apiKey) ?? nonEmpty(env.BELLA_API_KEY),
      endpoint,
      debug,
    },
    warnings,
  };
}

function readConfigFile(options: BellaOptions, io: ConfigIo, warnings: string[]): FileConfig {
  if (options.configFile === false) return {};

  const explicit = options.configFile !== undefined;
  const path = resolve(options.cwd ?? process.cwd(), options.configFile ?? DEFAULT_CONFIG_FILE);
  const readFile = io.readFile ?? ((p: string) => readFileSync(p, "utf8"));

  let raw: string;
  try {
    raw = readFile(path);
  } catch {
    if (explicit) warnings.push(`arquivo de configuração não encontrado: ${path}`);
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    warnings.push(`arquivo de configuração com JSON inválido: ${path}`);
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    warnings.push(`arquivo de configuração deve conter um objeto JSON: ${path}`);
    return {};
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (key === "apiKey") {
      warnings.push(
        `"apiKey" foi ignorada em ${path}: segredos não devem ir para arquivos versionados; use BELLA_API_KEY`,
      );
    } else if (!FILE_KEYS.has(key)) {
      warnings.push(`chave desconhecida "${key}" ignorada em ${path}`);
    } else if (key === "debug" ? typeof value !== "boolean" : typeof value !== "string") {
      warnings.push(`valor inválido para "${key}" em ${path}; ignorado`);
    } else {
      result[key] = value;
    }
  }
  return result as FileConfig;
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
