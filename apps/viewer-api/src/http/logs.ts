import { desc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";

import type { Db } from "../db/client.js";
import { logs } from "../db/schema.js";
import { ApiError } from "./errors.js";

const ParamsSchema = z.object({ projectId: z.uuid() });
const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/**
 * `GET /api/projects/:projectId/logs`: logs mais recentes primeiro (V03).
 *
 * M2: ainda sem autenticação de usuário nem filtros. O M4 adiciona JWT, filtros e paginação.
 */
export function logsRouter(db: Db): Router {
  const router = Router({ mergeParams: true });

  router.get("/", async (req, res) => {
    const params = ParamsSchema.safeParse(req.params);
    if (!params.success) throw new ApiError("invalid_payload", "projectId deve ser um UUID");
    const query = QuerySchema.safeParse(req.query);
    if (!query.success) throw new ApiError("invalid_payload", "limit deve estar entre 1 e 200");

    const rows = await db
      .select()
      .from(logs)
      .where(eq(logs.projectId, params.data.projectId))
      .orderBy(desc(logs.timestamp), desc(logs.id))
      .limit(query.data.limit);

    res.json({
      items: rows.map((row) => ({
        id: row.id,
        service: row.service,
        environment: row.environment,
        timestamp: row.timestamp.toISOString(),
        level: row.level,
        message: row.message,
        attributes: row.attributes,
        traceId: row.traceId,
        spanId: row.spanId,
      })),
    });
  });

  return router;
}
