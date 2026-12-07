import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const repository = "Meekunn/My-Portfolio-2026";
const endpoint = "/api/journal-auth";
const cookie = "__Host-journal_oauth";
const cookieOptions = "Path=/; Secure; HttpOnly; SameSite=Lax";
const secretPattern = /^[A-Za-z0-9_-]{43}$/;
const random = () => randomBytes(32).toString("base64url");
const scriptValue = value => JSON.stringify(value).replaceAll("<", "\\u003c");

function popup(response, origin, status, payload) {
  const nonce = random();
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Content-Security-Policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`);
  response.end(`<!doctype html><html lang="en"><meta charset="utf-8">
    <title>Journal sign-in</title><p id="status">Returning to the journal editor…</p>
    <script nonce="${nonce}">
      history.replaceState(null, "", ${scriptValue(endpoint)});
      const opener = window.opener;
      const origin = ${scriptValue(origin)};
      const handshake = "authorizing:github";
      if (opener && !opener.closed) {
        function reply(event) {
          if (event.origin !== origin || event.source !== opener || event.data !== handshake) return;
          window.removeEventListener("message", reply);
          opener.postMessage(${scriptValue(`authorization:github:${status}:${JSON.stringify(payload)}`)}, origin);
        }
        window.addEventListener("message", reply);
        opener.postMessage(handshake, origin);
      }
      setTimeout(() => {
        document.getElementById("status").textContent = "Close this window and return to the journal editor.";
      }, 4000);
    </script></html>`);
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).end("Method not allowed");
  }

  const { SITE_URL, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_OAUTH_SCOPE } = process.env;
  let base;
  try { base = new URL(SITE_URL); } catch { return response.status(503).end("Journal OAuth is unavailable."); }
  if (base.protocol !== "https:" || base.href !== base.origin + "/" ||
      !GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    return response.status(503).end("Journal OAuth is unavailable.");
  }
  if (request.headers.host !== base.host) return response.status(403).end("Use the configured journal domain.");

  const params = new URL(request.url, base).searchParams;
  const redirectUri = new URL(endpoint, base).href;
  if (!["code", "state", "error"].some(parameter => params.has(parameter))) {
    if (params.get("provider") !== "github" || params.get("site_id") !== base.hostname) {
      return response.status(400).end("Invalid journal OAuth request.");
    }
    const state = random();
    const verifier = random();
    response.setHeader("Set-Cookie", `${cookie}=${state}.${verifier}; ${cookieOptions}; Max-Age=600`);
    const authorize = new URL("https://github.com/login/oauth/authorize");
    authorize.search = new URLSearchParams({
      client_id: GITHUB_CLIENT_ID,
      redirect_uri: redirectUri,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: GITHUB_OAUTH_SCOPE === "repo" ? "repo" : "public_repo",
      allow_signup: "false",
    }).toString();
    response.setHeader("Location", authorize.href);
    return response.status(302).end();
  }

  response.setHeader("Set-Cookie", `${cookie}=; ${cookieOptions}; Max-Age=0`);
  const match = request.headers.cookie?.split(/;\s*/).find(value => value.startsWith(`${cookie}=`));
  const [expected, verifier] = match?.slice(cookie.length + 1).split(".") ?? [];
  const state = params.get("state") ?? "";
  const code = params.get("code") ?? "";
  const fail = message => popup(response, base.origin, "error", message);
  if (!secretPattern.test(expected ?? "") || !secretPattern.test(verifier ?? "") ||
      params.getAll("state").length !== 1 || !secretPattern.test(state) ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(state))) {
    return fail("The sign-in session expired or could not be verified. Start again from the editor.");
  }
  if (params.has("error") || params.getAll("code").length !== 1 || !/^[\w-]{1,256}$/.test(code)) {
    return fail("GitHub sign-in did not complete.");
  }
  try {
    const exchange = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        redirect_uri: redirectUri,
        code,
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(6000),
    });
    const session = exchange.ok ? await exchange.json() : {};
    if (typeof session.access_token !== "string" || session.token_type?.toLowerCase() !== "bearer") {
      return fail("GitHub did not issue an access token.");
    }
    const repoResponse = await fetch(`https://api.github.com/repos/${repository}`, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${session.access_token}`,
        "User-Agent": "portfolio-journal-oauth",
      },
      signal: AbortSignal.timeout(6000),
    });
    const repo = repoResponse.ok ? await repoResponse.json() : {};
    if (repo.permissions?.push !== true) return fail("Your GitHub account needs write access to the journal repository.");
    return popup(response, base.origin, "success", { token: session.access_token, provider: "github" });
  } catch {
    return fail("GitHub sign-in is temporarily unavailable.");
  }
}
