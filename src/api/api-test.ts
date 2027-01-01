import { del, get, post, put, download } from "./http";
import type { ApiDocumentation, ApiDocumentSave, ApiEnvironment, ApiSavedCase, ApiWorkspaceSave, ApiWorkspaceResponse, ApiWorkspaceData, ApiDefinitionInput, ApiEndpoint, ApiReport, ApiResponse, ApiSuite, ApiSuiteStep, Assertion, HttpMethod } from "./types";

export const apiTestApi = {
  documentation: (ids?: string[]) => get<ApiDocumentation>(`/api-documentation${ids ? `?ids=${encodeURIComponent(ids.join(","))}` : ""}`),
  saveDocumentation: (id: string, input: ApiDocumentSave) => put<ApiDocumentSave>(`/api-defs/${encodeURIComponent(id)}/documentation`, input),
  exportDocumentation: (format: "markdown" | "openapi" | "html", ids: string[]) => download(`/api-documentation/export?format=${format}&ids=${encodeURIComponent(ids.join(","))}`),
  workspace: async (): Promise<ApiWorkspaceData> => {
    const [definitions, cases, suites, environments] = await Promise.all([get<ApiEndpoint[]>("/api-defs"), get<ApiSavedCase[]>("/api-cases"), get<ApiSuite[]>("/api-suites"), get<ApiEnvironment[]>("/api-environments")]);
    return { definitions, cases, suites, environments };
  },
  saveInterface: (input: ApiWorkspaceSave, id?: string) => id ? put<ApiEndpoint>(`/api-defs/${encodeURIComponent(id)}`, input) : post<ApiEndpoint>("/api-workspace/interfaces", input),
  saveCase: (input: ApiWorkspaceSave, id?: string) => id ? put<ApiSavedCase>(`/api-cases/${encodeURIComponent(id)}`, input) : post<ApiSavedCase>("/api-cases", input),
  removeCase: (id: string) => del<null>(`/api-cases/${encodeURIComponent(id)}`),
  saveEnvironment: (input: Omit<ApiEnvironment, "id">, id?: string) => id ? put<ApiEnvironment>(`/api-environments/${encodeURIComponent(id)}`, input) : post<ApiEnvironment>("/api-environments", input),
  sendWorkspace: (input: { baseUrl: string; environmentId: string; request: ApiSuiteStep; variables: Record<string, string> }) => post<ApiWorkspaceResponse>("/api-workspace/send", input),
  clearSession: () => post<null>("/api-workspace/clear-session"),
  updateSuite: (id: string, input: { name: string; cron: string; count: number; baseUrl: string; environmentId: string; steps: ApiSuiteStep[] }) => put<ApiSuite>(`/api-suites/${encodeURIComponent(id)}`, input),
  definitions: () => get<ApiEndpoint[]>("/api-defs"),
  create: (input: ApiDefinitionInput) => post<ApiEndpoint>("/api-defs", input),
  remove: (id: string) => del<null>(`/api-defs/${encodeURIComponent(id)}`),
  importYaml: (yaml: string, module = "导入") => post<ApiEndpoint[]>("/api-defs/import", { yaml, module }),
  send: (req: {
    method: HttpMethod; url: string; body: string;
    auth?: "admin" | "customer" | "none";
    headers?: Record<string, string>;
    assertions: Assertion[];
  }) => post<ApiResponse>("/api-defs/send", req),
  /** 真实样本探测：替换路径占位、按契约构造请求体（来自 case_runner 运行引擎） */
  sample: (method: string, path: string) =>
    post<{ filledPath: string; query: string; body: Record<string, unknown> | null; auth: string; notes: string[]; known?: boolean }>(
      "/api-defs/sample", { method, path }),
  suites: () => get<ApiSuite[]>("/api-suites"),
  createSuite: (input: { name: string; cron: string; count: number; baseUrl?: string; steps?: ApiSuiteStep[]; environmentId?: string }) => post<ApiSuite>("/api-suites", input),
  runSuite: (id: string, variables: Record<string, string> = {}, environmentId = "") => post<ApiSuite>(`/api-suites/${encodeURIComponent(id)}/run`, { variables, environmentId }),
  reports: () => get<ApiReport[]>("/api-reports"),
};
