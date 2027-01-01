import { useState } from "react";
import type { ApiEndpoint, ApiSavedCase } from "@/api/types";
import { Btn, Input, Tag } from "@/components/ui";
import { cx } from "@/lib/cx";

export function ApiDirectory({ definitions, cases, selected, onPick, onNew, onImport }: { definitions: ApiEndpoint[]; cases: ApiSavedCase[]; selected: string; onPick: (item: ApiEndpoint | ApiSavedCase, isCase: boolean) => void; onNew: () => void; onImport: () => void }) {
  const [query, setQuery] = useState("");
  const visible = definitions.filter((item) => `${item.summary} ${item.path} ${item.module} ${cases.filter((row) => row.apiId === item.id).map((row) => row.name).join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const groups = [...new Set(visible.map((item) => item.module || "未分组"))];
  return <aside className="rounded-card border border-line bg-white shadow-card overflow-hidden self-start">
    <div className="p-3 border-b border-line space-y-3"><div className="flex items-center justify-between"><span className="text-sm font-semibold">接口目录</span><Btn size="sm" v="text" onClick={onNew}>新建接口</Btn></div><Input aria-label="搜索接口目录" className="w-full" placeholder="搜索名称、路径或用例" value={query} onChange={(e) => setQuery(e.target.value)} /><Btn v="secondary" size="sm" className="w-full" onClick={onImport}>导入 OpenAPI</Btn></div>
    <div className="max-h-[70vh] overflow-auto p-2">
      {!groups.length && <div className="py-8 px-3 text-xs text-ink-500">暂无接口。新建接口或导入文档开始调试。</div>}
      {groups.map((group) => <div key={group} className="mb-4"><div className="px-2 py-2 text-xs font-medium text-ink-600">{group} · {visible.filter((item) => (item.module || "未分组") === group).length}</div>{visible.filter((item) => (item.module || "未分组") === group).map((item) => <div key={item.id}>
        <button className={cx("w-full text-left rounded-lg px-2 py-2.5 mb-1", selected === item.id ? "bg-brand-50 text-brand-700" : "hover:bg-ink-50 text-ink-800")} onClick={() => onPick(item, false)}><div className="flex items-center gap-2"><Tag t={item.method} dot={false} /><span className="text-xs font-medium truncate">{item.summary}</span></div><div className="mt-1 text-[11px] text-ink-500 truncate font-mono" title={item.path}>{item.path}</div></button>
        {cases.filter((row) => row.apiId === item.id).map((row) => <button key={row.id} className={cx("w-full pl-6 pr-2 py-2 text-left text-xs rounded-md truncate", selected === row.id ? "bg-brand-50 text-brand-700" : "text-ink-600 hover:bg-ink-50")} onClick={() => onPick(row, true)}>用例 · {row.name}</button>)}
      </div>)}</div>)}
      {cases.filter((item) => !item.apiId).map((item) => <button key={item.id} className="w-full px-2 py-2 text-left text-xs text-ink-600" onClick={() => onPick(item, true)}>用例 · {item.name}</button>)}
    </div>
  </aside>;
}
