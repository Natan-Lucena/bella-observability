import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppRoutes, createQueryClient } from "../App";
import { AuthProvider } from "../auth";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function renderAt(path: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Entrar", () => {
  it("mostra o erro de credenciais e, com a senha certa, entra em Meus projetos", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(401, { error: { code: "invalid_credentials", message: "x" } }))
      .mockResolvedValueOnce(
        json(200, { token: "jwt", user: { id: "u1", email: "ana@bella.dev" } }),
      )
      .mockResolvedValue(json(200, { items: [] }));
    vi.stubGlobal("fetch", fetch);
    const user = userEvent.setup();
    renderAt("/projects");

    // Sem login, /projects manda para o login.
    await user.type(await screen.findByLabelText("E-mail"), "ana@bella.dev");
    await user.type(screen.getByLabelText("Senha"), "errada123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("E-mail ou senha incorretos");

    await user.clear(screen.getByLabelText("Senha"));
    await user.type(screen.getByLabelText("Senha"), "certa1234");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: "Meus projetos" })).toBeInTheDocument();
    expect(localStorage.getItem("bella.token")).toBe("jwt");
  });
});
