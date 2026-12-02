-- Contract da troca do M14: o código em produção já não usa projects.user_id. Antes de apagar a coluna,
-- copia como owner o dono de qualquer projeto criado pelo código antigo depois da 0002.
INSERT INTO "project_members" ("project_id", "user_id", "role", "created_at")
SELECT "id", "user_id", 'owner', "created_at" FROM "projects" WHERE "user_id" IS NOT NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE "projects" DROP CONSTRAINT "projects_user_id_users_id_fk";
--> statement-breakpoint
DROP INDEX "projects_user_idx";
--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "user_id";
