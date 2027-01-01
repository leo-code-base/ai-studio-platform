import { useState } from "react";
import { apiTestApi } from "@/api";
import type { ApiDocumentOperation, ApiDocumentSave, ApiDocumentResponse } from "@/api/types";
import { Btn, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { useApp } from "@/store/app";
import { DocumentFields } from "./DocumentFields";

const authLabels: Record<ApiDocumentSave["authentication"], string> = { unspecified: "未标注", none: "无需认证", bearer: "Bearer Token", cookie: "Cookie" };
export function DocumentEditor({ operation, onClose, onSaved }: { operation: ApiDocumentOperation; onClose: () => void; onSaved: () => void }) {
  const { toast } = useApp();
  const [value, setValue] = useState<ApiDocumentSave>({ description: operation.description, authentication: operation.authentication, cookieName: operation.cookieName, parameters: operation.parameters.map(({ name, type, required, description, location }) => ({ name, type, required, description, location })), responses: JSON.parse(JSON.stringify(operation.responses)) as ApiDocumentResponse[] });
  const [saving, setSaving] = useState(false);
  const response = (index: number, patch: Partial<ApiDocumentResponse>) => setValue({ ...value, responses: value.responses.map((row, i) => i === index ? { ...row, ...patch } : row) });
  const save = async () => {
    if (value.parameters.some((field) => !field.name.trim()) || value.responses.some((row) => row.fields.some((field) => !field.name.trim()))) { toast("请填写字段名，或移除空字段"); return; }
    setSaving(true);
    try { await apiTestApi.saveDocumentation(operation.id, value); toast("接口文档已保存"); onSaved(); onClose(); }
    catch (e) { toast(e instanceof Error ? e.message : "保存失败"); } finally { setSaving(false); }
  };
  return <Modal open title={`编辑接口文档 · ${operation.name}`} width="max-w-4xl" onClose={onClose} footer={<><Btn v="secondary" onClick={onClose}>取消</Btn><Btn loading={saving} onClick={() => void save()}>保存文档</Btn></>}>
    <div className="space-y-5">
      <Field label="接口说明"><Textarea aria-label="接口文档说明" className="w-full h-24" value={value.description} onChange={(e) => setValue({ ...value, description: e.target.value })} placeholder="用途、前置条件、业务限制及异常情况" /></Field>
      <Field label="认证方式"><div className="flex gap-2"><Select aria-label="文档认证方式" opts={Object.values(authLabels)} value={authLabels[value.authentication]} onChange={(e) => setValue({ ...value, authentication: (Object.keys(authLabels) as ApiDocumentSave["authentication"][]).find((key) => authLabels[key] === e.target.value) ?? "unspecified" })} />{value.authentication === "cookie" && <Input aria-label="认证Cookie名称" placeholder="例如 english_admin" value={value.cookieName} onChange={(e) => setValue({ ...value, cookieName: e.target.value })} />}</div></Field>
      <Field label="请求字段" hint="初始字段从请求示例推断；保存即确认填写的类型和必填规则。path 参数在 OpenAPI 中必须必填。"><DocumentFields parameters rows={value.parameters} onChange={(parameters) => setValue({ ...value, parameters })} /></Field>
      <div className="border-t border-line pt-4"><div className="flex items-center justify-between mb-3"><h3 className="text-sm font-semibold">响应定义</h3><Btn v="text" size="sm" onClick={() => setValue({ ...value, responses: [...value.responses, { status: "200", description: "请求成功", contentType: "application/json", fields: [], example: "" }] })}>添加响应</Btn></div>
        {!value.responses.length && <div className="text-xs text-ink-500 py-3">尚未定义响应，不会自动将测试断言当作响应契约。</div>}
        {value.responses.map((row, index) => <div key={index} className="border border-line rounded-lg p-3 mb-3 space-y-3"><div className="flex gap-2"><Input aria-label={`响应状态码 ${index + 1}`} className="w-24" value={row.status} placeholder="200" onChange={(e) => response(index, { status: e.target.value })} /><Input aria-label={`响应说明 ${index + 1}`} className="flex-1" value={row.description} placeholder="响应说明" onChange={(e) => response(index, { description: e.target.value })} /><Select aria-label={`响应内容类型 ${index + 1}`} opts={["application/json", "text/plain", "text/html"]} value={row.contentType} onChange={(e) => response(index, { contentType: e.target.value as ApiDocumentResponse["contentType"] })} /><Btn v="danger" size="sm" onClick={() => setValue({ ...value, responses: value.responses.filter((_, i) => i !== index) })}>移除响应</Btn></div><Field label="响应字段（顶层）"><DocumentFields rows={row.fields} onChange={(fields) => response(index, { fields: fields.map(({ name, type, required, description }) => ({ name, type, required, description })) })} /></Field><Field label="脱敏响应示例" hint="手工填写文档示例，不会自动读取或保存线上返回的数据。"><Textarea aria-label={`响应示例 ${index + 1}`} className="w-full h-32 font-mono text-xs" value={row.example} onChange={(e) => response(index, { example: e.target.value })} placeholder={'{ "ok": true }'} /></Field></div>)}
      </div>
    </div>
  </Modal>;
}
