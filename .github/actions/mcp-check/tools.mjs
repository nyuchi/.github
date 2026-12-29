// The connector itself, through the official client: its tools, one read-only
// call, and the card that call draws.

import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

/** The type of page Claude draws as a card (MCP Apps). */
const CARD = "text/html;profile=mcp-app";

export async function connect({ url, fetch, token }) {
  const client = new Client(
    { name: "mukoko-connector-check", version: "1.0.0" },
    {
      capabilities: {
        extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [CARD] } },
      },
    },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      fetch,
      requestInit: token
        ? { headers: { authorization: `Bearer ${token}` } }
        : undefined,
    }),
  );
  return client;
}

export async function tools(client, { read, who, step }) {
  const { tools } = await client.listTools();
  if (!tools.length) throw new Error(`${who} gets no tools.`);
  for (const tool of tools) {
    // Claude refuses a name outside this pattern, and with it the connector.
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(tool.name))
      throw new Error(`Claude can't use the tool name "${tool.name}".`);
    if (!tool.description)
      throw new Error(
        `${tool.name} has no description, so Claude can't tell when to use it.`,
      );
    if (tool.inputSchema?.type !== "object")
      throw new Error(`${tool.name} has no usable input schema.`);
  }
  const tool = tools.find((t) => t.name === read.tool);
  if (!tool) throw new Error(`${read.tool} is not in the list.`);
  if (tool.annotations?.readOnlyHint !== true) {
    throw new Error(
      `${read.tool} doesn't say that it only reads, so this check won't call it.`,
    );
  }
  step(`${who} sees ${tools.length} tools`);
  return tool;
}

export async function call(client, { read, who, step }) {
  const args = read.arguments ?? {};
  const result = await client.callTool(
    { name: read.tool, arguments: args },
    { timeout: 45_000 },
  );
  const words = (result.content ?? [])
    .map((c) => c.text ?? "")
    .join("\n")
    .trim();
  if (result.isError)
    throw new Error(
      `${read.tool} answered with an error: ${words.slice(0, 300)}`,
    );
  if (!words && !result.structuredContent)
    throw new Error(`${read.tool} answered with nothing.`);
  if (
    read.expect &&
    !new RegExp(read.expect, "i").test(
      words + JSON.stringify(result.structuredContent ?? {}),
    )
  ) {
    throw new Error(
      `${read.tool} answered without "${read.expect}": ${words.slice(0, 300)}`,
    );
  }
  step(`${read.tool} answers ${who}`);
  return result;
}

const DIRECTIVES = {
  resourceDomains: [
    "script-src",
    "style-src",
    "img-src",
    "font-src",
    "media-src",
  ],
  connectDomains: ["connect-src"],
  frameDomains: ["frame-src"],
  baseUriDomains: ["base-uri"],
};

/** The security policy a host puts on a card, from what the card says it needs. */
export function policy(csp = {}) {
  const inline = {
    "script-src": ["'self'", "'unsafe-inline'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "worker-src": ["'self'", "blob:"],
    "font-src": ["'self'"],
    "media-src": ["'self'", "data:"],
    "connect-src": [],
    "frame-src": [],
    "base-uri": [],
  };
  for (const [key, names] of Object.entries(DIRECTIVES)) {
    for (const domain of csp[key] ?? []) {
      if (!/^(https|wss):\/\/(\*\.)?[a-z0-9.-]+(:\d+)?$/i.test(domain)) {
        throw new Error(
          `The card asks for "${domain}" in ${key}. A host only takes an origin, like https://example.com.`,
        );
      }
      for (const name of names) inline[name].push(domain);
    }
  }
  return [
    "default-src 'none'",
    ...Object.entries(inline).map(
      ([k, v]) => `${k} ${v.length ? v.join(" ") : "'none'"}`,
    ),
  ].join("; ");
}

export async function card(client, tool, { step }) {
  const uri = tool._meta?.ui?.resourceUri ?? tool._meta?.["ui/resourceUri"];
  if (!uri?.startsWith("ui://")) throw new Error(`${tool.name} names no card.`);
  const { contents } = await client.readResource({ uri });
  const page = contents.find((c) => c.uri === uri) ?? contents[0];
  if (page?.mimeType !== CARD)
    throw new Error(
      `The card's type is "${page?.mimeType}". Claude only draws ${CARD}.`,
    );
  const html =
    page.text ?? Buffer.from(page.blob ?? "", "base64").toString("utf8");
  if (!/<html|<body|<script/i.test(html)) throw new Error("The card is empty.");
  const csp = policy(page._meta?.ui?.csp);
  step(`The card loads (${Math.round(html.length / 1024)} KB)`);
  return { html, csp };
}
