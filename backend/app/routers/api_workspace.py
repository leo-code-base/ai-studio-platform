"""接口工作台：环境、调试用例、按用户隔离的内存 Cookie 会话。"""
from collections import OrderedDict
import threading
import time
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException

from ..api_http import send_step, SENSITIVE, protect_request
from ..api_workspace_schemas import EnvironmentSave, WorkspaceSave, WorkspaceSend
from ..api_workspace_store import apply_environment
from ..auth import get_current_user, project_scope, project_editor_scope
from ..logic import uid
from ..models import User
from ..response import ok
from ..schemas import SuiteCreate
from ..store import store
from ..config import settings
from ..api_suite_runner import required_variables
from .testing import validate_target, must_doc

router = APIRouter()
_sessions = OrderedDict()
_sessions_lock = threading.Lock()


def saved_request(body):
    return protect_request(body.request.model_dump())


@router.get("/api-environments")
def environments(pid: str = Depends(project_scope)):
    return ok(store.all("apiEnvironments", pid))


def save_environment(body, pid, item_id):
    validate_target(body.baseUrl)
    if any(SENSITIVE.search(key) and value for key, value in body.variables.items()):
        raise HTTPException(400, "密码、Token 等敏感变量请在运行时填写，不保存到共享环境")
    record = {"id": item_id, "projectId": pid, **body.model_dump()}
    store.put("apiEnvironments", item_id, record)
    return ok(record)


@router.post("/api-environments")
def create_environment(body: EnvironmentSave, pid: str = Depends(project_editor_scope)):
    return save_environment(body, pid, uid("ENV"))


@router.put("/api-environments/{item_id}")
def update_environment(item_id: str, body: EnvironmentSave, pid: str = Depends(project_editor_scope)):
    must_doc("apiEnvironments", item_id, pid)
    return save_environment(body, pid, item_id)


@router.post("/api-workspace/interfaces")
def create_interface(body: WorkspaceSave, pid: str = Depends(project_editor_scope)):
    item_id = uid("API")
    record = {"id": item_id, "projectId": pid, "summary": body.name, "module": body.module,
              "baseUrl": body.baseUrl, "method": body.request.method, "path": body.request.path,
              "request": saved_request(body), "status": "待调试", "source": "手工", "creator": ""}
    store.put("apiDefs", item_id, record)
    return ok(record)


@router.put("/api-defs/{item_id}")
def update_interface(item_id: str, body: WorkspaceSave, pid: str = Depends(project_editor_scope)):
    record = must_doc("apiDefs", item_id, pid)
    record.update(summary=body.name, module=body.module, baseUrl=body.baseUrl,
                  method=body.request.method, path=body.request.path, request=saved_request(body))
    store.put("apiDefs", item_id, record)
    return ok(record)


@router.get("/api-cases")
def cases(pid: str = Depends(project_scope)):
    return ok(store.all("apiCases", pid))


@router.post("/api-cases")
def create_case(body: WorkspaceSave, pid: str = Depends(project_editor_scope)):
    if body.apiId:
        must_doc("apiDefs", body.apiId, pid)
    item_id = uid("AC")
    record = {"id": item_id, "projectId": pid, **body.model_dump(), "request": saved_request(body)}
    store.put("apiCases", item_id, record)
    return ok(record)


@router.put("/api-cases/{item_id}")
def update_case(item_id: str, body: WorkspaceSave, pid: str = Depends(project_editor_scope)):
    must_doc("apiCases", item_id, pid)
    if body.apiId:
        must_doc("apiDefs", body.apiId, pid)
    record = {"id": item_id, "projectId": pid, **body.model_dump(), "request": saved_request(body)}
    store.put("apiCases", item_id, record)
    return ok(record)


@router.delete("/api-cases/{item_id}")
def delete_case(item_id: str, pid: str = Depends(project_editor_scope)):
    must_doc("apiCases", item_id, pid)
    store.delete("apiCases", item_id)
    return ok(None)


@router.put("/api-suites/{item_id}")
def update_suite(item_id: str, body: SuiteCreate, pid: str = Depends(project_editor_scope)):
    record = must_doc("suites", item_id, pid)
    steps = [protect_request(step.model_dump()) for step in body.steps]
    record.update(**{**body.model_dump(), "steps": steps}, count=len(steps), variables=required_variables(steps))
    store.put("suites", item_id, record)
    return ok(record)


@router.post("/api-workspace/send")
def send(body: WorkspaceSend, pid: str = Depends(project_scope), user: User = Depends(get_current_user)):
    base_url, variables = apply_environment(pid, body.environmentId, body.baseUrl, body.variables)
    validate_target(base_url)
    origin = urlparse(base_url)
    key = (user.id, pid, origin.scheme, origin.netloc)
    initial = dict(variables)
    with _sessions_lock:
        now = time.monotonic()
        for old_key, entry in list(_sessions.items()):
            if now - entry["touched"] > 3600:
                del _sessions[old_key]
        session = _sessions.pop(key, {"cookies": httpx.Cookies(), "touched": now, "lock": threading.Lock()})
        _sessions[key] = session
        while len(_sessions) > 128:
            _sessions.popitem(last=False)
    with session["lock"]:
        try:
            with httpx.Client(timeout=settings.api_test_timeout_seconds, follow_redirects=False, cookies=session["cookies"]) as client:
                response, row = send_step(client, body.request.model_dump(), base_url, variables, validate_target)
                session["cookies"] = client.cookies
                session["touched"] = time.monotonic()
        except (ValueError, KeyError) as exc:
            raise HTTPException(400, str(exc)) from exc
        except httpx.HTTPError as exc:
            raise HTTPException(502, f"请求失败：{type(exc).__name__}") from exc
        cookies = session["cookies"]
    return ok({**row, "statusText": response.reason_phrase, "body": response.text,
               "sizeKb": round(len(response.content) / 1024, 2),
               "responseHeaders": {k: "***" if SENSITIVE.search(k) else v for k, v in response.headers.items()},
               "variables": {key: value for key, value in variables.items() if initial.get(key) != value},
               "cookieNames": sorted({item.name for item in cookies.jar})})


@router.post("/api-workspace/clear-session")
def clear_session(pid: str = Depends(project_scope), user: User = Depends(get_current_user)):
    with _sessions_lock:
        for key in list(_sessions):
            if key[:2] == (user.id, pid):
                del _sessions[key]
    return ok(None)
