import copy
import json
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.api_http import required_variables, protect_request, assertion_results
from app.api_suite_runner import execute_suite
from app.auth import get_current_user, project_scope, project_editor_scope
from app.routers import api_workspace
from app.routers.testing import validate_target


class MemoryStore:
    def __init__(self):
        self.rows = {}
    def put(self, collection, key, record):
        self.rows[(collection, key)] = copy.deepcopy(record)
    def get(self, collection, key, pid=None):
        record = self.rows.get((collection, key))
        if record and (not pid or record.get("projectId") == pid):
            return copy.deepcopy(record)
    def all(self, collection, pid=None):
        return [copy.deepcopy(row) for (kind, _), row in self.rows.items() if kind == collection and (not pid or row.get("projectId") == pid)]
    def delete(self, collection, key):
        self.rows.pop((collection, key), None)


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.user = SimpleNamespace(id="user1")
        self.pid = "project1"
        app = FastAPI()
        app.include_router(api_workspace.router)
        app.dependency_overrides[project_scope] = lambda: self.pid
        app.dependency_overrides[project_editor_scope] = lambda: self.pid
        app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.patches = [patch("app.routers.api_workspace.store", self.store), patch("app.routers.testing.store", self.store), patch("app.api_workspace_store.store", self.store)]
        for item in self.patches:
            item.start()
        api_workspace._sessions.clear()
    def tearDown(self):
        for item in self.patches:
            item.stop()
        self.client.close()
        api_workspace._sessions.clear()
    def request(self, path="/me"):
        return {"name": "查询", "method": "GET", "path": path, "bodyType": "none", "assertions": [{"type": "状态码", "expected": "200"}]}
    def test_interface_cases_save_protects_credentials_and_checks_project(self):
        step = self.request("/login")
        step.update(method="POST", bodyType="json", body={"password": "never-save"}, headers={"Authorization": "Bearer actual-token"})
        body = {"name": "登录接口", "request": step, "baseUrl": "https://example.test"}
        response = self.client.post("/api-workspace/interfaces", json=body)
        self.assertEqual(response.status_code, 200)
        api = response.json()["data"]
        self.assertNotIn("never-save", str(api))
        self.assertNotIn("actual-token", str(api))
        response = self.client.post("/api-cases", json={**body, "name": "错误密码", "apiId": api["id"]})
        self.assertEqual(response.status_code, 200)
        self.pid = "other-project"
        response = self.client.post("/api-cases", json={**body, "apiId": api["id"]})
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.client.get("/api-cases").json()["data"], [])
    def test_environments_reject_shared_password_and_isolate_projects(self):
        body = {"name": "测试", "baseUrl": "https://example.test", "variables": {"password": "do-not-save"}}
        self.assertEqual(self.client.post("/api-environments", json=body).status_code, 400)
        body["variables"] = {"course_id": "1"}
        response = self.client.post("/api-environments", json=body)
        self.assertEqual(response.status_code, 200)
        env_id = response.json()["data"]["id"]
        self.pid = "other-project"
        self.assertEqual(self.client.put(f"/api-environments/{env_id}", json=body).status_code, 404)
    def test_debug_cookies_reused_but_not_shared_between_users_and_can_clear(self):
        def handler(request):
            if request.url.path == "/login":
                return httpx.Response(200, json={"ok": True}, headers={"set-cookie": "english_admin=private; Path=/; Secure"})
            return httpx.Response(200 if "english_admin=private" in request.headers.get("cookie", "") else 401, json={"ok": True})
        real_client = httpx.Client
        with patch("app.routers.api_workspace.httpx.Client", side_effect=lambda **options: real_client(transport=httpx.MockTransport(handler), **options)):
            def send(path):
                return self.client.post("/api-workspace/send", json={"baseUrl": "https://example.test", "request": self.request(path)}).json()["data"]
            self.assertEqual(send("/login")["status"], 200)
            self.assertEqual(send("/me")["status"], 200)
            self.user = SimpleNamespace(id="user2")
            self.assertEqual(send("/me")["status"], 401)
            self.user = SimpleNamespace(id="user1")
            self.assertEqual(self.client.post("/api-workspace/clear-session").status_code, 200)
            self.assertEqual(send("/me")["status"], 401)
    def test_extracted_variables_feed_path_query_and_header_without_persisting_token(self):
        steps = [self.request("/token"), self.request("/items/{{item_id}}")]
        steps[0]["extractors"] = [{"name": "token", "source": "JSONPath", "expression": "$.data.token"}, {"name": "item_id", "source": "JSONPath", "expression": "$.data.items[0].id"}]
        steps[1].update(query={"q": "{{item_id}}"}, headers={"Authorization": "Bearer {{token}}"})
        self.assertEqual(required_variables(steps), [])
        def handler(request):
            if request.url.path == "/token":
                return httpx.Response(200, json={"data": {"token": "private-token", "items": [{"id": "a/b"}]}})
            self.assertEqual(request.url.raw_path.split(b"?")[0], b"/items/a%2Fb")
            self.assertEqual(request.url.params["q"], "a/b")
            self.assertEqual(request.headers["Authorization"], "Bearer private-token")
            return httpx.Response(200, json={"ok": True})
        results = execute_suite({"baseUrl": "https://example.test", "steps": steps}, {}, validate_target, transport=httpx.MockTransport(handler))
        self.assertTrue(all(row["passed"] for row in results))
        self.assertNotIn("private-token", json.dumps(results))
    def test_existence_assertion_does_not_store_business_records(self):
        response = httpx.Response(200, json={"records": [{"name": "private-business-data"}]})
        rows = assertion_results(response, 1, [{"type": "JSONPath存在", "expression": "$.records"}], {})
        self.assertTrue(rows[0]["passed"])
        self.assertEqual(rows[0]["actual"], "存在")
        self.assertNotIn("private-business-data", json.dumps(rows))

    def test_missing_extraction_blocks_next_step(self):
        steps = [self.request("/token"), self.request("/me")]
        steps[0]["extractors"] = [{"name": "token", "source": "JSONPath", "expression": "$.missing"}]
        results = execute_suite({"baseUrl": "https://example.test", "steps": steps}, {}, validate_target, transport=httpx.MockTransport(lambda _: httpx.Response(200, json={})))
        self.assertFalse(results[0]["passed"])
        self.assertTrue(results[1]["skipped"])


if __name__ == "__main__":
    unittest.main()
