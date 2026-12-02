import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { periodWindow, type Period } from "../lib/format";
import { api, qs } from "./client";
import type {
  ApiKeyInfo,
  LogItem,
  LogLevel,
  MetricInfo,
  MetricSeries,
  NewApiKey,
  Page,
  Project,
  ServiceMap,
  Summary,
  TraceDetail,
  TraceSummary,
} from "./types";

/** Atualização "ao vivo" por polling (V07): a Vercel serverless não mantém conexões abertas. */
export const LIVE_MS = 5000;

const base = (projectId: string) => `/api/projects/${projectId}`;

// ---------------------------------------------------------------------------
// Projetos e keys
// ---------------------------------------------------------------------------

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => api<{ items: Project[] }>("/api/projects").then((r) => r.items),
  });
}

export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api<{ project: Project; apiKey: NewApiKey }>("/api/projects", {
        method: "POST",
        json: { name },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["projects"] }),
  });
}

export function useRenameProject(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api<{ project: Project }>(base(projectId), { method: "PATCH", json: { name } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["projects"] }),
  });
}

export function useDeleteProject(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>(base(projectId), { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["projects"] }),
  });
}

export function useKeys(projectId: string) {
  return useQuery({
    queryKey: ["keys", projectId],
    queryFn: () => api<{ items: ApiKeyInfo[] }>(`${base(projectId)}/keys`).then((r) => r.items),
  });
}

export function useCreateKey(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ apiKey: NewApiKey }>(`${base(projectId)}/keys`, { method: "POST" }).then(
        (r) => r.apiKey,
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["keys", projectId] }),
  });
}

export function useRevokeKey(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (keyId: string) =>
      api<{ apiKey: ApiKeyInfo }>(`${base(projectId)}/keys/${keyId}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["keys", projectId] }),
  });
}

// ---------------------------------------------------------------------------
// Consultas (com polling)
// ---------------------------------------------------------------------------

export function useSummary(projectId: string, period: Period, offset = 0) {
  return useQuery({
    queryKey: ["summary", projectId, period, offset],
    queryFn: () => api<Summary>(`${base(projectId)}/summary${qs(periodWindow(period, offset))}`),
    refetchInterval: offset === 0 ? LIVE_MS : false,
  });
}

export interface LogFilters {
  levels: LogLevel[];
  q: string;
  service: string;
  period: Period;
}

export function useLogs(projectId: string, filters: LogFilters) {
  return useInfiniteQuery({
    queryKey: ["logs", projectId, filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<Page<LogItem>>(
        `${base(projectId)}/logs${qs({
          ...periodWindow(filters.period),
          level: filters.levels.length < 5 ? filters.levels.join(",") : undefined,
          q: filters.q.trim(),
          service: filters.service,
          cursor: pageParam,
          limit: 50,
        })}`,
      ),
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: LIVE_MS,
  });
}

export function useRecentErrors(projectId: string, period: Period) {
  return useQuery({
    queryKey: ["recent-errors", projectId, period],
    queryFn: () =>
      api<Page<LogItem>>(
        `${base(projectId)}/logs${qs({ ...periodWindow(period), level: "error,fatal", limit: 5 })}`,
      ).then((r) => r.items),
    refetchInterval: LIVE_MS,
  });
}

export interface TraceFilters {
  status: "" | "ok" | "error";
  service: string;
  period: Period;
  sort?: "recent" | "slowest";
  limit?: number;
}

export function useTraces(projectId: string, filters: TraceFilters) {
  return useInfiniteQuery({
    queryKey: ["traces", projectId, filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<Page<TraceSummary>>(
        `${base(projectId)}/traces${qs({
          ...periodWindow(filters.period),
          status: filters.status,
          service: filters.service,
          sort: filters.sort,
          cursor: pageParam,
          limit: filters.limit ?? 50,
        })}`,
      ),
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: LIVE_MS,
  });
}

export function useTrace(projectId: string, traceId: string) {
  return useQuery({
    queryKey: ["trace", projectId, traceId],
    queryFn: () => api<TraceDetail>(`${base(projectId)}/traces/${traceId}`),
  });
}

export function useMetrics(projectId: string) {
  return useQuery({
    queryKey: ["metrics", projectId],
    queryFn: () => api<{ items: MetricInfo[] }>(`${base(projectId)}/metrics`).then((r) => r.items),
    refetchInterval: LIVE_MS,
  });
}

/** Quantos intervalos cada período mostra no gráfico (12, como no design). */
const BUCKETS = 12;

export function useMetricSeries(projectId: string, name: string, period: Period, by?: string) {
  return useQuery({
    queryKey: ["metric", projectId, name, period, by],
    queryFn: () =>
      api<MetricSeries>(
        `${base(projectId)}/metrics/${encodeURIComponent(name)}${qs({
          ...periodWindow(period),
          buckets: BUCKETS,
          by,
        })}`,
      ),
    refetchInterval: LIVE_MS,
  });
}

/** Mapa de serviços do período (M13). */
export function useServiceMap(projectId: string, period: Period) {
  return useQuery({
    queryKey: ["service-map", projectId, period],
    queryFn: () => api<ServiceMap>(`${base(projectId)}/service-map${qs(periodWindow(period))}`),
    refetchInterval: LIVE_MS,
  });
}
