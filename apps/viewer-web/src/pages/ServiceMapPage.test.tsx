import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppRoutes, createQueryClient } from "../App";
import { AuthProvider } from "../auth";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const PROJECT = {
  id: "p1",
  name: "Loja da Bella",
  createdAt: "2026-12-01T00:00:00.000Z",
  role: "owner",
};
const MAP = {
  from: "2026-12-01T00:00:00.000Z",
  to: "2026-12-02T00:00:00.000Z",
  nodes: [
    { id: "loja-api", name: "loja-api", kind: "service", requests: 40, errors: 3, avgMs: 26 },
    {
      id: "loja-worker",
      name: "loja-worker",
      kind: "service",
      requests: 10,
      errors: 0,
      avgMs: 900,
    },
    {
      id: "db:postgresql",
      name: "postgresql",
      kind: "database",
      requests: 120,
      errors: 0,
      avgMs: 4,
    },
  ],
  edges: [
    {
      source: "loja-api",
      target: "db:postgresql",
      kind: "database",
      calls: 120,
      errors: 0,
      avgMs: 4,
      p95Ms: 9,
    },
    {
      source: "loja-worker",
      target: "loja-api",
      kind: "call",
      calls: 40,
      errors: 3,
      avgMs: 31,
      p95Ms: 80,
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Mapa de serviços", () => {
  it("desenha os nós e lista as ligações com chamadas, erros e latência", async () => {
    localStorage.setItem("bella.token", "jwt");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/service-map")) return Promise.resolve(json(MAP));
        if (url.endsWith("/api/auth/me")) {
          return Promise.resolve(json({ user: { id: "u1", email: "ana@bella.dev" } }));
        }
        if (url.endsWith("/api/projects")) return Promise.resolve(json({ items: [PROJECT] }));
        return Promise.resolve(json({}));
      }),
    );

    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/projects/p1/map"]}>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const graph = await screen.findByRole("img", { name: "Mapa com 3 nós e 2 ligações" });
    expect(within(graph).getByText("postgresql")).toBeInTheDocument();
    expect(within(graph).getByRole("link", { name: "Traces de loja-worker" })).toBeInTheDocument();
    expect(screen.getByText(/2 serviços e 2 ligações/)).toBeInTheDocument();
    // Mapa pequeno: os números ficam nas arestas; 3 de 40 chamadas com erro = 8%, "5% ou mais".
    expect(within(graph).getByText(/40× · 31 ms · 8% erro/)).toBeInTheDocument();

    // Destacar o banco apaga o worker, que não fala com ele.
    fireEvent.mouseEnter(within(graph).getByText("postgresql"));
    const worker = within(graph).getByRole("link", { name: "Traces de loja-worker" });
    expect(worker).toHaveAttribute("opacity", "0.35");

    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows[2]).toHaveTextContent("loja-worker");
    expect(rows[2]).toHaveTextContent("3 (8%)");
    expect(rows[2]).toHaveTextContent("80 ms");
    expect(screen.getAllByRole("link", { name: /^Mapa$/ })[0]).toHaveAttribute(
      "href",
      "/projects/p1/map",
    );
  });
});
