import type { ApiDocumentOperation } from "@/api/types";
import { Card, Table, Tag } from "@/components/ui";

const locations = { path: "路径", query: "查询", header: "请求头", body: "请求体" };
const authLabels = { unspecified: "未标注", none: "无需认证", bearer: "Bearer Token", cookie: "Cookie" };
export function DocumentPreview({ operation }: { operation: ApiDocumentOperation }) {
  return <div className="space-y-4">
    <Card title={operation.name} extra={<Tag t={operation.method} dot={false} />}><div className="font-mono text-sm text-ink-800 break-all">{operation.baseUrl}{operation.path}</div><div className="flex gap-4 mt-3 text-xs text-ink-600"><span>分组：{operation.module}</span><span>认证：{authLabels[operation.authentication]}{operation.authentication === "cookie" ? ` · ${operation.cookieName}` : ""}</span></div><p className="text-sm text-ink-700 whitespace-pre-wrap mt-4">{operation.description || "暂无接口说明，点击编辑文档补充用途与业务规则。"}</p></Card>
    <Card title="请求参数"><Table cols={["位置", "参数", "类型", "必填", "说明", "来源"]} rows={operation.parameters.map((field) => [locations[field.location], <code key="n">{field.name}</code>, field.type, field.required ? "是" : "否", field.description || "待补充", <Tag key="s" t={field.inferred ? "待确认" : "人工维护"} />])} empty="暂无请求参数" />{operation.inferred && <div className="text-xs text-amber-700 mt-3">类型由示例推断；除路径参数外，未声明的必填规则需人工确认。</div>}</Card>
    {operation.bodyType !== "none" && <Card title={`请求示例 · ${operation.bodyType}`}><pre className="text-xs font-mono bg-ink-50 p-4 rounded-lg whitespace-pre-wrap break-all max-h-80 overflow-auto">{typeof operation.bodyExample === "string" ? operation.bodyExample : JSON.stringify(operation.bodyExample, null, 2)}</pre></Card>}
    <Card title="返回响应">{!operation.responses.length && <div className="text-sm text-ink-500 py-4">尚未补充响应契约。可编辑状态码、字段说明和脱敏示例。</div>}{operation.responses.map((row, index) => <div key={index} className="space-y-3 mb-5"><div className="flex items-center gap-3"><Tag t={row.status} c="blue" /><span className="text-sm font-medium">{row.description}</span><code className="text-xs text-ink-500">{row.contentType}</code></div>{!!row.fields.length && <Table cols={["字段", "类型", "必填", "说明"]} rows={row.fields.map((field) => [field.name, field.type, field.required ? "是" : "否", field.description || "待补充"])} />}{row.example && <pre className="text-xs font-mono bg-ink-50 p-4 rounded-lg whitespace-pre-wrap break-all max-h-80 overflow-auto">{row.example}</pre>}</div>)}</Card>
  </div>;
}
