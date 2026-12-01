import type { Attributes, LogLevel } from "@bella-observability/protocol";

import type { BellaEvent, ExportBatch } from "../events.js";
import { BaseExporter } from "./base.js";

/** Opções do {@link ConsoleExporter}. */
export interface ConsoleExporterOptions {
  /** `pretty` (legível, para desenvolvimento) ou `json` (uma linha JSON por evento). Padrão: `pretty`. */
  format?: "pretty" | "json";
  /** Cores ANSI no formato `pretty`. Padrão: `true` se a saída for um terminal. */
  colors?: boolean;
  /** Fuso da hora no formato `pretty`: `local` ou `utc`. Padrão: `local`. */
  timeZone?: "local" | "utc";
  /** Saída das linhas. Padrão: `process.stdout`. */
  write?: (line: string) => void;
}

const LEVEL_COLOR: Record<LogLevel, string> = {
  debug: "\x1b[90m",
  info: "\x1b[36m",
  warn: "\x1b[33m",
  error: "\x1b[31m",
  fatal: "\x1b[35m",
};
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

/**
 * Escreve os eventos no terminal, na hora (lote de 1 evento, sem retry).
 *
 * No formato `pretty`, atributos terminados em `.stack` (de um `Error`) aparecem nas linhas
 * seguintes, indentados, em vez de poluir a linha principal.
 */
export class ConsoleExporter extends BaseExporter {
  readonly name = "console";
  private readonly format: "pretty" | "json";
  private readonly colors: boolean;
  private readonly utc: boolean;
  private readonly write: (line: string) => void;

  constructor(options: ConsoleExporterOptions = {}) {
    super({ maxBatchSize: 1, flushIntervalMs: 0, maxRetries: 0 });
    this.format = options.format ?? "pretty";
    this.colors = options.colors ?? process.stdout.isTTY === true;
    this.utc = options.timeZone === "utc";
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  }

  protected send(batch: ExportBatch): void {
    for (const event of batch.events) {
      this.write(
        this.format === "json"
          ? JSON.stringify({ service: batch.resource.service, kind: event.kind, ...event.record })
          : this.pretty(event, batch.resource.service),
      );
    }
  }

  private pretty(event: BellaEvent, service: string): string {
    switch (event.kind) {
      case "log": {
        const { timestamp, level, message, attributes, traceId } = event.record;
        const { inline, stacks } = splitStacks(attributes);
        const line = [
          this.dim(this.time(timestamp)),
          this.paint(LEVEL_COLOR[level], level.toUpperCase().padEnd(5)),
          this.dim(service),
          message,
          formatAttributes(inline),
          traceId ? this.dim(`trace=${traceId.slice(0, 8)}`) : "",
        ]
          .filter(Boolean)
          .join(" ");
        return [line, ...stacks.map((stack) => this.dim(indent(stack)))].join("\n");
      }
      case "span": {
        const { startTime, endTime, name, status, traceId } = event.record;
        const duration = Date.parse(endTime) - Date.parse(startTime);
        const color = status.code === "error" ? LEVEL_COLOR.error : LEVEL_COLOR.debug;
        return [
          this.dim(this.time(endTime)),
          this.paint(color, "SPAN "),
          this.dim(service),
          name,
          `${duration}ms`,
          status.code,
          this.dim(`trace=${traceId.slice(0, 8)}`),
        ].join(" ");
      }
      case "metric": {
        const point = event.record;
        const value =
          point.type === "histogram"
            ? `count=${point.count} sum=${point.sum}`
            : String(point.value);
        return [
          this.dim(this.time(point.timestamp)),
          this.paint(LEVEL_COLOR.debug, "METRIC"),
          this.dim(service),
          `${point.name}=${value}`,
          formatAttributes(point.attributes),
        ]
          .filter(Boolean)
          .join(" ");
      }
    }
  }

  private time(iso: string): string {
    if (this.utc) return iso.slice(11, 23);
    const date = new Date(iso);
    const pad = (n: number, size = 2) => String(n).padStart(size, "0");
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
  }

  private paint(color: string, text: string): string {
    return this.colors ? `${color}${text}${RESET}` : text;
  }

  private dim(text: string): string {
    return this.paint(DIM, text);
  }
}

/** Cria um {@link ConsoleExporter}. */
export function consoleExporter(options?: ConsoleExporterOptions): ConsoleExporter {
  return new ConsoleExporter(options);
}

function splitStacks(attributes: Attributes | undefined): {
  inline: Attributes | undefined;
  stacks: string[];
} {
  if (!attributes) return { inline: undefined, stacks: [] };
  const inline: Attributes = {};
  const stacks: string[] = [];
  for (const [key, value] of Object.entries(attributes)) {
    if (key.endsWith(".stack") && typeof value === "string") stacks.push(value);
    else inline[key] = value;
  }
  return { inline, stacks };
}

function indent(text: string): string {
  return text
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
}

function formatAttributes(attributes: Attributes | undefined): string {
  if (!attributes) return "";
  return Object.entries(attributes)
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" ");
}
