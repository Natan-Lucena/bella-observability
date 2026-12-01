import type { LogLevel, LogRecord } from "@bella-observability/protocol";

import { type AttributesInput, normalizeAttributes } from "./attributes.js";
import type { Clock } from "./clock.js";

/** Logger estruturado: `logger.info(mensagem, atributos?)` (decisão Q20). */
export interface Logger {
  debug(message: string, attributes?: AttributesInput): void;
  info(message: string, attributes?: AttributesInput): void;
  warn(message: string, attributes?: AttributesInput): void;
  error(message: string, attributes?: AttributesInput): void;
  fatal(message: string, attributes?: AttributesInput): void;
  /**
   * Cria um logger que inclui `attributes` em todo log. Os atributos de cada chamada têm
   * prioridade sobre os do `child`.
   *
   * @example
   * const log = bella.logger.child({ pedidoId: 42 });
   * log.info("pagamento aprovado"); // sai com pedidoId=42
   */
  child(attributes: AttributesInput): Logger;
}

/** @internal */
export class BellaLogger implements Logger {
  constructor(
    private readonly emit: (record: LogRecord) => void,
    private readonly clock: Clock,
    private readonly bound: AttributesInput = {},
  ) {}

  debug(message: string, attributes?: AttributesInput): void {
    this.log("debug", message, attributes);
  }

  info(message: string, attributes?: AttributesInput): void {
    this.log("info", message, attributes);
  }

  warn(message: string, attributes?: AttributesInput): void {
    this.log("warn", message, attributes);
  }

  error(message: string, attributes?: AttributesInput): void {
    this.log("error", message, attributes);
  }

  fatal(message: string, attributes?: AttributesInput): void {
    this.log("fatal", message, attributes);
  }

  child(attributes: AttributesInput): Logger {
    return new BellaLogger(this.emit, this.clock, { ...this.bound, ...attributes });
  }

  private log(level: LogLevel, message: unknown, attributes: AttributesInput | undefined): void {
    const merged = normalizeAttributes({ ...this.bound, ...attributes });
    this.emit({
      timestamp: this.clock.now().toISOString(),
      level,
      message: typeof message === "string" ? message : String(message),
      ...(merged && { attributes: merged }),
    });
  }
}
