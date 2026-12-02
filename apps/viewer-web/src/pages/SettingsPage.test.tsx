import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppRoutes, createQueryClient } from "../App";
import { AuthProvider } from "../auth";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const ANA = {
  userId: "u1",
  email: "ana@bella.dev",
  role: "owner",
  createdAt: "2026-12-01T00:00:00Z",
};
const BIA = {
  userId: "u2",
  email: "bia@bella.dev",
  role: "viewer",
  createdAt: "2026-12-02T00:00:00Z",
};
const KEY = { id: "k1", prefix: "bella_ab12", createdAt: "2026-12-01T00:00:00Z", revokedAt: null };

/** Viewer na tela de Configurações, logado como `me`, com o papel `role` no projeto. */
function renderSettings(me: { id: string; email: string }, role: "owner" | "viewer") {
  localStorage.setItem("bella.token", "jwt");
  const calls: { method: string; url: string; body: unknown }[] = [];
  let members = [ANA, BIA];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      calls.push({ method, url, body: init.body ? JSON.parse(init.body as string) : undefined });
      if (url.endsWith("/api/auth/me")) return Promise.resolve(json({ user: me }));
      if (url.endsWith("/api/projects")) {
        return Promise.resolve(
          json({ items: [{ id: "p1", name: "Loja", createdAt: "2026-12-01T00:00:00Z", role }] }),
        );
      }
      if (url.endsWith("/members") && method === "POST") {
        const caio = {
          userId: "u3",
          email: "caio@bella.dev",
          role: "viewer",
          createdAt: "2026-12-02T00:00:00Z",
        };
        members = [...members, caio];
        return Promise.resolve(json({ member: caio }, 201));
      }
      if (url.endsWith("/members")) return Promise.resolve(json({ items: members }));
      if (url.endsWith("/keys")) return Promise.resolve(json({ items: [KEY] }));
      return Promise.resolve(json({}));
    }),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={["/projects/p1/settings"]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

afterEach(() => {
  cleanup(); // sem `globals` no Vitest, a Testing Library não limpa o DOM sozinha
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Configurações com membros", () => {
  it("o viewer vê tudo só para leitura e pode sair do projeto", async () => {
    renderSettings({ id: "u2", email: "bia@bella.dev" }, "viewer");

    expect(await screen.findByRole("note")).toHaveTextContent("Você é viewer");
    const members = await screen.findByRole("region", { name: "Membros" });
    expect(await within(members).findByText("ana@bella.dev")).toBeInTheDocument();
    expect(within(members).getByText("(você)")).toBeInTheDocument();
    expect(await screen.findAllByText("bella_ab12…")).not.toHaveLength(0);

    expect(screen.getByLabelText("Nome")).toHaveAttribute("readonly");
    for (const name of [
      "Salvar",
      "Revogar",
      "Gerar nova key",
      "Convidar",
      "Remover",
      "Excluir projeto",
    ]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.getByRole("button", { name: "Sair do projeto" })).toBeInTheDocument();
  });

  it("o owner convida pelo e-mail e muda papéis", async () => {
    const calls = renderSettings({ id: "u1", email: "ana@bella.dev" }, "owner");
    const user = userEvent.setup();

    // Espera o estado final (projeto, usuário e membros carregados) antes de olhar os botões.
    expect(await screen.findByRole("button", { name: "Revogar" })).toBeInTheDocument();
    const members = screen.getByRole("region", { name: "Membros" });
    // Não dá para remover a si mesmo pela lista (para isso existe "Sair do projeto").
    expect(await within(members).findAllByRole("button", { name: "Remover" })).toHaveLength(1);

    await user.type(screen.getByLabelText("E-mail de quem convidar"), "caio@bella.dev");
    await user.click(screen.getByRole("button", { name: "Convidar" }));
    expect(await screen.findByText("caio@bella.dev")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/members"))?.body).toEqual({
      email: "caio@bella.dev",
      role: "viewer",
    });

    await user.selectOptions(screen.getByLabelText("Papel de bia@bella.dev"), "owner");
    expect(calls.find((c) => c.method === "PATCH")).toMatchObject({
      url: expect.stringContaining("/members/u2"),
      body: { role: "owner" },
    });
  });
});
