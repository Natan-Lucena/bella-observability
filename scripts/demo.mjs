// Demo da Bella-Observability: dois serviços diferentes reutilizando a mesma lib.
//
// Pré-requisito: a Viewer API rodando (apps/viewer-api: pnpm db:up, pnpm db:migrate, pnpm dev).
//
// O script:
//   1. entra no Viewer com um usuário de demo (cria se não existir)
//   2. usa o projeto "loja-demo" e gera uma API key para cada serviço
//   3. sobe a loja-api (exemplo Express) e roda o loja-worker (exemplo CLI) contra ela
//   4. mostra o trace que atravessou os dois serviços e o mapa de serviços (M13)
//
// Uso: pnpm demo   (VIEWER_URL=http://localhost:3333 por padrão)

import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const VIEWER = process.env.VIEWER_URL ?? "http://localhost:3333";
const API_PORT = process.env.DEMO_API_PORT ?? "4000";
const DEMO_USER = { email: "demo@bella.local", password: "bella-demo-123" };
const PROJECT = "loja-demo";

async function viewer(path, { token, ...init } = {}) {
  const res = await fetch(`${VIEWER}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token && { authorization: `Bearer ${token}` }),
    },
  });
  const body = res.status === 204 ? null : await res.json();
  return { status: res.status, body };
}

function run(name, cwd, env) {
  const child = spawn("pnpm", ["start"], {
    cwd,
    env: { ...process.env, ...env },
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const prefix = (chunk) =>
    chunk
      .toString()
      .split("\n")
      .filter(Boolean)
      .map((line) => `[${name}] ${line}`)
      .join("\n");
  child.stdout.on("data", (chunk) => console.log(prefix(chunk)));
  child.stderr.on("data", (chunk) => console.error(prefix(chunk)));
  return child;
}

function stop(child) {
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
  else child.kill("SIGTERM");
}

async function waitFor(url, attempts = 60) {
  for (let i = 0; i < attempts; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // ainda subindo
    }
    await sleep(500);
  }
  throw new Error(`${url} não respondeu`);
}

// 1. Viewer: login (ou cadastro)
try {
  await waitFor(`${VIEWER}/health`, 4);
} catch {
  console.error(`A Viewer API não está no ar em ${VIEWER}.`);
  console.error("Suba com: cd apps/viewer-api && pnpm db:up && pnpm db:migrate && pnpm dev");
  process.exit(1);
}
let auth = await viewer("/api/auth/login", { method: "POST", body: JSON.stringify(DEMO_USER) });
if (auth.status === 401) {
  auth = await viewer("/api/auth/signup", { method: "POST", body: JSON.stringify(DEMO_USER) });
}
const token = auth.body.token;

// 2. Projeto e uma key por serviço
const projects = await viewer("/api/projects", { token });
let project = projects.body.items.find((p) => p.name === PROJECT);
if (!project) {
  project = (
    await viewer("/api/projects", {
      method: "POST",
      token,
      body: JSON.stringify({ name: PROJECT }),
    })
  ).body.project;
}
const newKey = async () =>
  (await viewer(`/api/projects/${project.id}/keys`, { method: "POST", token })).body.apiKey.key;
const [apiKey, workerKey] = [await newKey(), await newKey()];

// 3. Serviços
const api = run("loja-api", "examples/express-api", {
  PORT: API_PORT,
  BELLA_API_KEY: apiKey,
  BELLA_ENDPOINT: VIEWER,
});
try {
  await waitFor(`http://localhost:${API_PORT}/health`);
  const worker = run("loja-worker", "examples/worker-cli", {
    API_URL: `http://localhost:${API_PORT}`,
    BELLA_API_KEY: workerKey,
    BELLA_ENDPOINT: VIEWER,
  });
  await new Promise((resolve) => worker.once("exit", resolve));
  // A loja-api envia eventos a cada 1 s e métricas a cada 2 s. No Windows não há SIGTERM para
  // encerrá-la com calma, então esperamos os próximos envios antes de derrubar o processo.
  await sleep(3500);
} finally {
  stop(api);
}

// 4. Resultado
const traces = await viewer(`/api/projects/${project.id}/traces?limit=50`, { token });
const crossing = traces.body.items
  .filter((t) => t.services.length > 1)
  .sort((x, y) => y.spanCount - x.spanCount)[0];
console.log("\n──────── Demo concluída ────────");
console.log(`Viewer:  ${VIEWER}  (login: ${DEMO_USER.email} / ${DEMO_USER.password})`);
console.log(`Projeto: ${PROJECT} (${project.id})`);
if (crossing) {
  const detail = await viewer(`/api/projects/${project.id}/traces/${crossing.traceId}`, { token });
  console.log(`\nTrace que atravessou os serviços: ${crossing.traceId}`);
  const children = (parentId) =>
    detail.body.spans.filter((s) => (s.parentSpanId ?? null) === parentId);
  const print = (span, depth) => {
    const line = `${span.service.padEnd(12)} ${"  ".repeat(depth)}${span.name}`;
    console.log(`  ${line.padEnd(60)} ${Math.round(span.durationMs)}ms ${span.statusCode}`);
    for (const child of children(span.spanId)) print(child, depth + 1);
  };
  for (const root of children(null)) print(root, 0);
} else {
  console.log("Nenhum trace com mais de um serviço encontrado.");
  process.exitCode = 1;
}

// Mapa de serviços (tela "Mapa"): quem chama quem, com chamadas, erros e latência de quem chama.
const map = await viewer(`/api/projects/${project.id}/service-map`, { token });
const names = new Map(map.body.nodes.map((n) => [n.id, n.name]));
console.log(`\nMapa de serviços (${VIEWER}/projects/${project.id}/map):`);
for (const edge of map.body.edges) {
  const link = `${edge.source} → ${names.get(edge.target)}`;
  console.log(
    `  ${link.padEnd(32)} ${String(edge.calls).padStart(4)} chamadas  ${edge.errors} com erro  média ${Math.round(edge.avgMs)}ms  p95 ${Math.round(edge.p95Ms)}ms`,
  );
}
