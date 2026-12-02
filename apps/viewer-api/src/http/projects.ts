import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { type Response, Router } from "express";
import { z } from "zod";

import { generateApiKey } from "../auth/api-key.js";
import type { Db } from "../db/client.js";
import {
  apiKeys,
  PROJECT_ROLES,
  projectMembers,
  type ProjectRole,
  projects,
  users,
} from "../db/schema.js";
import { observer } from "../observability.js";
import { userIdOf } from "./auth.js";
import { ApiError, parseOr400 } from "./errors.js";

const NameSchema = z.object({ name: z.string().trim().min(1).max(100) });
const ProjectParams = z.object({ projectId: z.uuid() });
const KeyParams = ProjectParams.extend({ keyId: z.uuid() });
const MemberParams = ProjectParams.extend({ userId: z.uuid() });
const InviteSchema = z.object({
  email: z.email().transform((email) => email.toLowerCase()),
  role: z.enum(PROJECT_ROLES).default("viewer"),
});
const RoleSchema = z.object({ role: z.enum(PROJECT_ROLES) });

const projectColumns = { id: projects.id, name: projects.name, createdAt: projects.createdAt };
const keyColumns = {
  id: apiKeys.id,
  prefix: apiKeys.prefix,
  createdAt: apiKeys.createdAt,
  revokedAt: apiKeys.revokedAt,
};
const memberColumns = {
  userId: projectMembers.userId,
  email: users.email,
  role: projectMembers.role,
  createdAt: projectMembers.createdAt,
};

/** Acesso do usuário logado a um projeto (M14). */
export interface ProjectAccess {
  projectId: string;
  role: ProjectRole;
}

/**
 * Garante que o usuário logado é membro do projeto (V14, M14) e devolve o papel dele. Quem não é
 * membro recebe 404, como se o projeto não existisse; com `role: "owner"`, um `viewer` recebe 403.
 */
export async function projectAccess(
  db: Db,
  res: Response,
  params: unknown,
  required?: "owner",
): Promise<ProjectAccess> {
  const { projectId } = parseOr400(ProjectParams, params);
  const [member] = await db
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userIdOf(res))))
    .limit(1);
  if (!member) throw new ApiError("not_found", "projeto não encontrado");
  if (required === "owner" && member.role !== "owner") {
    throw new ApiError("forbidden", "só quem é owner do projeto pode fazer isso");
  }
  return { projectId, role: member.role };
}

/** Atalho para as consultas: só leitura, qualquer membro. */
export async function memberProjectId(db: Db, res: Response, params: unknown): Promise<string> {
  return (await projectAccess(db, res, params)).projectId;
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

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Garante que `userId` não é o último owner do projeto. Roda dentro da transação que vai rebaixar
 * ou remover o membro e trava as linhas dos owners (`for update`) até o fim dela: dois owners se
 * rebaixando ao mesmo tempo esperam um pelo outro, e o segundo já vê só um owner.
 */
async function assertNotLastOwner(tx: Tx, projectId: string, userId: string, message: string) {
  const owners = await tx
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.role, "owner")))
    .for("update");
  if (owners.length <= 1 && owners.some((owner) => owner.userId === userId)) {
    throw new ApiError("conflict", message);
  }
}

async function findMember(db: Db, projectId: string, userId: string) {
  const [member] = await db
    .select(memberColumns)
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  if (!member) throw new ApiError("not_found", "membro não encontrado");
  return member;
}

/**
 * Projetos do usuário, suas API keys e seus membros (V09, V10, V14, M14). Montado em
 * `/api/projects`, com JWT.
 */
export function projectsRouter(db: Db): Router {
  const router = Router();

  /** Projetos de que o usuário é membro, com o papel dele em cada um. */
  router.get("/", async (_req, res) => {
    const items = await db
      .select({ ...projectColumns, role: projectMembers.role })
      .from(projects)
      .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
      .where(eq(projectMembers.userId, userIdOf(res)))
      .orderBy(asc(projects.createdAt));
    res.json({ items });
  });

  /** Cria o projeto (quem cria é o owner) já com a primeira API key, para configurar a lib na hora. */
  router.post("/", async (req, res) => {
    const { name } = parseOr400(NameSchema, req.body);
    const project = await db.transaction(async (tx) => {
      const [created] = await tx.insert(projects).values({ name }).returning(projectColumns);
      await tx
        .insert(projectMembers)
        .values({ projectId: created!.id, userId: userIdOf(res), role: "owner" });
      return created!;
    });
    observer()?.metrics.counter("projects_created").add();
    res
      .status(201)
      .json({ project: { ...project, role: "owner" }, apiKey: await createKey(db, project.id) });
  });

  router.patch("/:projectId", async (req, res) => {
    const { projectId, role } = await projectAccess(db, res, req.params, "owner");
    const { name } = parseOr400(NameSchema, req.body);
    const [project] = await db
      .update(projects)
      .set({ name })
      .where(eq(projects.id, projectId))
      .returning(projectColumns);
    res.json({ project: { ...project!, role } });
  });

  /** Apaga o projeto e, em cascata, membros, keys, logs, spans e métricas. */
  router.delete("/:projectId", async (req, res) => {
    const { projectId } = await projectAccess(db, res, req.params, "owner");
    await db.delete(projects).where(eq(projects.id, projectId));
    res.status(204).end();
  });

  /** Qualquer membro vê as keys (só o prefixo; a key inteira só aparece ao gerar). */
  router.get("/:projectId/keys", async (req, res) => {
    const { projectId } = await projectAccess(db, res, req.params);
    const items = await db
      .select(keyColumns)
      .from(apiKeys)
      .where(eq(apiKeys.projectId, projectId))
      .orderBy(desc(apiKeys.createdAt));
    res.json({ items });
  });

  router.post("/:projectId/keys", async (req, res) => {
    const { projectId } = await projectAccess(db, res, req.params, "owner");
    res.status(201).json({ apiKey: await createKey(db, projectId) });
  });

  /** Revoga (não apaga): a key para de funcionar, os dados enviados com ela ficam. */
  router.delete("/:projectId/keys/:keyId", async (req, res) => {
    const { projectId } = await projectAccess(db, res, req.params, "owner");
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

  /** Membros do projeto: owners primeiro, depois pela data de entrada. */
  router.get("/:projectId/members", async (req, res) => {
    const { projectId } = await projectAccess(db, res, req.params);
    const items = await db
      .select(memberColumns)
      .from(projectMembers)
      .innerJoin(users, eq(users.id, projectMembers.userId))
      .where(eq(projectMembers.projectId, projectId))
      .orderBy(sql`${projectMembers.role} = 'owner' desc`, asc(projectMembers.createdAt));
    res.json({ items });
  });

  /** Convida pelo e-mail de quem já tem conta: a pessoa vê o projeto na hora (sem e-mail enviado). */
  router.post("/:projectId/members", async (req, res) => {
    const { projectId } = await projectAccess(db, res, req.params, "owner");
    const { email, role } = parseOr400(InviteSchema, req.body);
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (!user) {
      throw new ApiError(
        "not_found",
        "nenhuma conta com esse e-mail: essa pessoa precisa criar a conta primeiro",
      );
    }
    const added = await db
      .insert(projectMembers)
      .values({ projectId, userId: user.id, role })
      .onConflictDoNothing()
      .returning({ userId: projectMembers.userId });
    if (added.length === 0) throw new ApiError("conflict", "essa pessoa já é membro do projeto");
    observer()?.metrics.counter("project_members_added").add(1, { role });
    res.status(201).json({ member: await findMember(db, projectId, user.id) });
  });

  /** Muda o papel de um membro. O último owner não pode virar viewer. */
  router.patch("/:projectId/members/:userId", async (req, res) => {
    const { projectId } = await projectAccess(db, res, req.params, "owner");
    const { userId } = parseOr400(MemberParams, req.params);
    const { role } = parseOr400(RoleSchema, req.body);
    const member = await findMember(db, projectId, userId);
    await db.transaction(async (tx) => {
      if (role !== "owner") {
        await assertNotLastOwner(tx, projectId, userId, "o projeto precisa de pelo menos um owner");
      }
      await tx
        .update(projectMembers)
        .set({ role })
        .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
    });
    res.json({ member: { ...member, role } });
  });

  /** Remove um membro (owner) ou sai do projeto (qualquer membro, com o próprio id). */
  router.delete("/:projectId/members/:userId", async (req, res) => {
    const { userId } = parseOr400(MemberParams, req.params);
    const self = userId === userIdOf(res);
    const { projectId } = await projectAccess(db, res, req.params, self ? undefined : "owner");
    await findMember(db, projectId, userId);
    await db.transaction(async (tx) => {
      await assertNotLastOwner(
        tx,
        projectId,
        userId,
        "o projeto precisa de pelo menos um owner: promova outro membro ou exclua o projeto",
      );
      await tx
        .delete(projectMembers)
        .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
    });
    res.status(204).end();
  });

  return router;
}
