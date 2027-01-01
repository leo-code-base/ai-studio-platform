import type { ApiExtractor, ApiRequestEditorProps } from "@/api/types";
import { Btn, Input, Select } from "@/components/ui";

export function ExtractorsEditor({ value, onChange }: ApiRequestEditorProps) {
  const rows = value.extractors ?? [];
  const update = (index: number, patch: Partial<ApiExtractor>) => onChange({ ...value, extractors: rows.map((row, i) => i === index ? { ...row, ...patch } : row) });
  return <div className="space-y-3">
    <div className="text-xs text-ink-600">从响应中取值，后续请求通过 {"{{变量名}}"} 引用。提取值仅在本次调试会话或场景执行中使用。</div>
    {rows.map((row, index) => <div key={index} className="grid grid-cols-[1fr_130px_2fr_auto] gap-2">
      <Input aria-label={`变量名 ${index + 1}`} value={row.name} placeholder="例如 token" onChange={(e) => update(index, { name: e.target.value })} />
      <Select aria-label={`提取来源 ${index + 1}`} opts={["JSONPath", "响应头", "Cookie"]} value={row.source} onChange={(e) => update(index, { source: e.target.value as ApiExtractor["source"] })} />
      <Input aria-label={`提取路径 ${index + 1}`} value={row.expression} placeholder="例如 $.data.token" onChange={(e) => update(index, { expression: e.target.value })} />
      <Btn v="danger" size="sm" onClick={() => onChange({ ...value, extractors: rows.filter((_, i) => i !== index) })}>删除</Btn>
    </div>)}
    <Btn v="text" onClick={() => onChange({ ...value, extractors: [...rows, { name: "", source: "JSONPath", expression: "$." }] })}>添加提取变量</Btn>
  </div>;
}
