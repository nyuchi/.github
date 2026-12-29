// A small connector for the tests: a sign-in broker like ours, one tool and
// its card. Each fault is one that a real connector had or could have.

import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

export const SITE = "https://connector.test";
const CARD = "ui://test/card";

export const GOOD_CARD = `<!doctype html><html><body style="margin:0"><div id="app"><p id="t" style="margin:0;padding:30px 0">Loading</p><button id="b" hidden>Open website</button></div>
<script>
let n = 0; const waits = {};
const send = (m) => parent.postMessage({ jsonrpc: "2.0", ...m }, "*");
const ask = (method, params) => new Promise((r) => { waits[++n] = r; send({ id: n, method, params }); });
const size = () => send({ method: "ui/notifications/size-changed", params: { width: innerWidth, height: Math.ceil(document.body.getBoundingClientRect().height) } });
addEventListener("message", ({ data: m }) => {
  if (m.id && !m.method) return waits[m.id]?.(m.result ?? { isError: true });
  if (m.method === "ui/notifications/tool-result") { t.textContent = m.params.content[0].text; b.hidden = false; size(); }
  if (m.method === "ui/resource-teardown") send({ id: m.id, result: {} });
});
b.onclick = async () => { const r = await ask("ui/open-link", { url: "https://connector.test/" }); if (r.isError) { t.textContent += " This app didn't open the link."; size(); } };
ask("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "c", version: "1" }, appCapabilities: {} })
  .then(() => { send({ method: "ui/notifications/initialized" }); size(); });
</script></body></html>`;

/**
 * @param {object} faults
 * @param {boolean} [faults.approveOnce] a second tap on Approve is refused
 * @param {boolean} [faults.noPointer] the 401 doesn't say where to sign in
 * @param {boolean} [faults.callbackOnce] loading the way back spends the sign-in
 * @param {boolean} [faults.toolFails] the read answers with an error
 * @param {string} [faults.version] the version it says it is
 */
export async function connector(faults = {}, html = GOOD_CARD) {
  const clients = new Set();
  const consents = new Map();
  const states = new Map();
  const codes = new Map();
  const tokens = new Set();

  const rpc = ({ method, params }) => {
    if (method === "initialize") {
      return {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "test", version: "1.0.0" },
      };
    }
    if (method === "tools/list") {
      return {
        tools: [
          {
            name: "find",
            description: "Finds things.",
            inputSchema: { type: "object" },
            annotations: { readOnlyHint: true },
            _meta: { ui: { resourceUri: CARD } },
          },
        ],
      };
    }
    if (method === "tools/call")
      return {
        content: [
          { type: "text", text: faults.toolFails ? "No database" : "Found it" },
        ],
        isError: !!faults.toolFails,
      };
    if (method === "resources/read")
      return {
        contents: [
          { uri: CARD, mimeType: "text/html;profile=mcp-app", text: html },
        ],
      };
    return undefined;
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, SITE);
    let body = "";
    for await (const chunk of req) body += chunk;
    const form = new URLSearchParams(body);
    const cookie = (name) =>
      req.headers.cookie?.match(new RegExp(`${name}=([^;]+)`))?.[1];
    const answer = (status, content, headers = {}) => {
      const json = typeof content === "object";
      res.writeHead(status, {
        "content-type": json ? "application/json" : "text/html",
        ...(faults.version ? { "x-worker-version": faults.version } : {}),
        ...headers,
      });
      res.end(json ? JSON.stringify(content) : content);
    };
    const route = `${req.method} ${url.pathname}`;

    if (url.pathname === "/.well-known/oauth-protected-resource/mcp")
      return answer(200, {
        resource: `${SITE}/mcp`,
        authorization_servers: [SITE],
      });
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return answer(200, {
        issuer: SITE,
        authorization_endpoint: `${SITE}/authorize`,
        token_endpoint: `${SITE}/token`,
        registration_endpoint: `${SITE}/register`,
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (route === "POST /register") {
      const client_id = randomUUID();
      clients.add(client_id);
      return answer(201, { ...JSON.parse(body), client_id });
    }
    if (route === "GET /authorize") {
      if (!clients.has(url.searchParams.get("client_id")))
        return answer(400, { error: "invalid_client" });
      const id = randomUUID();
      consents.set(id, { asked: Object.fromEntries(url.searchParams) });
      return answer(
        200,
        `<title>Allow access?</title><form method="post" action="/authorize"><input type="hidden" name="id" value="${id}">
         <button name="decision" value="deny">Deny</button><button name="decision" value="approve">Approve</button></form>`,
        { "set-cookie": `csrf=${id}; Path=/` },
      );
    }
    if (route === "POST /authorize") {
      const consent = consents.get(form.get("id"));
      if (
        !consent ||
        cookie("csrf") !== form.get("id") ||
        form.get("decision") !== "approve"
      )
        return answer(400, { error: "invalid_request" });
      if (faults.approveOnce) consents.delete(form.get("id"));
      consent.state ??= randomUUID();
      states.set(consent.state, consent.asked);
      const to = new URL("https://identity.test/authorize");
      to.searchParams.set("redirect_uri", `${SITE}/callback`);
      to.searchParams.set("state", consent.state);
      return answer(302, "", {
        location: to.href,
        "set-cookie": `state=${consent.state}; Path=/`,
      });
    }
    if (route === "GET /callback") {
      const state = url.searchParams.get("state");
      if (!states.has(state) || cookie("state") !== state)
        return answer(400, { error: "invalid_state" });
      const asked = states.get(state);
      if (faults.callbackOnce) states.delete(state);
      const code = randomUUID();
      codes.set(code, asked);
      const to = new URL(asked.redirect_uri);
      to.searchParams.set("code", code);
      to.searchParams.set("state", asked.state);
      return answer(302, "", { location: to.href });
    }
    if (route === "POST /token") {
      const asked = codes.get(form.get("code"));
      codes.delete(form.get("code"));
      const proof = createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url");
      if (!asked || asked.code_challenge !== proof)
        return answer(400, { error: "invalid_grant" });
      const token = randomUUID();
      tokens.add(token);
      return answer(200, {
        access_token: token,
        token_type: "Bearer",
        expires_in: 300,
      });
    }
    if (url.pathname === "/mcp") {
      if (req.method === "OPTIONS") return answer(204, "");
      if (!tokens.has(req.headers.authorization?.slice(7))) {
        return answer(
          401,
          { error: "invalid_token" },
          faults.noPointer
            ? {}
            : {
                "www-authenticate": `Bearer resource_metadata="${SITE}/.well-known/oauth-protected-resource/mcp"`,
              },
        );
      }
      if (req.method !== "POST") return answer(405, "");
      const message = JSON.parse(body);
      if (message.id === undefined) return answer(202, "");
      const result = rpc(message);
      return answer(200, {
        jsonrpc: "2.0",
        id: message.id,
        ...(result
          ? { result }
          : { error: { code: -32601, message: "Method not found" } }),
      });
    }
    return answer(404, { error: "not_found" });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    via: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((r) => (server.closeAllConnections(), server.close(r))),
  };
}
