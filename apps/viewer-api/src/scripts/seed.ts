import { generateApiKey } from "../auth/api-key.js";
import { hashPassword } from "../auth/password.js";
import { createDb } from "../db/client.js";
import { apiKeys, projectMembers, projects, users } from "../db/schema.js";
import { loadEnv } from "../env.js";

/**
 * Cria um usuário, um projeto e uma API key para testar a ingestão sem o front (M2).
 * A key é impressa uma única vez: o banco guarda só o hash.
 */
const SEED_EMAIL = "seed@bella.local";
const SEED_PASSWORD = "bella-seed-123";

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL);

const [user] = await db
  .insert(users)
  .values({ email: SEED_EMAIL, passwordHash: await hashPassword(SEED_PASSWORD) })
  .onConflictDoUpdate({ target: users.email, set: { email: SEED_EMAIL } })
  .returning();
if (!user) throw new Error("falha ao criar o usuário de seed");

const [project] = await db
  .insert(projects)
  .values({ name: `seed ${new Date().toISOString()}` })
  .returning();
if (!project) throw new Error("falha ao criar o projeto de seed");
await db.insert(projectMembers).values({ projectId: project.id, userId: user.id, role: "owner" });

const { key, prefix, hash } = generateApiKey();
await db.insert(apiKeys).values({ projectId: project.id, prefix, keyHash: hash });
await close();

console.warn(`
Usuário:   ${SEED_EMAIL} / ${SEED_PASSWORD}
Projeto:   ${project.id}
API key:   ${key}

Configure a lib com:
  BELLA_API_KEY=${key}
  BELLA_ENDPOINT=http://localhost:${env.PORT}
`);
