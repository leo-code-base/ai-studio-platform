import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiTestApi } from "@/api";
import type { ApiEndpoint, ApiSavedCase, ApiSuiteStep, ApiWorkspaceResponse, HttpMethod } from "@/api/types";
import { useAsync } from "@/hooks/useAsync";
import { useApp } from "@/store/app";
import { Btn, Card, Field, Input, Modal, Select } from "@/components/ui";
import { confirmDelete } from "@/lib/confirm";
import { MonacoEditor } from "@/components/business/MonacoEditor";
import { ApiDirectory } from "@/components/business/api/ApiDirectory";
import { EnvironmentPicker } from "@/components/business/api/EnvironmentPicker";
import { RequestEditor } from "@/components/business/api/RequestEditor";
import { ResponsePanel } from "@/components/business/api/ResponsePanel";
import { RuntimeVariables } from "@/components/business/api/RuntimeVariables";
import { cloneRequest, emptyRequest, emptyWorkspace, normalizeRequest, requestFor, splitUrl, variableNames } from "@/lib/api-workspace";

export function ApiWorkspace() {
  const { projectId, toast, projectRole, isAdmin } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(apiTestApi.workspace, [projectId], emptyWorkspace);
  const [request, setRequest] = useState<ApiSuiteStep>(emptyRequest);
  const [selected, setSelected] = useState("");
  const [apiId, setApiId] = useState("");
  const [caseId, setCaseId] = useState("");
  const [caseLabel, setCaseLabel] = useState("");
  const [module, setModule] = useState("未分组");
  const [environmentId, setEnvironmentId] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [response, setResponse] = useState<ApiWorkspaceResponse | null>(null);
  const [requestError, setRequestError] = useState("");
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [caseName, setCaseName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [yaml, setYaml] = useState("");
  const initialProject = useRef("");
  const writable = isAdmin || projectRole !== "只读";
  const environment = data.environments.find((item) => item.id === environmentId);
  const required = variableNames([request], environment?.variables);
  const changeRequest = (next: ApiSuiteStep) => { setRequest(next); setDirty(true); setResponse(null); };
  const allowSwitch = () => !dirty || window.confirm("当前修改尚未保存，确定切换吗？");
  const pick = (item: ApiEndpoint | ApiSavedCase, isCase: boolean) => {
    if (!allowSwitch()) return;
    if (isCase) {
      const row = item as ApiSavedCase;
      setRequest(cloneRequest(row.request)); setApiId(row.apiId); setCaseId(row.id); setCaseLabel(row.name);
    } else {
      const row = item as ApiEndpoint;
      setRequest(requestFor(row, data.suites)); setApiId(row.id); setCaseId(""); setCaseLabel("");
    }
    setModule(item.module); setBaseUrl(item.baseUrl ?? ""); setSelected(item.id); setResponse(null); setRequestError(""); setDirty(false);
  };
  useEffect(() => {
    if (loading || initialProject.current === projectId) return;
    initialProject.current = projectId;
    setVariables({}); setResponse(null); setEnvironmentId(data.environments[0]?.id ?? "");
    const path = params.get("path");
    const match = data.definitions.find((item) => item.id === params.get("apiId") || (item.path === path && item.method === params.get("method")));
    if (match || (!path && data.definitions[0])) pick(match ?? data.definitions[0], false);
    else if (path) { const url = splitUrl(path); setBaseUrl(url.baseUrl); setRequest({ ...emptyRequest(), ...url, name: "接口调试", method: (params.get("method") ?? "GET") as HttpMethod }); setApiId(""); setCaseId(""); setSelected(""); }
    // 项目载入时初始化一次，之后保留正在编辑的请求。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, projectId]);
  const send = async () => {
    setSending(true); setRequestError(""); setResponse(null);
    try {
      const next = normalizeRequest(request);
      const result = await apiTestApi.sendWorkspace({ request: next, baseUrl, environmentId, variables });
      setResponse(result); setVariables((current) => ({ ...current, ...result.variables }));
    } catch (e) { setRequestError(e instanceof Error ? e.message : "发送失败"); } finally { setSending(false); }
  };
  const save = async (asCase: boolean) => {
    setSaving(true);
    try {
      const next = normalizeRequest(request);
      const input = { name: asCase ? (caseName ?? (caseLabel || next.name)) : next.name, module, apiId, baseUrl: environment?.baseUrl || baseUrl, request: next };
      if (!input.name.trim()) throw new Error("请填写名称");
      if (asCase) {
        let linkedApi = apiId;
        if (!linkedApi) { const created = await apiTestApi.saveInterface({ ...input, name: next.name }); linkedApi = created.id; setApiId(created.id); }
        const saved = await apiTestApi.saveCase({ ...input, apiId: linkedApi }, caseName === null ? caseId || undefined : undefined);
        setCaseId(saved.id); setCaseLabel(saved.name); setSelected(saved.id); setRequest(cloneRequest(saved.request)); setCaseName(null);
      } else {
        const saved = await apiTestApi.saveInterface(input, apiId || undefined);
        setApiId(saved.id); setSelected(saved.id); setCaseId(""); setCaseLabel(""); if (saved.request) setRequest(cloneRequest(saved.request));
      }
      setDirty(false); reload(); toast(asCase ? "调试用例已保存" : "接口已保存");
    } catch (e) { toast(e instanceof Error ? e.message : "保存失败"); } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!confirmDelete(caseId ? caseLabel : request.name)) return;
    try { if (caseId) await apiTestApi.removeCase(caseId); else if (apiId) await apiTestApi.remove(apiId); setDirty(false); setApiId(""); setCaseId(""); setSelected(""); setRequest(emptyRequest()); reload(); toast("已删除"); } catch (e) { toast(e instanceof Error ? e.message : "删除失败"); }
  };
  const newInterface = () => { if (!allowSwitch()) return; setRequest(emptyRequest()); setSelected(""); setApiId(""); setCaseId(""); setModule("未分组"); setDirty(false); setResponse(null); };
  const doImport = async () => {
    setSaving(true);
    try { const added = await apiTestApi.importYaml(yaml); setImporting(false); setYaml(""); reload(); toast(`已导入 ${added.length} 个接口`); }
    catch (e) { toast(e instanceof Error ? e.message : "导入失败"); } finally { setSaving(false); }
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white p-3">
      <div className="flex items-center gap-2"><EnvironmentPicker environments={data.environments} value={environmentId} onChange={(id) => { setEnvironmentId(id); setVariables({}); setResponse(null); }} onSaved={reload} /><span className="text-xs text-ink-500 truncate max-w-xs">{environment?.baseUrl || "选择环境，一次配置复用所有接口"}</span></div>
      <div className="flex gap-2"><Btn v="secondary" onClick={() => navigate(`/project/${projectId}/api/docs${apiId ? `?apiId=${encodeURIComponent(apiId)}` : ""}`)}>接口文档</Btn><Btn v="ghost" onClick={async () => { try { await apiTestApi.clearSession(); setVariables({}); setResponse(null); toast("调试会话已清除"); } catch { /* 统一请求层已提示 */ } }}>清除调试会话</Btn><Btn v="secondary" onClick={() => navigate(`/project/${projectId}/api/suites`)}>测试场景</Btn></div>
    </div>
    {error && <Card><div role="alert" className="text-rose-600 text-sm">{error}</div><Btn v="secondary" onClick={reload}>重新加载</Btn></Card>}
    <div className="grid grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
      <ApiDirectory definitions={data.definitions} cases={data.cases} selected={selected} onPick={pick} onNew={newInterface} onImport={() => setImporting(true)} />
      <div className="min-w-0 space-y-4">
        {loading ? <Card><div className="h-48 animate-pulse bg-ink-50 rounded-lg" /></Card> : <>
          <Card>
            <div className="flex flex-wrap items-center gap-2 mb-4"><Input aria-label="接口名称" className="flex-1 min-w-40 font-medium" value={caseId ? caseLabel : request.name} onChange={(e) => { if (caseId) { setCaseLabel(e.target.value); setDirty(true); } else changeRequest({ ...request, name: e.target.value }); }} /><Input aria-label="接口分组" className="w-32" value={module} onChange={(e) => { setModule(e.target.value); setDirty(true); }} /><Btn v="secondary" disabled={!writable} loading={saving} onClick={() => void save(false)}>保存接口{dirty ? " *" : ""}</Btn><Btn v="secondary" disabled={!writable} onClick={() => caseId ? void save(true) : setCaseName(`${request.name} · 正常请求`)}>{caseId ? "保存用例" : "保存为用例"}</Btn>{(apiId || caseId) && <Btn v="danger" disabled={!writable} onClick={() => void remove()}>{caseId ? "删除用例" : "删除接口"}</Btn>}{caseId && <Btn v="ghost" onClick={() => navigate(`/project/${projectId}/api/suites?caseId=${encodeURIComponent(caseId)}`)}>添加到场景</Btn>}</div>
            {!environmentId && <div className="mb-3"><Input aria-label="自定义服务地址" className="w-full font-mono" value={baseUrl} onChange={(e) => { setBaseUrl(e.target.value); setDirty(true); }} placeholder="服务地址，例如 https://www.leoenglish.vip" /></div>}
            <div className="flex gap-2"><Select aria-label="请求方法" opts={["GET", "POST", "PUT", "PATCH", "DELETE"]} className="w-28" value={request.method} onChange={(e) => changeRequest({ ...request, method: e.target.value as HttpMethod })} /><Input aria-label="接口路径" className="flex-1 min-w-0 font-mono" value={request.path} onChange={(e) => changeRequest({ ...request, path: e.target.value })} placeholder="/api/mini/me" /><Btn loading={sending} onClick={() => void send()}>发送</Btn></div>
          </Card>
          {!!required.length && <Card title="运行时变量"><RuntimeVariables names={required} values={variables} onChange={setVariables} /></Card>}
          <RequestEditor key={selected || "new"} value={request} onChange={changeRequest} />
          <ResponsePanel response={response} sending={sending} error={requestError} />
        </>}
      </div>
    </div>
    <Modal open={caseName !== null} title="保存为调试用例" onClose={() => setCaseName(null)} footer={<><Btn v="secondary" onClick={() => setCaseName(null)}>取消</Btn><Btn loading={saving} onClick={() => void save(true)}>保存用例</Btn></>}><Field label="用例名称" hint="同一接口可以保存正常、错误密码、未登录等多个用例，分别配置参数和断言。"><Input aria-label="用例名称" className="w-full" value={caseName ?? ""} onChange={(e) => setCaseName(e.target.value)} /></Field></Modal>
    <Modal open={importing} title="导入 OpenAPI" width="max-w-2xl" onClose={() => setImporting(false)} footer={<><Btn v="secondary" onClick={() => setImporting(false)}>取消</Btn><Btn loading={saving} onClick={doImport}>导入接口</Btn></>}><Field label="OpenAPI 文档"><MonacoEditor language="yaml" height={320} value={yaml} onChange={setYaml} /></Field></Modal>
  </div>;
}
