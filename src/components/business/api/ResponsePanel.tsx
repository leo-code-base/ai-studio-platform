import { useState } from "react";
import type { ApiWorkspaceResponse } from "@/api/types";
import { Card, Table, Tag } from "@/components/ui";
import { cx } from "@/lib/cx";

export function ResponsePanel({ response, sending, error }: { response: ApiWorkspaceResponse | null; sending: boolean; error: string }) {
  const [tab, setTab] = useState("响应体");
  let body = response?.body ?? "";
  try { body = JSON.stringify(JSON.parse(body), null, 2); } catch { /* HTML/text 原样显示，不执行 */ }
  return <Card title="响应" extra={response ? <div className="flex items-center gap-3 text-xs"><Tag t={`HTTP ${response.status}`} c={response.status < 400 ? "green" : "red"} /><span>{response.timeMs} ms</span><span>{response.sizeKb} KB</span><Tag t={response.passed ? "断言通过" : "断言失败"} /></div> : undefined}>
    {sending && <div className="py-10 text-center text-xs text-ink-500">正在发送请求…</div>}
    {error && <div role="alert" className="text-sm text-rose-600 py-3">{error}</div>}
    {!response && !sending && !error && <div className="py-10 text-center text-ink-500 text-sm">选择接口，填写参数后点击“发送”，在这里查看响应和断言结果。</div>}
    {response && !sending && <>
      <div className="flex gap-2 border-b border-line pb-2 mb-3">{["响应体", "响应头", `断言结果 (${response.assertionsPassed}/${response.assertionsTotal})`, "会话与变量"].map((name) => <button key={name} className={cx("text-xs px-3 py-2 rounded-md", tab === name || (tab.startsWith("断言") && name.startsWith("断言")) ? "bg-brand-50 text-brand-600" : "text-ink-600")} onClick={() => setTab(name)}>{name}</button>)}</div>
      {tab === "响应体" && <pre className="max-h-96 overflow-auto rounded-md bg-ink-50 p-4 text-xs text-ink-800 font-mono whitespace-pre-wrap break-all">{body}</pre>}
      {tab === "响应头" && <Table cols={["响应头", "值"]} rows={Object.entries(response.responseHeaders)} />}
      {tab.startsWith("断言") && <Table cols={["类型", "字段", "预期", "实际", "结果"]} rows={response.assertionResults.map((item) => [item.type, item.expression, item.expected || "-", item.error || item.actual, <Tag key={item.expression} t={item.passed ? "通过" : "失败"} />])} />}
      {tab === "会话与变量" && <div className="space-y-3 text-xs text-ink-600"><div>当前会话 Cookie：{response.cookieNames.join("、") || "无"}（不展示值）</div><Table cols={["提取变量", "结果"]} rows={response.extractions.map((item) => [item.name, <Tag key={item.name} t={item.passed ? "通过" : "失败"} />])} /><div>提取变量在刷新后清空；Cookie 保存在后端临时会话中，可通过“清除调试会话”移除。</div></div>}
    </>}
  </Card>;
}
