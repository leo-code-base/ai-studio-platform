import type { ApiRequestEditorProps } from "@/api/types";
import { Btn, Input, Select } from "@/components/ui";

const kinds = ["状态码", "JSONPath", "JSONPath存在", "响应体包含", "响应头", "Cookie存在", "响应时间"];
export function AssertionsEditor({ value, onChange }: ApiRequestEditorProps) {
  return <div className="space-y-3">
    <div className="text-xs text-ink-600">每条断言都会显示预期与实际值。JSON 路径示例：$.data.items[0].id。</div>
    {value.assertions.map((item, index) => <div key={index} className="grid grid-cols-[140px_1fr_1fr_auto] gap-2">
      <Select aria-label={`断言类型 ${index + 1}`} opts={kinds} value={item.type} onChange={(e) => onChange({ ...value, assertions: value.assertions.map((a, i) => i === index ? { ...a, type: e.target.value } : a) })} />
      <Input aria-label={`断言路径 ${index + 1}`} value={item.expression} placeholder="字段路径 / 响应头 / Cookie 名" disabled={["状态码", "响应时间", "响应体包含"].includes(item.type)} onChange={(e) => onChange({ ...value, assertions: value.assertions.map((a, i) => i === index ? { ...a, expression: e.target.value } : a) })} />
      <Input aria-label={`断言预期 ${index + 1}`} value={item.expected} placeholder={item.type === "响应时间" ? "< 1000ms" : "预期值"} disabled={["JSONPath存在", "Cookie存在"].includes(item.type)} onChange={(e) => onChange({ ...value, assertions: value.assertions.map((a, i) => i === index ? { ...a, expected: e.target.value } : a) })} />
      <Btn v="danger" size="sm" onClick={() => onChange({ ...value, assertions: value.assertions.filter((_, i) => i !== index) })}>删除</Btn>
    </div>)}
    <Btn v="text" onClick={() => onChange({ ...value, assertions: [...value.assertions, { type: "JSONPath", expression: "$.", expected: "" }] })}>添加断言</Btn>
  </div>;
}
