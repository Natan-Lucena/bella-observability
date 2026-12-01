import { useOutletContext, useParams } from "react-router-dom";

import type { Project } from "../api/types";

/** Projeto aberto (vem do AppShell) e o seu ID (vem da URL, disponível antes da lista carregar). */
export function useProject(): { projectId: string; project: Project | undefined } {
  const { projectId } = useParams();
  const { project } = useOutletContext<{ project: Project | undefined }>();
  return { projectId: projectId!, project };
}
