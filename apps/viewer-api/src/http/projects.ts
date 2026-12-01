import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { type Response, Router } from "express";
import { z } from "zod";

import { generateApiKey } from "../auth/api-key.js";
import type { Db } from "../db/client.js";
import { apiKeys, projects } from "../db/schema.js";
import { observer } from "../observability.js";
import { userIdOf } from "./auth.js";
import { ApiError, parseOr400 } from "./errors.js";

const NameSchema = z.object({ name: z.string().trim().min(1).max(100) });
const ProjectParams = z.object({ projectId: z.uuid() });
const KeyParams = ProjectParams.extend({ keyId: z.uuid() });

const projectColumns = { id: projects.id, name: projects.name, createdAt: projects.createdAt };
const keyColumns = {
  id: apiKeys.id,
  prefix: apiKeys.prefix,
  createdAt: apiKeys.createdAt,
  revokedAt: apiKeys.revokedAt,
};

/** Garante que o projeto existe e é do usuário logado (V14). Projeto de outro = 404. */
export async function ownedProjectId(db: Db, res: Response, params: unknown): Promise<string> {
  const { projectId } = parseOr400(ProjectParams, params);
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userIdOf(res))))
    .limit(1);
  if (!project) throw new ApiError("not_found", "projeto não encontrado");
  return project.id;
}

async function createKey(db: Db, projectId: string) {
  const { key, prefix, hash } = generateApiKey();
  const [created] = await db
    .insert(apiKeys)
    .values({ projectId, prefix, keyHash: hash })
    .returning(keyColumns);
  // `key` só existe nesta resposta: o banco guarda apenas o hash (V09).
  return { ...created!, key };
}

/** Projetos do usuário e suas API keys (V09, V10, V14). Montado em `/api/projects`, com JWT. */
export function projectsRouter(db: Db): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    const items = await db
      .select(projectColumns)
      .from(projects)
      .where(eq(projects.userId, userIdOf(res)))
      .orderBy(asc(projects.createdAt));
    res.json({ items });
  });

  /** Cria o projeto já com a primeira API key, para o usuário configurar a lib na hora. */
  router.post("/", async (req, res) => {
    const { name } = parseOr400(NameSchema, req.body);
    const [project] = await db
      .insert(projects)
      .values({ userId: userIdOf(res), name })
      .returning(projectColumns);
    observer()?.metrics.counter("projects_created").add();
    res.status(201).json({ project, apiKey: await createKey(db, project!.id) });
  });

  router.patch("/:projectId", async (req, res) => {
    const projectId = await ownedProjectId(db, res, req.params);
    const { name } = parseOr400(NameSchema, req.body);
    const [project] = await db
      .update(projects)
      .set({ name })
      .where(eq(projects.id, projectId))
      .returning(projectColumns);
    res.json({ project });
  });

  /** Apaga o projeto e, em cascata, keys, logs, spans e métricas. */
  router.delete("/:projectId", async (req, res) => {
    const projectId = await ownedProjectId(db, res, req.params);
    await db.delete(projects).where(eq(projects.id, projectId));
    res.status(204).end();
  });

  router.get("/:projectId/keys", async (req, res) => {
    const projectId = await ownedProjectId(db, res, req.params);
    const items = await db
      .select(keyColumns)
      .from(apiKeys)
      .where(eq(apiKeys.projectId, projectId))
      .orderBy(desc(apiKeys.createdAt));
    res.json({ items });
  });

  router.post("/:projectId/keys", async (req, res) => {
    const projectId = await ownedProjectId(db, res, req.params);
    res.status(201).json({ apiKey: await createKey(db, projectId) });
  });

  /** Revoga (não apaga): a key para de funcionar, os dados enviados com ela ficam. */
  router.delete("/:projectId/keys/:keyId", async (req, res) => {
    const projectId = await ownedProjectId(db, res, req.params);
    const { keyId } = parseOr400(KeyParams, req.params);
    const [revoked] = await db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(apiKeys.id, keyId), eq(apiKeys.projectId, projectId), isNull(apiKeys.revokedAt)),
      )
      .returning(keyColumns);
    if (!revoked) throw new ApiError("not_found", "key não encontrada ou já revogada");
    res.json({ apiKey: revoked });
  });

  return router;
}
