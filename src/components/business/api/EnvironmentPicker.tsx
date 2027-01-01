import { useState } from "react";
import { apiTestApi } from "@/api";
import type { ApiEnvironment } from "@/api/types";
import { Btn, Field, Input, Modal } from "@/components/ui";
import { useApp } from "@/store/app";
import { KeyValues } from "./KeyValues";

export function EnvironmentPicker({ environments, value, onChange, onSaved }: { environments: ApiEnvironment[]; value: string; onChange: (id: string) => void; onSaved: () => void }) {
  const { toast } = useApp();
  const [editing, setEditing] = useState<Partial<ApiEnvironment> | null>(null);
  const [saving, setSaving] = useState(false);
  const current = environments.find((item) => item.id === value);
  const save = async () => {
    if (!editing?.name?.trim() || !editing.baseUrl?.trim()) { toast("请填写环境名称和服务地址"); return; }
    setSaving(true);
    try {
      const saved = await apiTestApi.saveEnvironment({ name: editing.name, baseUrl: editing.baseUrl, variables: Object.fromEntries(Object.entries(editing.variables ?? {}).filter(([key]) => key)) }, editing.id);
      onSaved(); onChange(saved.id); setEditing(null); toast("环境已保存");
    } catch (e) { toast(e instanceof Error ? e.message : "保存失败"); } finally { setSaving(false); }
  };
  return <>
    <select aria-label="运行环境" className="h-9 rounded-lg border border-line bg-white px-3 text-xs text-ink-700 max-w-56" value={value} onChange={(e) => onChange(e.target.value)}><option value="">自定义地址</option>{environments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    <Btn v="ghost" onClick={() => setEditing(current ? { ...current } : { name: "测试环境", baseUrl: "", variables: {} })}>环境管理</Btn>
    <Modal open={!!editing} title="环境管理" width="max-w-2xl" onClose={() => setEditing(null)} footer={<><Btn v="ghost" onClick={() => setEditing({ name: "", baseUrl: "", variables: {} })}>新增环境</Btn><Btn v="secondary" onClick={() => setEditing(null)}>取消</Btn><Btn loading={saving} onClick={save}>保存环境</Btn></>}>
      <div className="space-y-4">
        <Field label="环境名称"><Input aria-label="环境名称" className="w-full" value={editing?.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="例如：英语项目测试环境" /></Field>
        <Field label="服务地址"><Input aria-label="环境服务地址" className="w-full font-mono" value={editing?.baseUrl ?? ""} onChange={(e) => setEditing({ ...editing, baseUrl: e.target.value })} placeholder="https://www.leoenglish.vip" /></Field>
        <Field label="共享环境变量" hint="适合课程 ID 等非敏感配置。账号密码、Token 请在执行时填写，不保存到共享环境。"><KeyValues keyLabel="变量名" value={editing?.variables ?? {}} onChange={(variables) => setEditing({ ...editing, variables })} /></Field>
      </div>
    </Modal>
  </>;
}
