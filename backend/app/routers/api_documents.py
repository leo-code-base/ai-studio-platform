import json
import re
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..api_document_schemas import DocumentSave
from ..api_documentation import generate_document, scrub
from ..auth import project_scope, project_editor_scope
from ..db import get_db
from ..models import Project
from ..response import ok
from ..store import store

router = APIRouter()


def document_data(pid, ids, db):
    definitions = store.all("apiDefs", pid)
    if ids is not None:
        selected = set(filter(None, ids.split(",")))
        available = {item["id"] for item in definitions}
        if not selected or selected - available:
            raise HTTPException(404, "所选接口不存在或不属于当前项目")
        definitions = [item for item in definitions if item["id"] in selected]
    project = db.get(Project, pid)
    return generate_document(project.name if project else pid, definitions, store.all("suites", pid), store.all("apiEnvironments", pid))


@router.get("/api-documentation")
def get_documentation(ids: str | None = None, pid: str = Depends(project_scope), db: Session = Depends(get_db)):
    return ok(document_data(pid, ids, db))


@router.get("/api-documentation/export")
def export_documentation(format: Literal["markdown", "openapi", "html"] = "markdown", ids: str | None = None,
                         pid: str = Depends(project_scope), db: Session = Depends(get_db)):
    data = document_data(pid, ids, db)
    extensions = {"markdown": ("md", "text/markdown"), "openapi": ("json", "application/json"), "html": ("html", "text/html")}
    extension, media_type = extensions[format]
    text = json.dumps(data["openapi"], ensure_ascii=False, indent=2) if format == "openapi" else data[format]
    filename = quote(data["title"] + "-接口文档." + extension)
    return Response(text, media_type=media_type, headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}", "Cache-Control": "no-store"})


@router.put("/api-defs/{item_id}/documentation")
def save_documentation(item_id: str, body: DocumentSave, pid: str = Depends(project_editor_scope)):
    api = store.get("apiDefs", item_id, pid)
    if not api:
        raise HTTPException(404, "接口不存在")
    if body.authentication == "cookie" and not body.cookieName.strip():
        raise HTTPException(400, "请填写认证 Cookie 名称")
    path_names = set(re.findall(r"\{\{?(\w+)\}?\}", api["path"]))
    if any(item.location == "path" and item.name not in path_names for item in body.parameters):
        raise HTTPException(400, "路径参数名称必须与接口路径中的占位符一致")
    names = [(item.location, item.name) for item in body.parameters]
    if len(set(names)) != len(names):
        raise HTTPException(400, "同一位置的参数名不能重复")
    statuses = [item.status for item in body.responses]
    if len(set(statuses)) != len(statuses):
        raise HTTPException(400, "响应状态码不能重复")
    documentation = body.model_dump()
    for response in documentation["responses"]:
        fields = [item["name"] for item in response["fields"]]
        if len(set(fields)) != len(fields):
            raise HTTPException(400, "响应字段不能重复")
        if response["contentType"] == "application/json" and response["example"].strip():
            try:
                response["example"] = json.dumps(scrub(json.loads(response["example"])), ensure_ascii=False, indent=2)
            except ValueError as exc:
                raise HTTPException(400, "响应示例不是有效 JSON") from exc
    api["documentation"] = documentation
    store.put("apiDefs", item_id, api)
    return ok(documentation)
