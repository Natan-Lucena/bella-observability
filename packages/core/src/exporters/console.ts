import type { Attributes, LogLevel } from "@bella-observability/protocol";

import type { BellaEvent, ExportBatch } from "../events.js";
import type { Exporter } from "./exporter.js";

/** Opções do {@link ConsoleExporter}. */
export interface ConsoleExporterOptions {
  /** `pretty` (legível, para desenvolvimento) ou `json` (uma linha JSON por evento). Padrão: `pretty`. */
  format?: "pretty" | "json";
  /** Cores ANSI no formato `pretty`. Padrão: `true` se a saída for um terminal. */
  colors?: boolean;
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

/** Escreve os eventos no terminal. */
export class ConsoleExporter implements Exporter {
  readonly name = "console";
  private readonly format: "pretty" | "json";
  private readonly colors: boolean;
  private readonly write: (line: string) => void;

  constructor(options: ConsoleExporterOptions = {}) {
    this.format = options.format ?? "pretty";
    this.colors = options.colors ?? process.stdout.isTTY === true;
    this.write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  }

  export(batch: ExportBatch): void {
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
        const label = level.toUpperCase().padEnd(5);
        return [
          this.dim(time(timestamp)),
          this.paint(LEVEL_COLOR[level], label),
          this.dim(service),
          message,
          formatAttributes(attributes),
          traceId ? this.dim(`trace=${traceId.slice(0, 8)}`) : "",
        ]
          .filter(Boolean)
          .join(" ");
      }
      case "span": {
        const { startTime, endTime, name, status } = event.record;
        const duration = Date.parse(endTime) - Date.parse(startTime);
        return [
          this.dim(time(endTime)),
          this.paint(LEVEL_COLOR.debug, "SPAN "),
          this.dim(service),
          name,
          `${duration}ms`,
          status.code,
        ].join(" ");
      }
      case "metric": {
        const point = event.record;
        const value =
          point.type === "histogram"
            ? `count=${point.count} sum=${point.sum}`
            : String(point.value);
        return [
          this.dim(time(point.timestamp)),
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

function time(iso: string): string {
  return iso.slice(11, 23);
}

function formatAttributes(attributes: Attributes | undefined): string {
  if (!attributes) return "";
  return Object.entries(attributes)
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" ");
}
