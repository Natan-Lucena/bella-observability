/** Erro interno da lib, entregue ao `onError` do usuário. */
export class BellaError extends Error {
  /** Onde o erro aconteceu (ex.: `"exporter:bella-viewer"`). */
  readonly context: string;

  constructor(context: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "BellaError";
    this.context = context;
  }
}

/**
 * Canal por onde a lib reporta os próprios problemas.
 *
 * Regra de ouro: **a lib nunca derruba a aplicação** (decisão Q22). Todo erro interno passa por
 * aqui e é avisado uma vez, entregue ao `onError` do usuário ou detalhado no modo `debug`.
 */
export interface Diagnostics {
  /** Avisa uma única vez por `key` (ex.: key inválida não deve inundar o console). */
  warnOnce(key: string, message: string): void;
  /** Reporta um erro interno. Nunca lança. */
  error(context: string, error: unknown): void;
  /** Mensagem detalhada, só exibida com `debug: true`. */
  debug(message: string): void;
}

/** Opções do diagnóstico padrão. */
export interface ConsoleDiagnosticsOptions {
  debug?: boolean;
  onError?: ((error: BellaError) => void) | undefined;
  /** Saída das mensagens. Padrão: `console.warn`. */
  write?: (line: string) => void;
}

/** Diagnóstico padrão: escreve no console com o prefixo `[bella]`. */
export class ConsoleDiagnostics implements Diagnostics {
  private readonly warned = new Set<string>();
  private readonly debugEnabled: boolean;
  private readonly onError: ((error: BellaError) => void) | undefined;
  private readonly write: (line: string) => void;

  constructor(options: ConsoleDiagnosticsOptions = {}) {
    this.debugEnabled = options.debug ?? false;
    this.onError = options.onError;
    this.write = options.write ?? ((line) => console.warn(line));
  }

  warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) {
      this.debug(`(repetido) ${message}`);
      return;
    }
    this.warned.add(key);
    this.safeWrite(`[bella] ${message}`);
  }

  error(context: string, error: unknown): void {
    const bellaError =
      error instanceof BellaError
        ? error
        : new BellaError(context, describe(error), { cause: error });

    if (this.onError) {
      try {
        this.onError(bellaError);
      } catch {
        // O callback do usuário falhou: não há mais ninguém para avisar.
      }
      return;
    }
    this.warnOnce(`error:${context}`, `${context}: ${bellaError.message}`);
  }

  debug(message: string): void {
    if (this.debugEnabled) this.safeWrite(`[bella:debug] ${message}`);
  }

  private safeWrite(line: string): void {
    try {
      this.write(line);
    } catch {
      // Sem saída disponível: silêncio é melhor do que derrubar a app.
    }
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}
