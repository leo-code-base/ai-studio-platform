import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiTestApi } from "@/api";
import type { ApiDocumentation, ApiDocumentOperation } from "@/api/types";
import { useAsync } from "@/hooks/useAsync";
import { useApp } from "@/store/app";
import { Btn, Card, Input, Tag } from "@/components/ui";
import { downloadBlob } from "@/lib/download";
import { cx } from "@/lib/cx";
import { DocumentEditor } from "@/components/business/api/DocumentEditor";
import { DocumentPreview } from "@/components/business/api/DocumentPreview";

const empty: ApiDocumentation = { title: "", operations: [], warnings: [], openapi: {}, markdown: "", html: "" };
export function ApiDocuments() {
  const { projectId, toast, isAdmin, projectRole } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(() => apiTestApi.documentation(), [projectId], empty);
  const [active, setActive] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<ApiDocumentOperation | null>(null);
  const [exporting, setExporting] = useState("");
  const initialized = useRef("");
  useEffect(() => {
    if (loading || initialized.current === projectId) return;
    initialized.current = projectId;
    const apiId = params.get("apiId");
    setActive(data.operations.some((item) => item.id === apiId) ? apiId! : data.operations[0]?.id ?? "");
    setSelected(new Set(apiId && data.operations.some((item) => item.id === apiId) ? [apiId] : data.operations.map((item) => item.id)));
  }, [loading, projectId, data.operations, params]);
  const operation = data.operations.find((item) => item.id === active);
  const visible = data.operations.filter((item) => `${item.name} ${item.path} ${item.module}`.toLowerCase().includes(query.toLowerCase()));
  const groups = [...new Set(visible.map((item) => item.module))];
  const toggle = (id: string) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const exportDocument = async (format: "markdown" | "openapi" | "html") => {
    const ids = data.operations.filter((item) => selected.has(item.id)).map((item) => item.id);
    if (!ids.length) { toast("请先勾选需要导出的接口"); return; }
    setExporting(format);
    try { const blob = await apiTestApi.exportDocumentation(format, ids); downloadBlob(`${data.title}-接口文档.${format === "markdown" ? "md" : format === "openapi" ? "json" : "html"}`, blob); toast("接口文档已导出"); }
    catch (e) { toast(e instanceof Error ? e.message : "导出失败"); } finally { setExporting(""); }
  };
  return <div className="space-y-4">
    <Card><div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-sm font-semibold">{data.title || "项目"} · 接口文档</div><div className="text-xs text-ink-500 mt-1">从已保存接口生成，共 {data.operations.length} 个定义；已选择 {selected.size} 个。运行时凭证不会带入文档。</div></div><div className="flex flex-wrap gap-2"><Btn v="secondary" disabled={!selected.size || !!exporting} onClick={() => void exportDocument("markdown")}>导出 Markdown</Btn><Btn v="secondary" disabled={!selected.size || !!exporting} onClick={() => void exportDocument("openapi")}>导出 OpenAPI</Btn><Btn v="secondary" disabled={!selected.size || !!exporting} onClick={() => void exportDocument("html")}>离线 HTML</Btn><Btn loading={loading} onClick={reload}>刷新文档</Btn></div></div></Card>
    {!!data.warnings.length && <Card>{data.warnings.map((warning) => <p key={warning} className="text-xs text-amber-700">{warning}</p>)}</Card>}
    {error && <Card><div role="alert" className="text-rose-600">{error}</div><Btn v="secondary" onClick={reload}>重试</Btn></Card>}
    <div className="grid xl:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
      <Card title="接口目录"><Input aria-label="搜索接口文档" className="w-full mb-3" placeholder="搜索名称、分组、路径" value={query} onChange={(e) => setQuery(e.target.value)} /><div className="flex gap-2 mb-3"><Btn v="text" size="sm" onClick={() => setSelected(new Set(data.operations.map((item) => item.id)))}>全选</Btn><Btn v="ghost" size="sm" onClick={() => setSelected(new Set())}>清空选择</Btn></div><div className="max-h-[65vh] overflow-auto">{groups.map((group) => <div key={group} className="mb-4"><div className="text-xs font-medium text-ink-600 mb-2">{group}</div>{visible.filter((item) => item.module === group).map((item) => <div key={item.id} className={cx("flex items-start gap-2 p-2 rounded-lg mb-1", active === item.id ? "bg-brand-50" : "hover:bg-ink-50")}><input aria-label={`选择导出 ${item.name}`} type="checkbox" className="mt-1" checked={selected.has(item.id)} onChange={() => toggle(item.id)} /><button className="flex-1 min-w-0 text-left" onClick={() => setActive(item.id)}><div className="flex items-center gap-2"><Tag t={item.method} dot={false} /><span className="text-xs truncate">{item.name}</span></div><div className="text-[11px] font-mono text-ink-500 truncate mt-1">{item.path}</div></button></div>)}</div>)}</div></Card>
      <div className="min-w-0 space-y-4">{loading ? <Card><div className="h-64 bg-ink-50 animate-pulse rounded-lg" /></Card> : operation ? <><div className="flex justify-end gap-2"><Btn v="secondary" onClick={() => navigate(`/project/${projectId}/api?apiId=${encodeURIComponent(operation.id)}`)}>调试此接口</Btn><Btn disabled={!isAdmin && projectRole === "只读"} onClick={() => setEditing(operation)}>编辑文档</Btn></div><DocumentPreview operation={operation} /></> : <Card><div className="py-16 text-center text-ink-500">暂无接口文档，请先在接口工作台保存或导入接口。</div><Btn v="secondary" onClick={() => navigate(`/project/${projectId}/api`)}>进入接口工作台</Btn></Card>}</div>
    </div>
    {editing && <DocumentEditor key={editing.id} operation={editing} onClose={() => setEditing(null)} onSaved={reload} />}
  </div>;
}
