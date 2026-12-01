CREATE TABLE "ingest_windows" (
	"project_id" uuid NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ingest_windows_project_id_window_start_pk" PRIMARY KEY("project_id","window_start")
);
--> statement-breakpoint
ALTER TABLE "ingest_windows" ADD CONSTRAINT "ingest_windows_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;