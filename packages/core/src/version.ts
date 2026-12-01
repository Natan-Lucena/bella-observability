declare const __BELLA_SDK_VERSION__: string | undefined;

/** Versão da lib, injetada no build pelo tsup. Em testes (sem build), vale `0.0.0-dev`. */
export const SDK_VERSION: string =
  typeof __BELLA_SDK_VERSION__ === "string" ? __BELLA_SDK_VERSION__ : "0.0.0-dev";
