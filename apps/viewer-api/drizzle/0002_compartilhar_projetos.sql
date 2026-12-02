CREATE TABLE "project_members" (
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_members_project_id_user_id_pk" PRIMARY KEY("project_id","user_id"),
	CONSTRAINT "project_members_role_check" CHECK ("project_members"."role" in ('owner', 'viewer'))
);
--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "user_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "project_members_user_idx" ON "project_members" USING btree ("user_id");
--> statement-breakpoint
-- Cada dono atual vira o owner do seu projeto (escrito à mão: o drizzle-kit não gera cópia de dados).
-- A coluna projects.user_id fica, opcional, até a 0003: o código anterior ao M14 continua funcionando
-- durante a troca de versão (expand/contract).
INSERT INTO "project_members" ("project_id", "user_id", "role", "created_at")
SELECT "id", "user_id", 'owner', "created_at" FROM "projects" WHERE "user_id" IS NOT NULL
ON CONFLICT DO NOTHING;
