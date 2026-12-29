#!/usr/bin/env node
// Checks one connector the way Claude uses it. See action.yml for the parts
// and README.md for the settings file.

import { appendFile, readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { card, call, connect, tools } from "./tools.mjs";
import { signIn } from "./sign-in.mjs";

/** The header each connector answers with: the Cloudflare version that served it. */
export const VERSION_HEADER = "x-worker-version";

/**
 * `fetch`, but requests to the connector's own address can go somewhere else
 * (`via`: a local copy) or to one version of it (`version`), unless that
 * version should be `live`: then the address has to give it by itself.
 */
export function connectorFetch({
  url,
  via,
  worker,
  version,
  live,
  seen = new Set(),
}) {
  const ours = new URL(url).origin;
  return async (input, init = {}) => {
    const address = new URL(input instanceof Request ? input.url : input);
    if (address.origin !== ours) return fetch(address, init);
    const headers = new Headers(init.headers);
    if (version && !live)
      headers.set(
        "cloudflare-workers-version-overrides",
        `${worker}="${version}"`,
      );
    if (!headers.has("user-agent"))
      headers.set("user-agent", "mukoko-connector-check");
    const to = via ? new URL(address.pathname + address.search, via) : address;
    const res = await fetch(to, { ...init, headers });
    seen.add(res.headers.get(VERSION_HEADER) ?? "unknown");
    return res;
  };
}

/** Waits until the version we want answers every time. Cloudflare takes a moment to spread one. */
async function settled(
  ask,
  version,
  { tries = 40, pause = 3_000, needed = 5 } = {},
) {
  let good = 0;
  let last;
  for (let i = 0; i < tries && good < needed; i++) {
    last = await ask();
    good = last === version ? good + 1 : 0;
    await new Promise((r) => setTimeout(r, good ? 500 : pause));
  }
  if (good < needed)
    throw new Error(
      `The address still answers with version ${last}, not ${version}.`,
    );
}

/** Without a token: what may be open is open, and the rest asks for a sign-in in a way Claude follows. */
async function door({ url, fetch, open, gated, step }) {
  const ask = async (method, params) => {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(30_000),
    });
    await res.arrayBuffer();
    return res;
  };
  if (open && !gated) return;
  const res = gated
    ? await ask("tools/call", { name: gated, arguments: {} })
    : await ask("initialize", {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "mukoko-connector-check", version: "1.0.0" },
      });
  const challenge = res.headers.get("www-authenticate") ?? "";
  if (
    res.status !== 401 ||
    !/resource_metadata="https:\/\/[^"]+"/.test(challenge)
  ) {
    throw new Error(
      `${gated ?? "The connector"} should ask for a sign-in, with 401 and where to find it. It answered ${res.status} (${challenge || "no pointer"}).`,
    );
  }
  step(`${gated ?? "The connector"} asks for a sign-in`);
}

export async function check(
  settings,
  {
    via,
    version,
    live = false,
    standIn = false,
    browser = true,
    out = "mcp-check",
    step,
  },
) {
  const {
    url,
    worker,
    open = false,
    gated,
    signIn: hasSignIn = true,
    read,
  } = settings;
  const seen = new Set();
  const fetch = connectorFetch({ url, via, worker, version, live, seen });
  if (version) {
    await settled(
      async () =>
        (await fetch(url, { method: "OPTIONS" })).headers.get(VERSION_HEADER),
      version,
    );
    seen.clear();
    step(`Version ${version.slice(0, 8)} is the one that answers`);
  }

  const callers = [];
  if (hasSignIn) {
    await door({ url, fetch, open, gated, step });
    const client = await signIn({ url, fetch, standIn, step });
    if (client) callers.push(["Someone signed in", client.saved.access_token]);
  }
  if (open) callers.push(["Someone who hasn't signed in", undefined]);

  let drawn = false;
  for (const [who, token] of callers) {
    const mcp = await connect({ url, fetch, token });
    try {
      const tool = await tools(mcp, { read, who, step });
      const result = await call(mcp, { read, who: who.toLowerCase(), step });
      if (settings.card !== false && !drawn) {
        const page = await card(mcp, tool, { step });
        if (browser) {
          const { draw } = await import("./card.mjs");
          await draw({
            card: page,
            result,
            args: read.arguments ?? {},
            out,
            step,
          });
        }
        drawn = true;
      }
    } finally {
      await mcp.close();
    }
  }
  if (version && [...seen].some((v) => v !== version)) {
    throw new Error(
      `Some answers came from another version: ${[...seen].join(", ")}.`,
    );
  }
  if (!callers.length)
    step(
      "Not checked here: the tools and the card, which need someone to sign in",
    );
}

if (
  process.argv[1] &&
  import.meta.url === new URL(process.argv[1], "file:").href
) {
  const { values } = parseArgs({
    options: {
      settings: { type: "string" },
      via: { type: "string" },
      version: { type: "string" },
      live: { type: "boolean", default: false },
      "stand-in": { type: "boolean", default: false },
      browser: { type: "string", default: "true" },
      out: { type: "string" },
      tries: { type: "string", default: "1" },
    },
  });
  const settings = JSON.parse(await readFile(values.settings, "utf8"));
  const lines = [];
  const step = (line) => {
    lines.push(`- ✅ ${line}`);
    console.log(`ok    ${line}`);
  };
  let failed;
  // A second try, because a slow map or a busy database is not a broken connector.
  for (let left = Number(values.tries); left > 0; left--) {
    lines.length = 0;
    failed = undefined;
    try {
      await check(settings, {
        via: values.via || undefined,
        version: values.version || undefined,
        live: values.live,
        standIn: values["stand-in"],
        browser: values.browser !== "false",
        out: values.out,
        step,
      });
      break;
    } catch (error) {
      failed = error.message.replace(/\s+/g, " ").slice(0, 900);
      console.log(`FAIL  ${failed}`);
      if (error.cause) console.log(error.cause);
      if (left > 1) await new Promise((r) => setTimeout(r, 30_000));
    }
  }
  if (failed) {
    lines.push(`- ❌ ${failed}`);
    console.log(`::error title=${settings.name} connector::${failed}`);
    process.exitCode = 1;
  }
  const report = `### ${settings.name} connector\n\n${lines.join("\n")}\n`;
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  if (process.env.GITHUB_OUTPUT && failed)
    await appendFile(process.env.GITHUB_OUTPUT, `failure=${failed}\n`);
}
