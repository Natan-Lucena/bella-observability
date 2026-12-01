import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "bella.theme";

function systemTheme(): Theme {
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

/** Aplica o tema no <html>: a classe `.bv` liga os tokens, `.light` troca para o claro. */
export function applyTheme(theme: Theme): void {
  document.documentElement.className = theme === "light" ? "bv light" : "bv";
}

/** Tema atual: o escolhido pelo usuário ou, sem escolha, o do sistema (escuro por padrão). */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => savedTheme() ?? systemTheme());
  useEffect(() => applyTheme(theme), [theme]);
  const toggle = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(KEY, next);
      } catch {
        // sem persistência: vale até recarregar
      }
      return next;
    });
  }, []);
  return [theme, toggle];
}
