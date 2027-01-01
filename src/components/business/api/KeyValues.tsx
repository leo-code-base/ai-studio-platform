import type { ApiKeyValuesProps } from "@/api/types";
import { Btn, Input } from "@/components/ui";

export function KeyValues({ value, onChange, keyLabel = "参数名", valueLabel = "值" }: ApiKeyValuesProps) {
  const rows = Object.entries(value);
  const update = (index: number, key: string, text: string) => onChange(Object.fromEntries(rows.map((row, i) => i === index ? [key, text] : row)));
  return <div className="space-y-2">
    <div className="grid grid-cols-[minmax(100px,1fr)_minmax(140px,2fr)_auto] gap-2 text-xs text-ink-600"><span>{keyLabel}</span><span>{valueLabel}</span><span className="w-14" /></div>
    {!rows.length && <div className="py-5 text-center text-xs text-ink-500">暂无参数，点击下方按钮添加</div>}
    {rows.map(([key, text], index) => <div key={index} className="grid grid-cols-[minmax(100px,1fr)_minmax(140px,2fr)_auto] gap-2">
      <Input aria-label={`${keyLabel} ${index + 1}`} value={key} onChange={(e) => update(index, e.target.value, text)} placeholder="例如 username" />
      <Input aria-label={`${valueLabel} ${index + 1}`} value={text} type={/password|secret|token/i.test(key) && !text.includes("{{") ? "password" : "text"} autoComplete="new-password" onChange={(e) => update(index, key, e.target.value)} placeholder="固定值或 {{变量}}" />
      <Btn v="danger" size="sm" aria-label={`删除参数 ${index + 1}`} onClick={() => onChange(Object.fromEntries(rows.filter((_, i) => i !== index)))}>删除</Btn>
    </div>)}
    <Btn v="text" size="sm" onClick={() => onChange({ ...value, "": "" })}>添加参数</Btn>
  </div>;
}
