import json
import unittest
import httpx
from app.api_suite_runner import execute_suite
from app.routers.testing import evaluate_assertions, validate_target


class SuiteRunnerTests(unittest.TestCase):
    def suite(self):
        return {"baseUrl": "https://example.test", "steps": [
            {"name": "login", "method": "POST", "path": "/login", "bodyType": "form", "body": {"username": "{{username}}", "password": "{{password}}"}, "assertions": [{"type": "状态码", "expected": "303"}, {"type": "响应头", "expression": "location", "expected": "/admin"}, {"type": "Cookie存在", "expression": "english_admin"}]},
            {"name": "read", "method": "GET", "path": "/records", "assertions": [{"type": "状态码", "expected": "200"}, {"type": "JSONPath存在", "expression": "$.records"}]},
        ]}

    def run_suite(self, suite, handler, variables=None):
        return execute_suite(suite, variables if variables is not None else {"username": "test", "password": "secret&=value"}, validate_target, evaluate_assertions, 2, httpx.MockTransport(handler))

    def test_form_cookie_chain_and_no_credentials_in_report(self):
        def handler(request):
            if request.url.path == "/login":
                self.assertIn(b"password=secret%26%3Dvalue", request.content)
                return httpx.Response(303, headers={"location": "/admin", "set-cookie": "english_admin=private; Path=/; Secure"})
            self.assertIn("english_admin=private", request.headers["cookie"])
            return httpx.Response(200, json={"records": [], "sensitive": "private-data"})
        results = self.run_suite(self.suite(), handler)
        self.assertTrue(all(row["passed"] for row in results))
        self.assertNotIn("secret", json.dumps(results))
        self.assertNotIn("private", json.dumps(results))

    def test_failed_login_stops_following_requests(self):
        calls = []
        def handler(request):
            calls.append(request.url.path)
            return httpx.Response(303, headers={"location": "/login?error=bad"})
        rows = self.run_suite(self.suite(), handler)
        self.assertEqual(calls, ["/login"])
        self.assertFalse(rows[0]["passed"])
        self.assertTrue(rows[1]["skipped"])

    def test_empty_suite_missing_variables_and_external_path_fail_before_send(self):
        def unexpected(request):
            self.fail("请求不应发出")
        with self.assertRaises(ValueError):
            self.run_suite({"baseUrl": "https://example.test", "steps": []}, unexpected)
        with self.assertRaises(ValueError):
            self.run_suite(self.suite(), unexpected, {})
        suite = self.suite()
        suite["steps"][1]["path"] = "//other.test/records"
        with self.assertRaises(ValueError):
            self.run_suite(suite, unexpected)

    def test_network_error_is_failure_and_no_secret_details(self):
        def handler(request):
            raise httpx.ConnectError("password=secret", request=request)
        rows = self.run_suite(self.suite(), handler)
        self.assertFalse(rows[0]["passed"])
        self.assertTrue(rows[1]["skipped"])
        self.assertNotIn("secret", json.dumps(rows))

    def test_html_200_cannot_pass_json_assertion(self):
        suite = self.suite()
        suite["steps"] = suite["steps"][1:]
        rows = self.run_suite(suite, lambda _: httpx.Response(200, text="<html>login</html>"))
        self.assertFalse(rows[0]["passed"])


if __name__ == "__main__":
    unittest.main()
