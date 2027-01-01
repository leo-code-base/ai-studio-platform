import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiTestApi } from "@/api";
import type { ApiSuite, ApiSuiteStep } from "@/api/types";
import { useAsync } from "@/hooks/useAsync";
import { useApp } from "@/store/app";
import { Btn, Card, Input, Modal, Tag } from "@/components/ui";
import { cx } from "@/lib/cx";
import { EnvironmentPicker } from "@/components/business/api/EnvironmentPicker";
import { RequestEditor } from "@/components/business/api/RequestEditor";
import { RuntimeVariables } from "@/components/business/api/RuntimeVariables";
import { cloneRequest, emptyRequest, emptyWorkspace, normalizeRequest, requestFor, variableNames } from "@/lib/api-workspace";

export function ApiSuites() {
  const { projectId, toast, startTrackedTask, finishTask, isAdmin, projectRole } = useApp();
  const { data, loading, error, reload } = useAsync(apiTestApi.workspace, [projectId], emptyWorkspace);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [scene, setScene] = useState<ApiSuite>({ id: "", name: "新建测试场景", count: 0, cron: "", lastResult: "未执行", status: "启用", steps: [], baseUrl: "", environmentId: "" });
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const initialized = useRef("");
  const steps = scene.steps ?? [];
  const current = steps[active];
  const environment = data.environments.find((item) => item.id === scene.environmentId);
  const names = variableNames(steps, environment?.variables);
  const writable = isAdmin || projectRole !== "只读";
  const choose = (item: ApiSuite) => { if (dirty && !window.confirm("当前修改尚未保存，确定切换场景吗？")) return; setScene(JSON.parse(JSON.stringify(item)) as ApiSuite); setActive(0); setDirty(false); setVariables({}); };
  const newScene = () => { if (dirty && !window.confirm("当前修改尚未保存，确定新建场景吗？")) return; setScene({ id: "", name: "新建测试场景", count: 0, cron: "", lastResult: "未执行", status: "启用", steps: [], baseUrl: "", environmentId: data.environments[0]?.id ?? "" }); setActive(0); setDirty(false); };
  useEffect(() => {
    if (loading || initialized.current === projectId) return;
    initialized.current = projectId;
    const incoming = data.cases.find((item) => item.id === params.get("caseId"));
    if (incoming) { setScene({ id: "", name: `${incoming.name} · 场景`, count: 1, cron: "", lastResult: "未执行", status: "启用", steps: [cloneRequest(incoming.request)], baseUrl: incoming.baseUrl, environmentId: data.environments[0]?.id ?? "" }); setDirty(true); }
    else if (data.suites[0]) choose(data.suites[0]);
    else newScene();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, projectId]);
  const update = (patch: Partial<ApiSuite>) => { setScene({ ...scene, ...patch }); setDirty(true); };
  const changeStep = (next: ApiSuiteStep) => update({ steps: steps.map((step, i) => i === active ? next : step) });
  const add = (key: string) => {
    if (!key) return;
    let step = emptyRequest();
    if (key.startsWith("api:")) { const item = data.definitions.find((row) => row.id === key.slice(4)); if (!item) return; step = requestFor(item, data.suites); }
    if (key.startsWith("case:")) { const item = data.cases.find((row) => row.id === key.slice(5)); if (!item) return; step = { ...cloneRequest(item.request), name: item.name }; }
    update({ steps: [...steps, step] }); setActive(steps.length);
  };
  const move = (index: number, direction: number) => {
    const next = [...steps]; const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]]; update({ steps: next }); setActive(target);
  };
  const save = async (): Promise<ApiSuite> => {
    if (!scene.name.trim()) throw new Error("请填写场景名称");
    if (!steps.length) throw new Error("请先从接口或用例目录添加步骤");
    setSaving(true);
    try {
      const input = { name: scene.name, cron: "", count: steps.length, baseUrl: scene.baseUrl ?? "", environmentId: scene.environmentId ?? "", steps: steps.map(normalizeRequest) };
      const saved = scene.id ? await apiTestApi.updateSuite(scene.id, input) : await apiTestApi.createSuite(input);
      setScene(saved); setDirty(false); reload(); return saved;
    } finally { setSaving(false); }
  };
  const saveClick = async () => { try { await save(); toast("测试场景已保存"); } catch (e) { toast(e instanceof Error ? e.message : "保存失败"); } };
  const run = async () => {
    setRunning(true);
    const task = startTrackedTask(`场景执行 · ${scene.name}`);
    try {
      const saved = dirty || !scene.id ? await save() : scene;
      const result = await apiTestApi.runSuite(saved.id, variables, scene.environmentId ?? "");
      setScene(result); reload(); finishTask(task, result.lastResult === "成功");
      toast(`场景执行${result.lastResult}，可查看逐步报告`);
    } catch (e) { finishTask(task, false); toast(e instanceof Error ? e.message : "执行失败"); }
    finally { setRunning(false); setRunOpen(false); setVariables({}); }
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white p-3"><div className="flex items-center gap-2"><EnvironmentPicker environments={data.environments} value={scene.environmentId ?? ""} onChange={(environmentId) => { update({ environmentId }); setVariables({}); }} onSaved={reload} /><span className="text-xs text-ink-500">步骤按顺序执行，共享 Cookie 和提取变量</span></div><Btn v="secondary" onClick={() => navigate(`/project/${projectId}/api/reports`)}>执行报告</Btn></div>
    {error && <Card><div role="alert" className="text-rose-600 text-sm">{error}</div><Btn v="secondary" onClick={reload}>重新加载</Btn></Card>}
    <div className="grid xl:grid-cols-[240px_minmax(0,1fr)] gap-4">
      <Card title="测试场景" extra={<Btn v="text" size="sm" disabled={!writable} onClick={newScene}>新建</Btn>}><Input aria-label="搜索测试场景" className="w-full mb-3" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索场景" />{data.suites.filter((item) => item.name.includes(query)).map((item) => <button key={item.id} className={cx("w-full rounded-lg p-3 text-left mb-2", scene.id === item.id ? "bg-brand-50" : "hover:bg-ink-50")} onClick={() => choose(item)}><div className="text-xs font-medium text-ink-800">{item.name}</div><div className="flex justify-between mt-2 text-[11px] text-ink-500"><span>{item.steps?.length ?? item.count} 个步骤</span><Tag t={item.lastResult} /></div></button>)}{!data.suites.length && !loading && <div className="text-xs py-5 text-ink-500">暂无场景。点击新建，再从接口目录添加步骤。</div>}</Card>
      <div className="min-w-0 space-y-4">
        <Card><div className="flex gap-2"><Input aria-label="场景名称" className="flex-1" value={scene.name} onChange={(e) => update({ name: e.target.value })} /><Btn v="secondary" disabled={!writable || running} loading={saving} onClick={() => void saveClick()}>保存场景{dirty ? " *" : ""}</Btn><Btn disabled={!writable || !steps.length} loading={running} onClick={() => setRunOpen(true)}>运行场景</Btn></div>{!scene.environmentId && <Input aria-label="场景服务地址" className="mt-3 w-full font-mono" value={scene.baseUrl ?? ""} placeholder="https://测试域名" onChange={(e) => update({ baseUrl: e.target.value })} />}<div className="text-[11px] text-ink-500 mt-3">先添加接口或已保存用例，再按业务顺序排列。当前支持手动运行，不启用定时调度。</div></Card>
        <div className="grid lg:grid-cols-[240px_minmax(0,1fr)] gap-4 items-start">
          <Card title="执行步骤"><select aria-label="从接口或用例添加步骤" className="w-full h-9 text-xs border border-line rounded-lg mb-3" value="" onChange={(e) => add(e.target.value)} disabled={!writable || steps.length >= 20}><option value="">添加接口 / 用例</option><optgroup label="调试用例">{data.cases.map((item) => <option key={item.id} value={`case:${item.id}`}>{item.name}</option>)}</optgroup><optgroup label="接口目录">{data.definitions.map((item) => <option key={item.id} value={`api:${item.id}`}>{item.method} {item.summary}</option>)}</optgroup><option value="blank">自定义请求</option></select>
            {steps.map((step, index) => <div key={index} className={cx("p-2 rounded-lg border mb-2", active === index ? "border-brand-300 bg-brand-50" : "border-line")}><button className="w-full text-left" onClick={() => setActive(index)}><div className="text-xs font-medium">{index + 1}. {step.name}</div><div className="text-[11px] font-mono text-ink-500 truncate mt-1">{step.method} {step.path}</div></button><div className="flex gap-1 mt-2"><Btn v="ghost" size="sm" disabled={!index} onClick={() => move(index, -1)}>上移</Btn><Btn v="ghost" size="sm" disabled={index === steps.length - 1} onClick={() => move(index, 1)}>下移</Btn><Btn v="danger" size="sm" onClick={() => { update({ steps: steps.filter((_, i) => i !== index) }); setActive(Math.max(0, index - 1)); }}>移除</Btn></div></div>)}
          </Card>
          {current ? <div className="min-w-0 space-y-3"><Card><div className="flex gap-2"><Input aria-label="步骤名称" className="flex-1" value={current.name} onChange={(e) => changeStep({ ...current, name: e.target.value })} /><Btn v="ghost" size="sm" disabled={steps.length >= 20} onClick={() => { update({ steps: [...steps, cloneRequest(current)] }); setActive(steps.length); }}>复制步骤</Btn></div><div className="flex gap-2 mt-3"><select aria-label="步骤请求方法" className="border border-line rounded-lg text-xs px-2" value={current.method} onChange={(e) => changeStep({ ...current, method: e.target.value as ApiSuiteStep["method"] })}>{["GET", "POST", "PUT", "PATCH", "DELETE"].map((method) => <option key={method}>{method}</option>)}</select><Input aria-label="步骤接口路径" className="flex-1 min-w-0 font-mono" value={current.path} onChange={(e) => changeStep({ ...current, path: e.target.value })} /></div><label className="flex gap-2 items-center mt-3 text-xs text-ink-600"><input type="checkbox" checked={current.stopOnFailure !== false} onChange={(e) => changeStep({ ...current, stopOnFailure: e.target.checked })} />此步骤失败后停止执行</label></Card><RequestEditor key={`${scene.id}-${active}`} value={current} onChange={changeStep} /></div> : <Card><div className="py-16 text-center text-ink-500 text-sm">从左侧接口或用例目录添加第一个步骤</div></Card>}
        </div>
      </div>
    </div>
    <Modal open={runOpen} title="运行测试场景" onClose={() => { if (!running) { setRunOpen(false); setVariables({}); } }} footer={<><Btn v="secondary" disabled={running} onClick={() => { setRunOpen(false); setVariables({}); }}>取消</Btn><Btn loading={running} onClick={() => void run()}>开始运行 · {steps.length} 个步骤</Btn></>}><div className="space-y-4"><div className="text-xs text-ink-600">环境：{environment?.name || "自定义地址"} · {environment?.baseUrl || scene.baseUrl || "未配置"}。登录会更新账号会话，请使用专用测试账号。</div><RuntimeVariables names={names} values={variables} onChange={setVariables} />{!names.length && <div className="text-xs text-ink-500">此场景无需额外填写变量。</div>}</div></Modal>
  </div>;
}
