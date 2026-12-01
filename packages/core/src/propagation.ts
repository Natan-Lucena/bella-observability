import { PARENT_SPAN_ID_HEADER, TRACE_ID_HEADER } from "@bella-observability/protocol/constants";

import type { SpanContext } from "./tracing.js";

/** Headers de entrada aceitos: `Headers` do fetch ou o objeto de headers do Node/Express. */
export type HeadersInput = Headers | Record<string, string | string[] | undefined>;

const TRACE_ID = /^[0-9a-f]{32}$/;
const SPAN_ID = /^[0-9a-f]{16}$/;

function read(headers: HeadersInput, name: string): string | undefined {
  const value = headers instanceof Headers ? headers.get(name) : headers[name];
  const first = Array.isArray(value) ? value[0] : value;
  return first?.trim().toLowerCase() || undefined;
}

/**
 * Lê o contexto de trace que outro serviço enviou nos headers `x-bella-trace-id` e
 * `x-bella-parent-span-id` (decisão Q31). Valores inválidos são ignorados.
 */
export function extractTraceContext(headers: HeadersInput): SpanContext | undefined {
  const traceId = read(headers, TRACE_ID_HEADER);
  const spanId = read(headers, PARENT_SPAN_ID_HEADER);
  if (!traceId || !spanId || !TRACE_ID.test(traceId) || !SPAN_ID.test(spanId)) return undefined;
  if (/^0+$/.test(traceId) || /^0+$/.test(spanId)) return undefined;
  return { traceId, spanId };
}

/** Headers que levam o contexto de `span` para o próximo serviço. */
export function traceHeaders(span: SpanContext): Record<string, string> {
  return { [TRACE_ID_HEADER]: span.traceId, [PARENT_SPAN_ID_HEADER]: span.spanId };
}
