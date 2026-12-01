import { eq } from "drizzle-orm";
import { type RequestHandler, type Response, Router } from "express";
import { z } from "zod";

import type { JwtService } from "../auth/jwt.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import type { Db } from "../db/client.js";
import { users } from "../db/schema.js";
import { observer, traced } from "../observability.js";
import { ApiError, parseOr400 } from "./errors.js";

const CredentialsSchema = z.object({
  email: z.email().transform((email) => email.toLowerCase()),
  password: z.string().min(8, "a senha precisa ter pelo menos 8 caracteres").max(200),
});

/** ID do usuário autenticado pelo {@link requireAuth}. */
export function userIdOf(res: Response): string {
  return res.locals.userId as string;
}

/** Exige `Authorization: Bearer <jwt>` válido (V13). */
export function requireAuth(jwt: JwtService): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.get("authorization") ?? "")?.[1];
    const userId = token ? await jwt.verify(token) : undefined;
    if (!userId) {
      next(new ApiError("unauthorized", "faça login para continuar"));
      return;
    }
    res.locals.userId = userId;
    next();
  };
}

/** Cadastro, login e usuário atual (V12, V13). */
export function authRouter(db: Db, jwt: JwtService): Router {
  const router = Router();

  router.post("/signup", async (req, res) => {
    const { email, password } = parseOr400(CredentialsSchema, req.body);
    const [user] = await db
      .insert(users)
      .values({ email, passwordHash: await traced("scrypt.hash", () => hashPassword(password)) })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id, email: users.email });
    if (!user) throw new ApiError("conflict", "já existe uma conta com esse e-mail");
    observer()?.metrics.counter("auth_signups").add();
    res.status(201).json({ user, token: await jwt.sign(user.id) });
  });

  router.post("/login", async (req, res) => {
    const { email, password } = parseOr400(CredentialsSchema, req.body);
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    // Mesma mensagem para e-mail inexistente e senha errada: não revela quais e-mails têm conta.
    const valid =
      user && (await traced("scrypt.verify", () => verifyPassword(password, user.passwordHash)));
    observer()
      ?.metrics.counter("auth_logins")
      .add(1, { result: valid ? "ok" : "invalid_credentials" });
    if (!user || !valid) {
      throw new ApiError("invalid_credentials", "e-mail ou senha incorretos");
    }
    res.json({ user: { id: user.id, email: user.email }, token: await jwt.sign(user.id) });
  });

  router.get("/me", requireAuth(jwt), async (_req, res) => {
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userIdOf(res)))
      .limit(1);
    if (!user) throw new ApiError("unauthorized", "usuário não existe mais");
    res.json({ user });
  });

  return router;
}
