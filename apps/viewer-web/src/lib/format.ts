/** Formatação no padrão brasileiro, como no design (1.284 · 14:32:08.412 · há 2 min). */

const number = new Intl.NumberFormat("pt-BR");

export function formatNumber(value: number): string {
  return number.format(value);
}

/** Duração em ms: inteira a partir de 10 ms, uma casa decimal abaixo disso (2,6 ms). */
export function formatMs(value: number): string {
  return value >= 10 ? number.format(Math.round(value)) : value.toFixed(1).replace(".", ",");
}

const pad = (n: number, size = 2) => String(n).padStart(size, "0");

/** `14:32:08.412` no fuso local. */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** `14:32` no fuso local. */
export function formatClock(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** `12 nov 2026`. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** `1 dez 2026, 14:32:08.412`. */
export function formatDateTime(iso: string): string {
  return `${formatDate(iso)}, ${formatTime(iso)}`;
}

/** `há 2 min`, `há 3 h`, `há 2 dias`. */
export function formatAgo(iso: string, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return "agora";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}

/** Abrevia IDs longos: `4bf92f35…`. */
export function shortId(id: string, size = 8): string {
  return id.length > size ? `${id.slice(0, size)}…` : id;
}

/** Períodos do seletor (segmented control). */
export const PERIODS = { "1h": 1, "24h": 24, "7d": 24 * 7, "30d": 24 * 30 } as const;
export type Period = keyof typeof PERIODS;
export const PERIOD_LABEL: Record<Period, string> = {
  "1h": "Última hora",
  "24h": "Últimas 24 h",
  "7d": "Últimos 7 dias",
  "30d": "Últimos 30 dias",
};

/** Complemento de frase: "342 traces nas últimas 24 h". */
export const PERIOD_IN: Record<Period, string> = {
  "1h": "na última hora",
  "24h": "nas últimas 24 h",
  "7d": "nos últimos 7 dias",
  "30d": "nos últimos 30 dias",
};

/** Janela `{ from, to }` em ISO para o período; `offset` 1 = o período imediatamente anterior. */
export function periodWindow(
  period: Period,
  offset = 0,
  now = Date.now(),
): { from: string; to: string } {
  const span = PERIODS[period] * 3600_000;
  const to = now - offset * span;
  return { from: new Date(to - span).toISOString(), to: new Date(to).toISOString() };
}
