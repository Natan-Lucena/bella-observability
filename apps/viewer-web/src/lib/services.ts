/**
 * Cor de cada serviço. O design usa índigo para o worker e ciano para a API; aqui a cor vem de um
 * hash do nome, então o mesmo serviço tem sempre a mesma cor em todas as telas.
 */
const PALETTE = ["--svc-1", "--svc-2", "--svc-3", "--svc-4", "--svc-5", "--svc-6"] as const;
/** Cor do texto sobre a barra do serviço (a cascata escreve a duração dentro da barra). */
const INK = ["#fff", "#08202B", "#2B2300", "#fff", "#062A1C", "#2B1800"] as const;

function index(service: string): number {
  let hash = 0;
  for (const char of service) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % PALETTE.length;
}

export function serviceColor(service: string): string {
  return `var(${PALETTE[index(service)]})`;
}

export function serviceInk(service: string): string {
  return INK[index(service)]!;
}
