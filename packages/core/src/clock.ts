/** Fonte de tempo da lib. Injetável para tornar os testes determinísticos. */
export interface Clock {
  now(): Date;
}

/** Relógio real do sistema. */
export const systemClock: Clock = {
  now: () => new Date(),
};
