import assert from "node:assert/strict";
import { test } from "node:test";
import { approval, walk } from "./sign-in.mjs";
import { Browser, postForm } from "./browser.mjs";
import { check } from "./check.mjs";
import { policy } from "./tools.mjs";
import { connector, GOOD_CARD, SITE } from "./fixture.mjs";

const settings = {
  name: "Test",
  url: `${SITE}/mcp`,
  worker: "test",
  read: { tool: "find", expect: "found" },
};

async function run(faults, options = {}, html) {
  const server = await connector(faults, html);
  const steps = [];
  try {
    await check(settings, {
      via: server.via,
      standIn: true,
      browser: false,
      step: (s) => steps.push(s),
      ...options,
    });
    return steps;
  } finally {
    await server.close();
  }
}

test("a good connector passes, from the sign-in to the card", async () => {
  const steps = await run({});
  assert.match(
    steps.join("\n"),
    /asks for a sign-in[\s\S]*second tap[\s\S]*gets its token[\s\S]*sees 1 tools[\s\S]*card loads/,
  );
});

test("Events on 2026-12-29: a second tap on Approve is refused", async () => {
  await assert.rejects(
    run({ approveOnce: true }),
    /approved twice, as a phone does.*answered 400/,
  );
});

test("a way back that can be loaded only once", async () => {
  await assert.rejects(
    run({ callbackOnce: true }),
    /did not come back to Claude/,
  );
});

test("a 401 that doesn't say where to sign in", async () => {
  await assert.rejects(run({ noPointer: true }), /should ask for a sign-in/);
});

test("a read that answers with an error", async () => {
  await assert.rejects(
    run({ toolFails: true }),
    /answered with an error: No database/,
  );
});

test("the wanted version has to be the one that answers", async () => {
  assert.match(
    (await run({ version: "abcdef12-new" }, { version: "abcdef12-new" }))[0],
    /Version abcdef12/,
  );
});

test("the sign-in page of an identity provider ends the walk", async () => {
  const pages = {
    [`${SITE}/authorize`]: new Response("", {
      status: 302,
      headers: { location: "https://identity.test/login" },
    }),
    "https://identity.test/login": new Response(
      "<title>Sign in</title><form method=post></form>",
    ),
  };
  const page = await walk(
    new Browser(async (url) => pages[url]),
    `${SITE}/authorize`,
    SITE,
    () => {},
  );
  assert.equal(page.url, "https://identity.test/login");
});

test("reads a form and presses the button that says yes", () => {
  const form = postForm(
    `<form><input name=q></form><form method="post" action="/a?b=1&amp;c=2"><input type="hidden" name="k" value="&quot;v&quot;">
     <button type="submit" name="d" value="deny">Deny</button><button type="submit" name="d" value="approve"><b>Approve</b></button></form>`,
  );
  assert.equal(form.action, "/a?b=1&c=2");
  assert.deepEqual(approval(form), { k: '"v"', d: "approve" });
});

test("the card's policy holds only what the card declares", () => {
  const csp = policy({ resourceDomains: ["https://assets.example"] });
  assert.match(csp, /img-src 'self' data: blob: https:\/\/assets\.example/);
  assert.match(csp, /connect-src 'none'/);
  assert.throws(
    () => policy({ connectDomains: ["https://a.example/path; script-src *"] }),
    /only takes an origin/,
  );
});

// Real browsers: CI only, where they are installed.
const browsers = { skip: !process.env.MCP_CHECK_BROWSERS, timeout: 180_000 };
const drawn = (html) => run({}, { browser: true, out: "test-results" }, html);

test(
  "a good card draws in both browsers, with and without its links",
  browsers,
  async () => {
    const steps = await drawn(GOOD_CARD);
    assert.equal(steps.filter((s) => s.startsWith("The card draws")).length, 4);
  },
);

for (const [name, from, to, words] of [
  [
    "never says it is ready",
    `send({ method: "ui/notifications/initialized" });`,
    "",
    /keeps showing a spinner/,
  ],
  [
    "is cut off",
    "getBoundingClientRect().height)",
    "getBoundingClientRect().height - 25)",
    /cut off/,
  ],
  [
    "offers full screen where there is none",
    "Open website",
    "Open full screen",
    /does nothing in an app without full screen/,
  ],
  [
    "has a dead link",
    "if (r.isError)",
    "if (false)",
    /does nothing when the app refuses/,
  ],
  [
    "doesn't answer when it is put away",
    `send({ id: m.id, result: {} })`,
    "0",
    /the app waits/,
  ],
  [
    "loads what it never declared",
    '<div id="app">',
    `<img src="https://elsewhere.example/a.png"><div id="app">`,
    /security policy/,
  ],
]) {
  test(`a card that ${name}`, browsers, async () => {
    assert.ok(GOOD_CARD.includes(from));
    await assert.rejects(drawn(GOOD_CARD.replace(from, to)), words);
  });
}
