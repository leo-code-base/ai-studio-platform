"""从已保存定义生成文档，示例推断与人工声明分离。"""
import json
import re
from urllib.parse import parse_qsl, urlsplit, urlunsplit

from .api_http import SENSITIVE
from .api_document_html import render_html

NOTICE = "根据已保存接口生成。示例推断的类型与非路径参数必填性需人工确认；没有响应定义时不推测成功契约。"


def scrub(value, key=""):
    if SENSITIVE.search(key):
        return "{{" + re.sub(r"\W", "_", key) + "}}"
    if isinstance(value, dict):
        return {name: scrub(item, name) for name, item in value.items()}
    if isinstance(value, list):
        return [scrub(item) for item in value]
    return value


def schema_for(value):
    if value is None:
        return {"nullable": True}
    if isinstance(value, bool):
        return {"type": "boolean"}
    if isinstance(value, int):
        return {"type": "integer"}
    if isinstance(value, float):
        return {"type": "number"}
    if isinstance(value, list):
        return {"type": "array", "items": schema_for(value[0]) if value else {}}
    if isinstance(value, dict):
        return {"type": "object", "properties": {name: schema_for(item) for name, item in value.items()}}
    return {"type": "string"}


def schema_fields(fields):
    properties = {}
    for field in fields:
        entry = {"type": field["type"], "description": field.get("description", "")}
        if entry["type"] == "array":
            entry["items"] = {}
        properties[field["name"]] = entry
    result = {"type": "object", "properties": properties}
    required = [field["name"] for field in fields if field.get("required")]
    if required:
        result["required"] = required
    return result


def server_url(value):
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return ""
    # 去掉 userinfo、查询参数及片段，避免凭证出现在导出地址中。
    host = parsed.netloc.rsplit("@", 1)[-1]
    return urlunsplit((parsed.scheme, host, parsed.path.rstrip("/"), "", ""))


def build_operation(api, suites):
    request = api.get("request") or next((step for suite in suites for step in suite.get("steps", []) if step.get("method") == api["method"] and step.get("path") == api["path"]), {})
    metadata = api.get("documentation") or {}
    split = urlsplit(api["path"])
    path = re.sub(r"\{\{(\w+)\}\}", r"{\1}", split.path)
    values = {}
    for name in re.findall(r"\{([^{}]+)\}", path):
        values[("path", name)] = "{{" + name + "}}"
    for name, value in {**dict(parse_qsl(split.query)), **(request.get("query") or {})}.items():
        if name:
            values[("query", name)] = value
    for name, value in (request.get("headers") or {}).items():
        if name and name.lower() not in {"authorization", "content-type", "accept"}:
            values[("header", name)] = value
    body = scrub(request.get("body"))
    if isinstance(body, dict):
        values.update({("body", name): value for name, value in body.items() if name})
    declared = {(field["location"], field["name"]): field for field in metadata.get("parameters", [])}
    parameters = []
    for location, name in dict.fromkeys([*values.keys(), *declared.keys()]):
        manual = declared.get((location, name))
        example = scrub(values.get((location, name), ""), name)
        parameters.append({"name": name, "location": location, "type": manual["type"] if manual else schema_for(values.get((location, name), "")).get("type", "string"),
                           "required": True if location == "path" else bool(manual and manual.get("required")),
                           "description": manual.get("description", "") if manual else "", "example": example,
                           "inferred": not bool(manual)})
    responses = []
    for response in metadata.get("responses", []):
        item = {**response}
        if response.get("example"):
            if response["contentType"] == "application/json":
                item["example"] = json.dumps(scrub(json.loads(response["example"])), ensure_ascii=False, indent=2)
            else:
                item["example"] = response["example"]
        responses.append(item)
    body_type = request.get("bodyType", "json" if request.get("body") is not None else "none")
    if body_type == "none" and any(field["location"] == "body" for field in parameters):
        body_type = "json"
    return {"id": api["id"], "name": api.get("summary", "接口"), "module": api.get("module", "未分组"),
            "method": api["method"], "path": path, "description": metadata.get("description", ""),
            "authentication": metadata.get("authentication", "unspecified"), "cookieName": metadata.get("cookieName", ""),
            "parameters": parameters, "bodyType": body_type, "bodyExample": body,
            "responses": responses, "baseUrl": server_url(api.get("baseUrl", "")),
            "inferred": any(field["inferred"] for field in parameters),
            "missingResponse": not responses}


def openapi_operation(operation):
    result = {"operationId": operation["id"], "summary": operation["name"], "tags": [operation["module"]],
              "description": operation["description"], "responses": {}, "parameters": []}
    for field in operation["parameters"]:
        if field["location"] == "body":
            continue
        schema = {"type": field["type"]}
        if field["type"] == "array":
            schema["items"] = {}
        result["parameters"].append({"name": field["name"], "in": field["location"], "required": field["required"],
                                     "description": field["description"] or ("类型由示例推断，需确认" if field["inferred"] else ""),
                                     "schema": schema, "example": field["example"]})
    fields = [field for field in operation["parameters"] if field["location"] == "body"]
    if operation["bodyType"] != "none":
        content_type = {"form": "application/x-www-form-urlencoded", "raw": "text/plain"}.get(operation["bodyType"], "application/json")
        schema = schema_for(operation["bodyExample"])
        if fields:
            inferred = schema.get("properties", {})
            schema = schema_fields(fields)
            for field in fields:
                if field["inferred"] and field["name"] in inferred:
                    schema["properties"][field["name"]] = inferred[field["name"]]
        result["requestBody"] = {"description": "由已保存请求示例整理，未声明请求体整体必填性", "content": {content_type: {"schema": schema, "example": operation["bodyExample"]}}}
    for response in operation["responses"]:
        entry = {"description": response["description"]}
        content = {}
        if response["fields"]:
            content["schema"] = schema_fields(response["fields"])
        if response.get("example"):
            content["example"] = json.loads(response["example"]) if response["contentType"] == "application/json" else response["example"]
        if content:
            entry["content"] = {response["contentType"]: content}
        result["responses"][response["status"]] = entry
    if not result["responses"]:
        result["responses"] = {"default": {"description": "尚未补充响应契约，请在接口文档中维护状态码、结构和脱敏示例"}}
    if operation["baseUrl"]:
        result["servers"] = [{"url": operation["baseUrl"]}]
    auth = operation["authentication"]
    if auth == "none":
        result["security"] = []
    elif auth == "bearer":
        result["security"] = [{"bearerAuth": []}]
    elif auth == "cookie" and operation["cookieName"]:
        result["security"] = [{"cookie_" + operation["id"]: []}]
    else:
        result["x-authentication-note"] = "认证方式未标注，不能据此认为接口无需认证"
    return result


def cell(value):
    return str(value).replace("|", "\\|").replace("\n", "<br>")


def fenced(value):
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, indent=2)
    fence = "`" * max(3, max((len(match[0]) for match in re.finditer(r"`+", text)), default=0) + 1)
    return f"{fence}\n{text}\n{fence}"


def markdown_for(title, operations, warnings):
    lines = [f"# {title} · 接口文档", "", NOTICE, ""]
    lines += [f"> {warning}" for warning in warnings]
    auth_names = {"unspecified": "未标注", "none": "无需认证", "bearer": "Bearer Token", "cookie": "Cookie"}
    for operation in operations:
        lines += ["", f"## {operation['name']}", "", f"`{operation['method']} {operation['baseUrl']}{operation['path']}`", "", f"分组：{operation['module']}；认证：{auth_names[operation['authentication']]} {operation['cookieName']}", "", operation["description"] or "暂无接口说明", ""]
        if operation["parameters"]:
            lines += ["| 位置 | 参数 | 类型 | 必填 | 说明 | 示例 | 来源 |", "| --- | --- | --- | --- | --- | --- | --- |"]
            lines += ["| " + " | ".join(cell(v) for v in [field["location"], field["name"], field["type"], "是" if field["required"] else "否", field["description"], json.dumps(field["example"], ensure_ascii=False) if isinstance(field["example"], (dict, list)) else field["example"], "示例推断，待确认" if field["inferred"] else "人工维护"]) + " |" for field in operation["parameters"]]
        if operation["bodyType"] != "none":
            lines += ["", "### 请求示例", "", fenced(operation["bodyExample"])]
        lines += ["", "### 响应", ""]
        if not operation["responses"]:
            lines += ["尚未补充响应契约。"]
        for response in operation["responses"]:
            lines += [f"#### {response['status']} · {response['description']}", "", f"内容类型：{response['contentType']}", ""]
            if response["fields"]:
                lines += ["| 字段 | 类型 | 必填 | 说明 |", "| --- | --- | --- | --- |"]
                lines += ["| " + " | ".join(cell(v) for v in [field["name"], field["type"], "是" if field["required"] else "否", field["description"]]) + " |" for field in response["fields"]]
            if response.get("example"):
                lines += ["", fenced(response["example"])]
    return "\n".join(lines) + "\n"


def generate_document(title, definitions, suites, environments):
    operations = [build_operation(item, suites) for item in definitions]
    spec = {"openapi": "3.0.3", "info": {"title": title + " 接口文档", "version": "1.0.0", "description": NOTICE}, "paths": {}, "components": {"securitySchemes": {}}}
    urls = list(dict.fromkeys(url for item in environments if (url := server_url(item.get("baseUrl", "")))))
    if urls:
        spec["servers"] = [{"url": url} for url in urls]
    warnings = []
    for operation in operations:
        path, method = operation["path"], operation["method"].lower()
        if method in spec["paths"].get(path, {}):
            warnings.append(f"{operation['method']} {path} 存在重复定义；OpenAPI 保留首个，页面与 Markdown 仍保留全部。")
            continue
        spec["paths"].setdefault(path, {})[method] = openapi_operation(operation)
        if operation["authentication"] == "bearer":
            spec["components"]["securitySchemes"]["bearerAuth"] = {"type": "http", "scheme": "bearer"}
        elif operation["authentication"] == "cookie" and operation["cookieName"]:
            spec["components"]["securitySchemes"]["cookie_" + operation["id"]] = {"type": "apiKey", "in": "cookie", "name": operation["cookieName"]}
    markdown = markdown_for(title, operations, warnings)
    offline = render_html(title, operations, warnings, NOTICE)
    return {"title": title, "operations": operations, "warnings": warnings, "openapi": spec, "markdown": markdown, "html": offline}
