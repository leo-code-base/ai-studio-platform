import type { ApiDocumentField, ApiDocumentParameter, ApiDocumentType } from "@/api/types";
import { Btn, Input, Select } from "@/components/ui";

export function DocumentFields({ rows, onChange, parameters = false }: { rows: (ApiDocumentField | ApiDocumentParameter)[]; onChange: (rows: ApiDocumentParameter[]) => void; parameters?: boolean }) {
  const update = (index: number, patch: Partial<ApiDocumentParameter>) => onChange(rows.map((row, i) => ({ location: "body", ...row, ...(i === index ? patch : {}) })) as ApiDocumentParameter[]);
  return <div className="space-y-2">
    {rows.map((row, index) => <div key={index} className="flex flex-wrap items-center gap-2 p-2 border border-line rounded-lg">
      {parameters && <Select aria-label={`参数位置 ${index + 1}`} className="w-24" opts={["path", "query", "header", "body"]} value={(row as ApiDocumentParameter).location} onChange={(e) => update(index, { location: e.target.value as ApiDocumentParameter["location"] })} />}
      <Input aria-label={`文档字段名 ${index + 1}`} className="w-32" value={row.name} placeholder="字段名" onChange={(e) => update(index, { name: e.target.value })} />
      <Select aria-label={`字段类型 ${index + 1}`} className="w-28" opts={["string", "integer", "number", "boolean", "object", "array"]} value={row.type} onChange={(e) => update(index, { type: e.target.value as ApiDocumentType })} />
      <label className="text-xs text-ink-600 flex items-center gap-1"><input type="checkbox" checked={row.required || (parameters && (row as ApiDocumentParameter).location === "path")} disabled={parameters && (row as ApiDocumentParameter).location === "path"} onChange={(e) => update(index, { required: e.target.checked })} />必填</label>
      <Input aria-label={`字段说明 ${index + 1}`} className="flex-1 min-w-36" value={row.description} placeholder="字段含义、取值范围" onChange={(e) => update(index, { description: e.target.value })} />
      <Btn v="danger" size="sm" onClick={() => onChange(rows.filter((_, i) => i !== index).map((item) => ({ location: "body", ...item })) as ApiDocumentParameter[])}>移除</Btn>
    </div>)}
    <Btn v="text" size="sm" onClick={() => onChange([...rows.map((row) => ({ location: "body", ...row })), { name: "", type: "string", required: false, description: "", location: parameters ? "query" : "body" }] as ApiDocumentParameter[])}>添加字段</Btn>
  </div>;
}
