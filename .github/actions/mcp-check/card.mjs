// The card in a real browser at iPhone width, held by the official MCP Apps
// bridge as a chat app holds it: in an iframe that gets exactly the height the
// card asks for, under the security policy the card declares.

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { AppBridge } from "@modelcontextprotocol/ext-apps/app-bridge";

const HOST = "https://host.example/";
const CARD = "https://card.example/";
const HOST_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#faf9f5}iframe{display:block;border:0;width:100%;height:0}</style>
<iframe id="card" sandbox="allow-scripts allow-same-origin"></iframe>
<script>addEventListener("message",(e)=>{if(e.origin==="${CARD.slice(0, -1)}")window.toHost(e.data)})</script>`;

/** Runs in the card before its own code: notes what the policy blocked and what broke. */
const WATCH = () => {
  addEventListener("securitypolicyviolation", (e) =>
    console.error(`[blocked] ${e.effectiveDirective} ${e.blockedURI}`),
  );
};

async function open(page, { html, csp }, hostContext, links) {
  const seen = { heights: [], asked: [], opened: [], trouble: [] };
  page.on("pageerror", (e) => seen.trouble.push(e.message));
  page.on(
    "console",
    (m) =>
      m.text().startsWith("[blocked]") && seen.trouble.push(m.text().slice(10)),
  );
  await page.addInitScript(WATCH);
  await page.route(HOST, (r) =>
    r.fulfill({ contentType: "text/html", body: HOST_PAGE }),
  );
  await page.route(CARD, (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      headers: { "content-security-policy": csp },
      body: html,
    }),
  );

  const transport = {
    start: async () => {},
    close: async () => {},
    send: (message) =>
      page.evaluate(
        ([m, to]) =>
          document.querySelector("#card").contentWindow.postMessage(m, to),
        [message, CARD.slice(0, -1)],
      ),
  };
  await page.exposeFunction("toHost", (m) => transport.onmessage?.(m));
  await page.goto(HOST);

  const bridge = new AppBridge(
    null,
    { name: "connector check", version: "1.0.0" },
    links ? { openLinks: {} } : {},
    {
      hostContext: {
        theme: "light",
        displayMode: "inline",
        platform: "mobile",
        ...hostContext,
      },
    },
  );
  bridge.onopenlink = async ({ url }) => {
    seen.opened.push(url);
    return { isError: true };
  };
  bridge.onrequestdisplaymode = async ({ mode }) => {
    seen.asked.push(mode);
    return { mode: "inline" };
  };
  bridge.oncalltool = async () => ({
    content: [{ type: "text", text: "Not available." }],
    isError: true,
  });
  bridge.addEventListener("sizechange", ({ height }) => {
    if (height === undefined) return;
    seen.heights.push(height);
    page
      .evaluate(
        (h) => (document.querySelector("#card").style.height = `${h}px`),
        height,
      )
      .catch(() => {});
  });
  const ready = new Promise((resolve) =>
    bridge.addEventListener("initialized", resolve),
  );
  await bridge.connect(transport);
  await page.evaluate(
    (src) => (document.querySelector("#card").src = src),
    CARD,
  );
  await within(
    ready,
    15_000,
    "The card never says that it is ready, so the app keeps showing a spinner.",
  );
  const frame = page.frames().find((f) => f.url().startsWith(CARD));
  page.on("framenavigated", (f) => {
    if (f === frame) seen.left = f.url();
  });
  return { bridge, frame, seen };
}

function within(promise, ms, words) {
  let timer;
  const late = new Promise(
    (_, no) => (timer = setTimeout(() => no(new Error(words)), ms)),
  );
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

async function until(test, ms = 6_000) {
  const end = Date.now() + ms;
  let last;
  do {
    last = await test();
    if (last === true) return true;
    await new Promise((r) => setTimeout(r, 150));
  } while (Date.now() < end);
  return last;
}

const words = (frame) =>
  frame.evaluate(() => document.body.innerText.replace(/\s+/g, " ").trim());

/** Every button or link a person can see, with what it is called. */
const controls = (frame) =>
  frame
    .locator(
      "button:visible, a[href]:visible, [role=button]:visible, [role=link]:visible",
    )
    .all();
const called = (control) =>
  control.evaluate(
    (e) =>
      e.getAttribute("aria-label") ||
      e.title ||
      e.innerText.trim() ||
      e.tagName,
  );

/** The whole card is on screen: nothing cut off below or beside it. */
async function whole(frame) {
  const { cut, sideways, height } = await frame.evaluate(() => ({
    cut: Math.ceil(document.body.getBoundingClientRect().bottom) - innerHeight,
    sideways: document.documentElement.scrollWidth - innerWidth,
    height: innerHeight,
  }));
  if (cut > 1) return `${cut} px at the bottom are cut off`;
  if (height < 40) return `it is only ${height} px high`;
  if (sideways > 1) return `it is ${sideways} px too wide`;
  return true;
}

export const HOSTS = {
  "no full screen": {
    context: { availableDisplayModes: ["inline"] },
    links: true,
    async check({ frame, seen }) {
      for (const control of await controls(frame)) {
        const name = await called(control);
        if (/full.?screen/i.test(name)) {
          throw new Error(
            `The card shows "${name}", which does nothing in an app without full screen.`,
          );
        }
      }
      if (seen.asked.length)
        throw new Error(
          "The card asked for full screen by itself, in an app without it.",
        );
    },
  },
  "links refused": {
    context: { availableDisplayModes: ["inline"] },
    links: true,
    async check({ frame, seen }) {
      const tapped = [];
      for (const control of (await controls(frame)).slice(0, 12)) {
        if (!(await control.isVisible())) continue;
        const name = await called(control);
        const was = await words(frame);
        tapped.push(name);
        await control.click({ timeout: 3_000 }).catch((error) => {
          throw new Error(
            `"${name}" can't be tapped: ${error.message.split("\n")[0]}`,
          );
        });
        await until(() => seen.opened.length > 0 || !!seen.left, 700);
        if (seen.left)
          throw new Error(
            `Tapping "${name}" replaces the card with ${seen.left}.`,
          );
        if (!seen.opened.length) continue;
        const told = await until(
          async () => (await words(frame)) !== was || "nothing changed",
          3_000,
        );
        if (told !== true) {
          throw new Error(
            `"${name}" does nothing when the app refuses to open its link. The card should say so.`,
          );
        }
        return `"${name}" says so when the app won't open its link`;
      }
      if (tapped.length)
        return `no link among ${tapped.map((t) => `"${t}"`).join(", ")}`;
      return "it has no link to refuse";
    },
  },
};

export async function draw({ card, result, args, out, step }) {
  const { chromium, webkit } = await import("playwright");
  await mkdir(out, { recursive: true });
  for (const [engine, type] of Object.entries({ webkit, chromium })) {
    const browser = await type.launch();
    try {
      for (const [name, host] of Object.entries(HOSTS)) {
        const context = await browser.newContext({
          viewport: { width: 390, height: 760 },
          deviceScaleFactor: 2,
          hasTouch: true,
          isMobile: engine === "chromium",
        });
        const page = await context.newPage();
        const shot = (when) =>
          page.screenshot({
            path: join(out, `${engine}-${name.replace(/ /g, "-")}-${when}.png`),
            fullPage: true,
          });
        try {
          const view = await open(page, card, host.context, host.links);
          await view.bridge.sendToolInput({ arguments: args });
          const waiting = await words(view.frame);
          await view.bridge.sendToolResult(result);
          const drew = await until(async () => {
            const now = await words(view.frame);
            return now.length > 0 && now !== waiting
              ? true
              : "it never showed the result";
          });
          if (drew !== true) throw new Error(`The card opened, but ${drew}.`);
          const fits = await until(() => whole(view.frame));
          if (fits !== true)
            throw new Error(`The card is not whole at 390 px: ${fits}.`);
          await shot("drawn");
          const note = await host.check(view);
          if (view.seen.trouble.length) {
            throw new Error(
              `The card's own security policy or code got in its way: ${[...new Set(view.seen.trouble)].join("; ")}`,
            );
          }
          await within(
            view.bridge.teardownResource({}),
            5_000,
            "The card doesn't answer when the app puts it away, so the app waits.",
          );
          step(
            `The card draws in ${engine}, in an app with ${name}${note ? `: ${note}` : ""}`,
          );
        } catch (error) {
          await shot("failed").catch(() => {});
          throw new Error(`${engine}, ${name}: ${error.message}`);
        } finally {
          await context.close();
        }
      }
    } finally {
      await browser.close();
    }
  }
}
