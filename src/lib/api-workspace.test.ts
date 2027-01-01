import { describe, expect, it } from "vitest";
import { emptyRequest, normalizeRequest, variableNames, splitUrl } from "./api-workspace";

describe("API 工作台请求", () => {
  it("识别外部输入变量，排除前置步骤提取的变量", () => {
    const first = { ...emptyRequest(), body: { username: "{{username}}", password: "{{password}}" }, extractors: [{ name: "token", source: "JSONPath" as const, expression: "$.token" }] };
    const second = { ...emptyRequest(), headers: { Authorization: "Bearer {{token}}" }, query: { course: "{{course_id}}" } };
    expect(variableNames([first, second], { course_id: "1" })).toEqual(["username", "password"]);
  });
  it("阻止格式错误的 JSON 请求体发送，清理未命名参数", () => {
    expect(() => normalizeRequest({ ...emptyRequest(), bodyType: "json", body: "{broken" })).toThrow("JSON 请求体格式不正确");
    expect(normalizeRequest({ ...emptyRequest(), query: { "": "unused", q: "ok" } }).query).toEqual({ q: "ok" });
  });
  it("兼容已有接口调试入口中的完整地址", () => {
    expect(splitUrl("https://www.leoenglish.vip/api/mini/me?q=1")).toEqual({ baseUrl: "https://www.leoenglish.vip", path: "/api/mini/me?q=1" });
  });
});
