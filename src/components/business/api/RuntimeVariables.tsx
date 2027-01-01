import { Field, Input } from "@/components/ui";
export function RuntimeVariables({ names, values, onChange }: { names: string[]; values: Record<string, string>; onChange: (value: Record<string, string>) => void }) {
  return <div className="grid sm:grid-cols-2 gap-3">{names.map((name) => <Field key={name} label={name === "username" ? "账号（username）" : name === "password" ? "密码（password）" : name}><Input aria-label={`运行变量 ${name}`} className="w-full" value={values[name] ?? ""} type={/password|token|secret|cookie/i.test(name) ? "password" : "text"} autoComplete="new-password" onChange={(e) => onChange({ ...values, [name]: e.target.value })} placeholder="仅在当前页面使用，不保存" /></Field>)}</div>;
}
