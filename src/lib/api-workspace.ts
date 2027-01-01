import type { ApiEndpoint, ApiSuite, ApiSuiteStep, ApiWorkspaceData } from "@/api/types";

export const emptyWorkspace: ApiWorkspaceData = { definitions: [], cases: [], suites: [], environments: [] };
export const emptyRequest = (): ApiSuiteStep => ({ name: "新建接口", method: "GET", path: "/", bodyType: "none", body: null, query: {}, headers: {}, extractors: [], assertions: [{ type: "状态码", expression: "-", expected: "200" }], stopOnFailure: true });
export const cloneRequest = (step: ApiSuiteStep): ApiSuiteStep => JSON.parse(JSON.stringify(step)) as ApiSuiteStep;
export function requestFor(api: ApiEndpoint, suites: ApiSuite[]): ApiSuiteStep {
  const template = api.request ?? suites.flatMap((s) => s.steps ?? []).find((s) => s.method === api.method && s.path === api.path);
  return cloneRequest(template ?? { ...emptyRequest(), name: api.summary, method: api.method, path: api.path });
}
export function variableNames(steps: ApiSuiteStep[], environment: Record<string, string> = {}): string[] {
  const available = new Set(Object.keys(environment).filter((key) => environment[key]));
  const required = new Set<string>();
  for (const step of steps) {
    const { path, body, headers, query, assertions } = step;
    for (const match of JSON.stringify({ path, body, headers, query, assertions }).matchAll(/\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g)) {
      if (!available.has(match[1])) required.add(match[1]);
    }
    step.extractors?.forEach((item) => available.add(item.name));
  }
  return [...required].sort((a, b) => a === "username" ? -1 : b === "username" ? 1 : a.localeCompare(b));
}
export function splitUrl(value: string): { baseUrl: string; path: string } {
  try { const url = new URL(value); return { baseUrl: url.origin, path: url.pathname + url.search }; }
  catch { return { baseUrl: "", path: value || "/" }; }
}
export function normalizeRequest(value: ApiSuiteStep): ApiSuiteStep {
  const clean = (rows: Record<string, string> = {}) => Object.fromEntries(Object.entries(rows).filter(([key]) => key.trim()));
  let body = value.body;
  if (value.bodyType === "json" && typeof body === "string") {
    try { body = JSON.parse(body) as Record<string, unknown>; } catch { throw new Error("JSON 请求体格式不正确，请检查后再发送或保存"); }
  }
  return { ...value, body, query: clean(value.query), headers: clean(value.headers) };
}
