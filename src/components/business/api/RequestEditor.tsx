import { useState } from "react";
import type { ApiBodyMode, ApiRequestEditorProps } from "@/api/types";
import { Btn, Input, Select, Textarea } from "@/components/ui";
import { cx } from "@/lib/cx";
import { KeyValues } from "./KeyValues";
import { AssertionsEditor } from "./AssertionsEditor";
import { ExtractorsEditor } from "./ExtractorsEditor";

const tabs = ["查询参数", "请求体", "请求头", "认证", "断言", "提取变量"];
const modes: Record<string, ApiBodyMode> = { "无请求体": "none", "JSON": "json", "表单（form-urlencoded）": "form", "原始文本": "raw" };
export function RequestEditor({ value, onChange }: ApiRequestEditorProps) {
  const [tab, setTab] = useState("查询参数");
  const [jsonMode, setJsonMode] = useState(false);
  const body = value.body && typeof value.body === "object" && !Array.isArray(value.body) ? value.body as Record<string, unknown> : {};
  const fields = Object.fromEntries(Object.entries(body).map(([key, item]) => [key, typeof item === "string" ? item : JSON.stringify(item)]));
  const jsonText = typeof value.body === "string" ? value.body : JSON.stringify(value.body ?? {}, null, 2);
  const auth = value.headers?.Authorization ?? "";
  return <div className="rounded-lg border border-line bg-white overflow-hidden">
    <div className="flex flex-wrap gap-1 border-b border-line bg-ink-50 px-3 py-2" role="tablist" aria-label="请求配置">
      {tabs.map((name) => <button key={name} role="tab" aria-selected={tab === name} className={cx("px-3 py-2 text-xs rounded-md", tab === name ? "bg-white text-brand-600 shadow-sm" : "text-ink-600 hover:bg-white")} onClick={() => setTab(name)}>{name}{name === "断言" ? ` (${value.assertions.length})` : name === "提取变量" ? ` (${value.extractors?.length ?? 0})` : ""}</button>)}
    </div>
    <div className="p-4 min-h-48">
      {tab === "查询参数" && <KeyValues value={value.query ?? {}} onChange={(query) => onChange({ ...value, query })} />}
      {tab === "请求头" && <KeyValues keyLabel="请求头" value={value.headers ?? {}} onChange={(headers) => onChange({ ...value, headers })} />}
      {tab === "请求体" && <div className="space-y-4">
        <div className="flex items-center justify-between"><Select aria-label="请求体格式" opts={Object.keys(modes)} value={Object.keys(modes).find((name) => modes[name] === (value.bodyType ?? "json"))} onChange={(e) => onChange({ ...value, bodyType: modes[e.target.value], body: modes[e.target.value] === "raw" ? "" : {} })} />{value.bodyType === "json" && <Btn v="ghost" size="sm" onClick={() => setJsonMode(!jsonMode)}>{jsonMode ? "表格编辑" : "JSON 编辑"}</Btn>}</div>
        {value.bodyType === "none" && <div className="py-8 text-center text-xs text-ink-500">此请求不发送请求体</div>}
        {(value.bodyType === "form" || (value.bodyType === "json" && !jsonMode && !Array.isArray(value.body) && typeof value.body !== "string")) && <KeyValues value={fields} onChange={(rows) => onChange({ ...value, body: Object.fromEntries(Object.entries(rows).map(([key, text]) => { if (value.bodyType === "form") return [key, text]; try { return [key, JSON.parse(text) as unknown]; } catch { return [key, text]; } })) })} />}
        {value.bodyType === "json" && (jsonMode || Array.isArray(value.body) || typeof value.body === "string") && <Textarea aria-label="JSON 请求体" className="w-full min-h-48 font-mono text-xs" value={jsonText} spellCheck={false} onChange={(e) => { try { onChange({ ...value, body: JSON.parse(e.target.value) as Record<string, unknown> }); } catch { onChange({ ...value, body: e.target.value }); } }} />}
        {value.bodyType === "raw" && <Textarea aria-label="原始请求体" className="w-full min-h-48 font-mono text-xs" value={String(value.body ?? "")} onChange={(e) => onChange({ ...value, body: e.target.value })} />}
        <div className="text-[11px] text-ink-500">参数可引用 {"{{变量名}}"}。密码与 Token 建议使用运行时变量，保存时常见凭证字段会替换为变量。</div>
      </div>}
      {tab === "认证" && <div className="space-y-3 max-w-lg"><Select aria-label="认证方式" opts={["无认证", "Bearer Token"]} value={auth.startsWith("Bearer ") ? "Bearer Token" : "无认证"} onChange={(e) => { const headers = { ...value.headers }; if (e.target.value === "无认证") delete headers.Authorization; else headers.Authorization = "Bearer {{token}}"; onChange({ ...value, headers }); }} />{auth.startsWith("Bearer ") && <Input aria-label="认证 Token" className="w-full" autoComplete="new-password" value={auth.slice(7)} placeholder="{{token}}" onChange={(e) => onChange({ ...value, headers: { ...value.headers, Authorization: `Bearer ${e.target.value}` } })} />}<p className="text-xs text-ink-600">Cookie 在当前用户、项目和目标站点之间隔离。同站点调试登录后会自动携带 Cookie，无需复制。</p></div>}
      {tab === "断言" && <AssertionsEditor value={value} onChange={onChange} />}
      {tab === "提取变量" && <ExtractorsEditor value={value} onChange={onChange} />}
    </div>
  </div>;
}
