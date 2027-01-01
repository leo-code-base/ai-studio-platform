"""顺序 HTTP 场景：独立 Cookie 会话，提取变量仅在本次执行生效。"""
from datetime import datetime
from zoneinfo import ZoneInfo
import time

import httpx

from .api_http import required_variables, substitute, prepare, send_step


def run_time_label() -> str:
    return datetime.now(ZoneInfo("Asia/Shanghai")).strftime("%Y/%m/%d %H:%M:%S")


def execute_suite(suite, variables, validate, evaluate=None, timeout=15, transport=None):
    steps = suite.get("steps") or []
    if not steps:
        raise ValueError("场景未配置执行步骤，不能执行")
    if len(steps) > 20:
        raise ValueError("单次场景最多执行 20 个步骤")
    variables = dict(variables)
    missing = [name for name in required_variables(steps) if not variables.get(name)]
    if missing:
        raise ValueError("请填写执行变量：" + "、".join(missing))
    base = str(suite.get("baseUrl", ""))
    # 发送前校验静态路径，变量路径则使用无特殊字符的占位校验。
    from .api_http import VARIABLE
    for step in steps:
        mock_vars = {name: "value" for name in VARIABLE.findall(str(step))}
        prepare(step, base, {**mock_vars, **variables}, validate)
    results, stopped = [], False
    with httpx.Client(timeout=timeout, follow_redirects=False, transport=transport) as client:
        for step in steps:
            if stopped:
                results.append({"name": step["name"], "method": step["method"], "path": step["path"],
                                "status": 0, "timeMs": 0, "passed": False, "skipped": True,
                                "assertionsPassed": 0, "assertionsTotal": len(step["assertions"]),
                                "error": "前置步骤失败，未执行"})
                continue
            started = time.perf_counter()
            try:
                _, row = send_step(client, step, base, variables, validate)
            except (httpx.HTTPError, ValueError, KeyError) as exc:
                row = {"name": step["name"], "method": step["method"], "path": step["path"],
                       "status": 0, "timeMs": max(1, int((time.perf_counter() - started) * 1000)),
                       "passed": False, "assertionsPassed": 0, "assertionsTotal": len(step["assertions"]),
                       "error": f"请求或变量异常：{type(exc).__name__}"}
            results.append(row)
            if not row["passed"] and step.get("stopOnFailure", True):
                stopped = True
    return results
