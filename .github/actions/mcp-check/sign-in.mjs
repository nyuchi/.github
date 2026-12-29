// The sign-in, as Claude and a phone go through it: discovery, registration,
// our consent page, and on to the sign-in page. Nobody signs in. With
// `standIn`, a local server's stand-in for the identity provider finishes it.

import { auth } from "@modelcontextprotocol/client";
import { bare, Browser, pageTitle, postForm } from "./browser.mjs";

/** Where Claude has the sign-in come back to. */
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

/**
 * Who this check is, for a server that reads a client's details from an
 * address instead of having it register. It leaves no new client behind. (Not in
 * this repository: a firewall on the way refuses an address with "/.github/".)
 */
const CLIENT =
  process.env.MCP_CHECK_CLIENT ??
  "https://raw.githubusercontent.com/mukoko-dev/kweli-mcp/main/connector-check-client.json";

/** An OAuth client that remembers what the SDK gives it and opens nothing. */
class Client {
  redirectUrl = REDIRECT;
  clientMetadataUrl = CLIENT;
  clientMetadata = {
    client_name: "Mukoko connector check",
    redirect_uris: [REDIRECT],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
  #state = crypto.randomUUID();
  state = () => this.#state;
  clientInformation = () => this.client;
  saveClientInformation = (client) => void (this.client = client);
  tokens = () => this.saved;
  saveTokens = (tokens) => void (this.saved = tokens);
  redirectToAuthorization = (url) => void (this.authorize = url.href);
  saveCodeVerifier = (verifier) => void (this.verifier = verifier);
  codeVerifier = () => this.verifier;
  discoveryState = () => this.found;
  saveDiscoveryState = (found) => void (this.found = found);
}

const NO = /\b(deny|cancel|decline|reject|no)\b/i;

/** Sends a form with the button that says yes. */
export function approval(form) {
  const yes =
    form.buttons.find((b) => !NO.test(b.label) && !NO.test(b.value)) ?? {};
  return yes.name ? { ...form.fields, [yes.name]: yes.value } : form.fields;
}

/** Where an identity provider sends the person after a sign-in it let through. */
function signedInAt(address) {
  const asked = new URL(address).searchParams;
  if (!asked.get("redirect_uri")) return undefined;
  const back = new URL(asked.get("redirect_uri"));
  back.searchParams.set("code", "stand-in");
  back.searchParams.set("state", asked.get("state") ?? "");
  return back.href;
}

/**
 * Follows the sign-in from `start` to the first page that another site shows.
 * Every form of ours on the way is sent twice, as a phone does after a second
 * tap: once more with the cookies from before, and once more with the ones the
 * first answer set. Each time the person must get to the same place.
 */
export async function walk(browser, start, ours, step, standIn = false) {
  let page = await browser.request(start);
  for (let i = 0; i < 12; i++) {
    if (page.next) {
      if (page.next.startsWith(REDIRECT)) return page;
      const back =
        standIn && new URL(page.next).origin !== ours && signedInAt(page.next);
      if (back) {
        // A phone can load the address it comes back to twice.
        await browser.copy().request(back);
        page = await browser.request(back);
        step("The way to the identity provider and back is set up");
      } else {
        page = await browser.request(page.next);
      }
      continue;
    }
    const form = postForm(page.html);
    if (new URL(page.url).origin !== ours || page.status !== 200 || !form)
      return page;
    const action = new URL(form.action || page.url, page.url).href;
    const answer = approval(form);
    const shown = pageTitle(page.html);

    const early = browser.copy();
    const first = await browser.request(action, { form: answer });
    if (!first.next) return first;
    if (/callback/.test(new URL(action).pathname)) {
      // The code from the identity provider works once, by design.
      page = first;
      continue;
    }
    for (const [who, phone] of [
      ["with the same cookies", early],
      ["after the first answer arrived", browser.copy()],
    ]) {
      const again = await phone.request(action, { form: answer });
      if (!again.next || bare(again.next) !== bare(first.next)) {
        throw new Error(
          `"${shown}" was approved twice, as a phone does after a second tap. The second time (${who}) ` +
            `it answered ${again.status} and the sign-in stopped: ${again.html.slice(0, 200)}`,
        );
      }
    }
    step(`A second tap on Approve still goes on to the sign-in page`);
    page = first;
  }
  throw new Error("The sign-in kept redirecting and never got to a page.");
}

export async function signIn({ url, fetch, standIn, step }) {
  const client = new Client();
  await auth(client, { serverUrl: url, fetchFn: fetch });
  if (!client.authorize)
    throw new Error("Discovery gave no address to sign in at.");
  step(`Claude can find the sign-in and register (${bare(client.authorize)})`);

  const ours = new URL(url).origin;
  const browser = new Browser(fetch);
  const page = await walk(browser, client.authorize, ours, step, standIn);

  if (!standIn) {
    const where = new URL(page.url);
    const title = pageTitle(page.html);
    if (
      page.status !== 200 ||
      where.origin === ours ||
      !/<form|<input|<script/i.test(page.html)
    ) {
      throw new Error(
        `The sign-in stopped at ${bare(page.url)} with ${page.status}: ${title || page.html.slice(0, 200)}`,
      );
    }
    if (
      /error/i.test(where.pathname) ||
      /\b(error|invalid|went wrong|couldn.t sign)\b/i.test(title)
    ) {
      throw new Error(
        `The sign-in page is an error page: "${title}" at ${bare(page.url)}`,
      );
    }
    step(`The sign-in page opens ("${title}" at ${where.host})`);
    return undefined;
  }

  if (!page.next?.startsWith(REDIRECT)) {
    throw new Error(
      `The sign-in did not come back to Claude. It stopped at ${bare(page.url)} with ${page.status}: ${page.html.slice(0, 200)}`,
    );
  }
  const back = new URL(page.next).searchParams;
  if (back.get("error"))
    throw new Error(
      `The sign-in came back with "${back.get("error")}": ${back.get("error_description")}`,
    );
  if (back.get("state") !== client.state())
    throw new Error(
      "The sign-in came back with another state than Claude sent.",
    );
  await auth(client, {
    serverUrl: url,
    fetchFn: fetch,
    authorizationCode: back.get("code"),
    iss: back.get("iss") ?? undefined,
  });
  if (!client.saved?.access_token)
    throw new Error("The code did not turn into a token.");
  step("The sign-in finishes and Claude gets its token");
  return client;
}
