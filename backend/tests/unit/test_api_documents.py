import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.api_documentation import generate_document
from app.auth import project_scope, project_editor_scope
from app.db import get_db
from app.routers import api_documents
from test_api_workspace import MemoryStore


class DocumentTests(unittest.TestCase):
    def definition(self, **patches):
        return {"id": "API-1", "projectId": "p1", "summary": "课程查询", "module": "课程", "method": "POST", "path": "/courses/{{course_id}}?token=literal-secret", "baseUrl": "https://user:secret@example.test/api?key=secret", "request": {"bodyType": "json", "body": {"password": "literal-password", "count": 2, "items": [{"title": "a"}]}, "headers": {"Authorization": "Bearer literal-token"}}, **patches}
    def test_openapi_path_types_missing_response_and_no_credentials(self):
        document = generate_document("英语", [self.definition()], [], [])
        spec = document["openapi"]
        self.assertEqual(spec["openapi"], "3.0.3")
        operation = spec["paths"]["/courses/{course_id}"]["post"]
        self.assertTrue(operation["parameters"][0]["required"])
        schema = operation["requestBody"]["content"]["application/json"]["schema"]
        self.assertEqual(schema["properties"]["count"]["type"], "integer")
        self.assertNotIn("required", schema)
        self.assertIn("default", operation["responses"])
        self.assertNotIn("200", operation["responses"])
        text = json.dumps(document, ensure_ascii=False)
        for secret in ["literal-secret", "literal-password", "literal-token", "user:secret"]:
            self.assertNotIn(secret, text)
    def test_manual_responses_security_and_duplicate_operations(self):
        metadata = {"authentication": "cookie", "cookieName": "english_admin", "description": "仅管理员可用", "parameters": [{"name": "count", "location": "body", "type": "integer", "required": True, "description": "数量"}], "responses": [{"status": "200", "description": "查询成功", "contentType": "application/json", "fields": [{"name": "ok", "type": "boolean", "required": True, "description": "是否成功"}], "example": '{"ok":true,"token":"dont-export"}'}]}
        api = self.definition(documentation=metadata)
        document = generate_document("英语", [api, {**api, "id": "API-2"}], [], [])
        self.assertEqual(len(document["operations"]), 2)
        self.assertEqual(len(document["warnings"]), 1)
        operation = document["openapi"]["paths"]["/courses/{course_id}"]["post"]
        self.assertIn("200", operation["responses"])
        self.assertEqual(operation["security"], [{"cookie_API-1": []}])
        self.assertNotIn("dont-export", json.dumps(document))
        self.assertIn("接口文档", document["markdown"])
    def test_offline_html_escapes_untrusted_content(self):
        api = self.definition(summary='<script>alert("x")</script>', documentation={"description": "<img src=x onerror=alert(1)>"})
        document = generate_document("<title>", [api], [], [])
        self.assertNotIn("<script>", document["html"])
        self.assertNotIn("<img src=x", document["html"])
        self.assertIn("&lt;script&gt;", document["html"])
        self.assertIn("<table>", document["html"])
    def test_route_export_selection_project_isolation_and_document_save(self):
        store = MemoryStore()
        store.put("apiDefs", "API-1", self.definition())
        app = FastAPI()
        app.include_router(api_documents.router)
        app.dependency_overrides[project_scope] = lambda: "p1"
        app.dependency_overrides[project_editor_scope] = lambda: "p1"
        app.dependency_overrides[get_db] = lambda: SimpleNamespace(get=lambda *_: SimpleNamespace(name="英语项目"))
        with patch("app.routers.api_documents.store", store), TestClient(app) as client:
            self.assertEqual(client.get("/api-documentation?ids=foreign-api").status_code, 404)
            self.assertEqual(client.get("/api-documentation?ids=").status_code, 404)
            for format in ["markdown", "openapi", "html"]:
                response = client.get(f"/api-documentation/export?format={format}&ids=API-1")
                self.assertEqual(response.status_code, 200)
                self.assertIn("attachment", response.headers["content-disposition"])
                self.assertNotIn("literal-password", response.text)
            self.assertEqual(client.put("/api-defs/foreign-api/documentation", json={"description": "no"}).status_code, 404)
            invalid = {"responses": [{"status": "200", "description": "ok", "example": "not-json"}]}
            self.assertEqual(client.put("/api-defs/API-1/documentation", json=invalid).status_code, 400)
            result = client.put("/api-defs/API-1/documentation", json={"description": "已确认说明", "authentication": "cookie", "cookieName": "english_admin"})
            self.assertEqual(result.status_code, 200)
            data = client.get("/api-documentation").json()["data"]
            self.assertEqual(data["operations"][0]["description"], "已确认说明")


if __name__ == "__main__":
    unittest.main()
