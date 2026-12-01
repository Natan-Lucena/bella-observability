import { randomBytes } from "node:crypto";

/** Gerador de IDs de trace e span. Injetável para tornar os testes determinísticos. */
export interface IdGenerator {
  /** 32 caracteres hexadecimais, nunca todo zero. */
  traceId(): string;
  /** 16 caracteres hexadecimais, nunca todo zero. */
  spanId(): string;
}

function randomHex(bytes: number): string {
  let id: string;
  do {
    id = randomBytes(bytes).toString("hex");
  } while (/^0+$/.test(id));
  return id;
}

/** Gerador de IDs aleatórios criptograficamente seguros. */
export const randomIdGenerator: IdGenerator = {
  traceId: () => randomHex(16),
  spanId: () => randomHex(8),
};
