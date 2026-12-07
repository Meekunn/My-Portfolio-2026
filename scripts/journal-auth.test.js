import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import handler from "../api/journal-auth.js";

const origin = "https://portfolio.example";
const endpoint = "/api/journal-auth";

async function request(path, headers = {}, method = "GET") {
  const response = {
    code: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    end(body) { this.body = body; },
  };
  await handler({ method, url: path, headers: { host: "portfolio.example", ...headers } }, response);
  return response;
}

test("journal OAuth validates state, PKCE, repository access and popup origin", async t => {
  const environment = {
    SITE_URL: origin,
    GITHUB_CLIENT_ID: "test-id",
    GITHUB_CLIENT_SECRET: "test-secret",
    GITHUB_OAUTH_SCOPE: "public_repo",
  };
  const previous = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]));
  Object.assign(process.env, environment);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  assert.equal((await request(endpoint, {}, "POST")).code, 405);
  assert.equal((await request(endpoint, { host: "other.example" })).code, 403);
  assert.equal((await request(endpoint + "?provider=github&site_id=other.example")).code, 400);
  const start = await request(endpoint + "?provider=github&site_id=portfolio.example&scope=repo");
  assert.equal(start.code, 302);
  const destination = new URL(start.headers.Location);
  const state = destination.searchParams.get("state");
  assert.equal(destination.origin, "https://github.com");
  assert.equal(destination.searchParams.get("scope"), "public_repo");
  assert.equal(destination.searchParams.get("redirect_uri"), origin + endpoint);
  const cookie = start.headers["Set-Cookie"].split(";")[0];
  const verifier = cookie.split(".")[1];
  assert.match(start.headers["Set-Cookie"], /Secure; HttpOnly; SameSite=Lax/);
  assert.equal(destination.searchParams.get("code_challenge"),
    createHash("sha256").update(verifier).digest("base64url"));

  const mockFetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Invalid callbacks cannot contact GitHub.");
  });
  const invalid = await request(endpoint + "?code=test&state=invalid", { cookie });
  assert.match(invalid.body, /authorization:github:error:/);
  assert.match(invalid.headers["Set-Cookie"], /Max-Age=0/);
  assert.equal(mockFetch.mock.callCount(), 0);

  let push = false;
  mockFetch.mock.mockImplementation(async (url, options) => {
    if (url === "https://github.com/login/oauth/access_token") {
      assert.equal(options.body.get("code_verifier"), verifier);
      assert.equal(options.body.get("client_secret"), "test-secret");
      return Response.json({ access_token: "test-access-token", token_type: "bearer" });
    }
    assert.equal(url, "https://api.github.com/repos/Meekunn/My-Portfolio-2026");
    assert.equal(options.headers.Authorization, "Bearer test-access-token");
    return Response.json({ permissions: { push } });
  });
  const callback = endpoint + "?code=test&state=" + state;
  const denied = await request(callback, { cookie });
  assert.match(denied.body, /needs write access/);
  assert.doesNotMatch(denied.body, /test-access-token/);

  push = true;
  const authorized = await request(callback, { cookie });
  assert.match(authorized.body, /authorization:github:success:/);
  assert.match(authorized.body, /event\.origin !== origin \|\| event\.source !== opener/);
  assert.doesNotMatch(authorized.body, /test-secret/);
  assert.equal(authorized.headers["Cache-Control"], "no-store");
});
