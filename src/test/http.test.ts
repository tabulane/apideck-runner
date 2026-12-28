import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  buildRequest,
  findRequestAt,
  parseHttpFile,
  resolveVariables,
  toCurl,
} from "../http";

const SAMPLE = [
  "@baseUrl = https://api.example.com",
  "@token = secret123",
  "",
  "### Get user",
  "# @name getUser",
  "GET {{baseUrl}}/users/42 HTTP/1.1",
  "Authorization: Bearer {{token}}",
  "Accept: application/json",
  "",
  "### Create user",
  "POST {{baseUrl}}/users",
  "Content-Type: application/json",
  "",
  '{"name": "Ada"}',
].join("\n");

test("parses variables, named requests, headers and bodies", () => {
  const parsed = parseHttpFile(SAMPLE);
  assert.equal(parsed.variables.get("baseUrl"), "https://api.example.com");
  assert.equal(parsed.requests.length, 2);
  const first = parsed.requests[0];
  assert.equal(first.name, "getUser");
  assert.equal(first.title, "Get user");
  assert.equal(first.method, "GET");
  assert.deepEqual(first.headers, [
    { name: "Authorization", value: "Bearer {{token}}" },
    { name: "Accept", value: "application/json" },
  ]);
  assert.equal(first.body, "");
  assert.equal(parsed.requests[1].body, '{"name": "Ada"}');
});

test("finds the request at a cursor line", () => {
  const parsed = parseHttpFile(SAMPLE);
  const lines = SAMPLE.split("\n");
  const postLine = lines.findIndex((l) => l.startsWith("POST"));
  assert.equal(findRequestAt(parsed, postLine)?.method, "POST");
  const getLine = lines.findIndex((l) => l.startsWith("GET"));
  assert.equal(findRequestAt(parsed, getLine)?.name, "getUser");
});

test("resolves variables and reports missing ones", () => {
  const { text, missing } = resolveVariables("{{a}} and {{b}} and {{a}}", new Map([["a", "1"]]));
  assert.equal(text, "1 and {{b}} and 1");
  assert.deepEqual(missing, ["b"]);
});

test("builds a resolved request", () => {
  const parsed = parseHttpFile(SAMPLE);
  const resolved = buildRequest(parsed.requests[1], parsed.variables);
  assert.equal(resolved.url, "https://api.example.com/users");
  assert.equal(resolved.body, '{"name": "Ada"}');
  assert.deepEqual(resolved.missingVariables, []);
});

test("exports curl with shell quoting", () => {
  const curl = toCurl({
    method: "POST",
    url: "https://x.test/a'b",
    headers: [{ name: "X-Name", value: "o'clock" }],
    body: '{"a": 1}',
    missingVariables: [],
  });
  assert.match(curl, /^curl -X POST 'https:\/\/x\.test\/a'\\''b'/);
  assert.match(curl, /-H 'X-Name: o'\\''clock'/);
  assert.match(curl, /--data-raw '\{"a": 1\}'/);
});
