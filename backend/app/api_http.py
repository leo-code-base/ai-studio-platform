"""可视化请求、断言与提取变量的共享 HTTP 内核。"""
from __future__ import annotations

import json
import re
import time
from typing import Any
from urllib.parse import quote, urlparse

import httpx

VARIABLE = re.compile(r"\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}")
SENSITIVE = re.compile(r"password|passwd|secret|token|authorization|cookie|api.?key|access.?key|session", re.I)


def json_path(body: str, path: str) -> Any:
    if not path.startswith("$"):
        raise ValueError("JSON 路径需以 $ 开头")
    value = json.loads(body)
    remaining = path[1:]
    while remaining:
        match = re.match(r"^(?:\.([\w-]+)|\[(\d+)\])", remaining)
        if not match:
            raise ValueError("支持 $.data.items[0].id 形式的路径")
        key = match[1] if match[1] is not None else int(match[2])
        value = value[key]
        remaining = remaining[match.end():]
    return value


def substitute(value: Any, variables: dict[str, str]) -> Any:
    if isinstance(value, dict):
        return {key: substitute(item, variables) for key, item in value.items()}
    if isinstance(value, list):
        return [substitute(item, variables) for item in value]
    if isinstance(value, str):
        return VARIABLE.sub(lambda match: variables[match[1]], value)
    return value


def used_variables(step: dict) -> set[str]:
    fields = {key: step.get(key) for key in ("path", "body", "headers", "query", "assertions")}
    return set(VARIABLE.findall(json.dumps(fields, ensure_ascii=False)))


def required_variables(steps: list[dict]) -> list[str]:
    available, required = set(), set()
    for step in steps:
        required |= used_variables(step) - available
        available |= {row["name"] for row in step.get("extractors", []) if row.get("name")}
    return sorted(required)


def safe_value(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: "***" if SENSITIVE.search(key) else safe_value(item) for key, item in value.items()}
    if isinstance(value, list):
        return [safe_value(item) for item in value]
    return value


def display(value: Any) -> str:
    if isinstance(value, (dict, list, bool)) or value is None:
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def redact(value: str, variables: dict[str, str]) -> str:
    for key, secret in variables.items():
        if SENSITIVE.search(key) and secret:
            value = value.replace(secret, "***")
    return value[:500]


def assertion_results(response: httpx.Response, elapsed: int, assertions: list[dict], variables: dict) -> list[dict]:
    rows = []
    for assertion in assertions:
        kind, expression, expected = (str(assertion.get(key, "")) for key in ("type", "expression", "expected"))
        actual, passed, error = "", False, ""
        try:
            if kind == "状态码":
                actual = str(response.status_code)
                passed = actual == expected
            elif kind in {"JSONPath", "JSONPath存在"}:
                field_value = json_path(response.text, expression)
                actual = "存在" if kind == "JSONPath存在" else display(safe_value(field_value))
                comparison = display(field_value)
                passed = kind == "JSONPath存在" or comparison == expected or (comparison in {"true", "false"} and comparison == expected.lower())
            elif kind == "响应头":
                actual = response.headers.get(expression, "")
                passed = actual == expected
            elif kind == "Cookie存在":
                actual = "存在" if any(item.name == expression for item in response.cookies.jar) else "不存在"
                passed = actual == "存在"
            elif kind == "响应时间":
                actual = str(elapsed)
                match = re.fullmatch(r"\s*(?:<\s*)?(\d+)\s*(?:ms)?\s*", expected)
                passed = bool(match) and elapsed < int(match[1])
            elif kind == "响应体包含":
                actual = "已包含" if expected in response.text else "未包含"
                passed = expected in response.text
            else:
                error = "不支持的断言类型"
        except (ValueError, KeyError, IndexError, TypeError):
            error = "无法读取字段或响应不是有效 JSON"
        sensitive = bool(SENSITIVE.search(expression))
        rows.append({"type": kind, "expression": expression, "expected": "***" if sensitive else redact(expected, variables),
                     "actual": "***" if sensitive else redact(actual, variables), "passed": passed, "error": error})
    return rows


def prepare(step: dict, base_url: str, variables: dict[str, str], validate) -> tuple[dict, str]:
    base_url = base_url.rstrip("/")
    validate(base_url)
    parsed = urlparse(base_url)
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("环境地址不能包含账号、查询参数或片段")
    missing = used_variables(step) - variables.keys()
    if missing:
        raise ValueError("请填写变量：" + "、".join(sorted(missing)))
    filled = substitute(step, variables)
    path = VARIABLE.sub(lambda match: quote(variables[match[1]], safe=""), str(step.get("path", "")))
    if not path.startswith("/") or path.startswith("//") or "\\" in path:
        raise ValueError("接口路径需以 / 开头，不能填写其他主机地址")
    url = base_url + path
    validate(url)
    if not step.get("assertions"):
        raise ValueError("请至少配置一个断言")
    return filled, url


def send_step(client: httpx.Client, step: dict, base_url: str, variables: dict, validate):
    filled, url = prepare(step, base_url, variables, validate)
    mode = filled.get("bodyType", "json")
    payload = filled.get("body")
    options = {"headers": {k: v for k, v in filled.get("headers", {}).items() if k},
               "params": {k: v for k, v in filled.get("query", {}).items() if k}}
    if mode == "form":
        options["data"] = payload or {}
    elif mode == "raw":
        options["content"] = str(payload or "").encode()
    elif mode != "none" and payload is not None:
        options["json"] = payload
    started = time.perf_counter()
    response = client.request(filled["method"], url, **options)
    elapsed = max(1, int((time.perf_counter() - started) * 1000))
    checks = assertion_results(response, elapsed, filled["assertions"], variables)
    extracted = []
    for extractor in filled.get("extractors", []):
        try:
            source, expression = extractor["source"], extractor["expression"]
            if source == "JSONPath":
                value = json_path(response.text, expression)
            elif source == "响应头":
                value = response.headers[expression]
            else:
                value = next(item.value for item in response.cookies.jar if item.name == expression)
            variables[extractor["name"]] = display(value)
            extracted.append({"name": extractor["name"], "passed": True})
        except (ValueError, KeyError, IndexError, TypeError, StopIteration):
            extracted.append({"name": extractor.get("name", ""), "passed": False})
    row = {"name": step["name"], "method": step["method"], "path": step["path"],
           "status": response.status_code, "timeMs": elapsed, "assertionResults": checks,
           "assertionsPassed": sum(item["passed"] for item in checks), "assertionsTotal": len(checks),
           "extractions": extracted, "passed": all(item["passed"] for item in checks + extracted)}
    row["error"] = "" if row["passed"] else "断言或变量提取未通过"
    return response, row


def protect_request(request: dict) -> dict:
    """定义/用例中常见凭证替换成运行时变量。"""
    def protect(value):
        if isinstance(value, dict):
            result = {}
            for key, item in value.items():
                if SENSITIVE.search(key) and isinstance(item, str) and item and "{{" not in item:
                    name = "token" if key.lower() == "authorization" else re.sub(r"[^A-Za-z0-9_]", "_", key)
                    if not name or name[0].isdigit():
                        name = "secret_" + name
                    result[key] = "Bearer {{token}}" if key.lower() == "authorization" and item.startswith("Bearer ") else "{{" + name + "}}"
                else:
                    result[key] = protect(item)
            return result
        if isinstance(value, list):
            return [protect(item) for item in value]
        return value
    result = dict(request)
    for field in ("body", "headers", "query"):
        result[field] = protect(result.get(field, {} if field != "body" else None))
    return result
