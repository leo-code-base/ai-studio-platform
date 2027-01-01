"""幂等导入 LeoEnglish 首批接口；不读取英语源码，不存储账号或密码。"""
from sqlalchemy import select
from app.db import SessionLocal
from app.models import Project, ProjectMember, User
from app.store import store
from app.api_suite_runner import required_variables

PID = "leoenglish"
BASE = "https://www.leoenglish.vip"


def check(kind, expression, expected=""):
    return {"type": kind, "expression": expression, "expected": expected}


def step(name, method, path, assertions, **kwargs):
    return {"name": name, "method": method, "path": path, "assertions": assertions, **kwargs}


admin_steps = [
    step("管理端登录", "POST", "/admin/login", [check("状态码", "-", "303"), check("响应头", "location", "/admin"), check("Cookie存在", "english_admin")], bodyType="form", body={"username": "{{username}}", "password": "{{password}}"}),
    step("课程管理查询", "GET", "/admin/course-management", [check("状态码", "-", "200"), check("响应体包含", "-", "课程")]),
    step("学习记录查询", "GET", "/api/admin/course-study-records", [check("状态码", "-", "200"), check("JSONPath存在", "$.records")]),
]
student_steps = [
    step("学生登录", "POST", "/api/mini/login", [check("状态码", "-", "200"), check("JSONPath", "$.ok", "True"), check("Cookie存在", "english_session")], body={"username": "{{username}}", "password": "{{password}}"}),
    step("当前学生身份", "GET", "/api/mini/me", [check("状态码", "-", "200"), check("JSONPath", "$.is_logged_in", "True"), check("JSONPath", "$.user.username", "{{username}}")]),
    step("我的课程", "GET", "/api/my-courses", [check("状态码", "-", "200")]),
    step("学习概览", "GET", "/api/learning/overview", [check("状态码", "-", "200"), check("JSONPath存在", "$.grammar_categories")]),
]
public_steps = [step("未登录身份查询", "GET", "/api/mini/me", [check("状态码", "-", "200"), check("JSONPath", "$.is_logged_in", "False")])]

with SessionLocal() as db:
    owner = db.scalar(select(User).where(User.email == "leo"))
    if not owner:
        raise RuntimeError("平台账号 leo 不存在")
    project = db.get(Project, PID)
    if not project:
        project = Project(id=PID, name="LeoEnglish 英语学习", description="线上接口首批接入：管理端只读回归、学生端查询；凭证执行时填写。")
        db.add(project)
        db.flush()
    member = db.scalar(select(ProjectMember).where(ProjectMember.project_id == PID, ProjectMember.user_id == owner.id))
    if not member:
        db.add(ProjectMember(id="PM-leoenglish-owner", project_id=PID, user_id=owner.id, role="管理员"))
    db.commit()

for suffix, name, steps in [("admin", "管理端登录与查询", admin_steps), ("student", "学生端登录与查询（需已激活学生账号）", student_steps), ("public", "未登录身份检查", public_steps)]:
    suite_id = f"S-LEO-{suffix}"
    if not store.get("suites", suite_id, PID):
        store.put("suites", suite_id, {"id": suite_id, "projectId": PID, "name": name, "baseUrl": BASE, "steps": steps, "variables": required_variables(steps), "count": len(steps), "cron": "", "lastResult": "未执行", "status": "启用"})
    for index, item in enumerate(steps):
        api_id = f"API-LEO-{suffix}-{index + 1}"
        if not store.get("apiDefs", api_id, PID):
            store.put("apiDefs", api_id, {"id": api_id, "projectId": PID, "method": item["method"], "path": item["path"], "summary": item["name"], "baseUrl": BASE, "status": "待调试", "source": "LeoEnglish 源码核对", "module": "管理端" if suffix == "admin" else "学生端", "creator": "leo"})
print("LeoEnglish 项目与 3 个套件已导入（重复执行不会覆盖现有配置）")

# 将已有接入数据升级为可视化工作台配置；不覆盖用户已编辑内容。
env_id = "ENV-LEO-ONLINE"
if not store.get("apiEnvironments", env_id, PID):
    store.put("apiEnvironments", env_id, {"id": env_id, "projectId": PID, "name": "英语项目 · 线上只读验证", "baseUrl": BASE, "variables": {}})
for suffix, steps in [("admin", admin_steps), ("student", student_steps), ("public", public_steps)]:
    suite = store.get("suites", f"S-LEO-{suffix}", PID)
    if suite and suite.get("baseUrl") == BASE and not suite.get("environmentId"):
        suite["environmentId"] = env_id
        store.put("suites", suite["id"], suite)
    for index, request in enumerate(steps):
        api_id = f"API-LEO-{suffix}-{index + 1}"
        record = store.get("apiDefs", api_id, PID)
        if record and not record.get("request"):
            record["request"] = request
            store.put("apiDefs", api_id, record)
        case_id = f"AC-LEO-{suffix}-{index + 1}"
        if not store.get("apiCases", case_id, PID):
            store.put("apiCases", case_id, {"id": case_id, "projectId": PID, "apiId": api_id, "name": request["name"] + " · 验证", "module": "管理端" if suffix == "admin" else "学生端", "baseUrl": BASE, "request": request})
print("工作台环境、请求模板和调试用例已准备")
