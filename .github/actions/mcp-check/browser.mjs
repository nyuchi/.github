// A browser with no screen: it keeps cookies and follows redirects one at a
// time, so the sign-in can be walked the way a phone walks it.

/** The first `<form method="post">` of a page, or undefined. */
export function postForm(html) {
  for (const [, attrs, body] of html.matchAll(
    /<form\b([^>]*)>([\s\S]*?)<\/form>/gi,
  )) {
    if (!/\bmethod\s*=\s*["']?post\b/i.test(attrs)) continue;
    const fields = {};
    for (const [tag] of body.matchAll(/<input\b[^>]*>/gi)) {
      if (attr(tag, "name") && /\btype\s*=\s*["']?hidden/i.test(tag)) {
        fields[attr(tag, "name")] = attr(tag, "value") ?? "";
      }
    }
    const buttons = [
      ...body.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gi),
    ].map(([, tag, label]) => ({
      name: attr(tag, "name"),
      value: attr(tag, "value") ?? "",
      label: decode(label.replace(/<[^>]*>/g, " ")).trim(),
    }));
    return { action: attr(`<form ${attrs}>`, "action") ?? "", fields, buttons };
  }
  return undefined;
}

function attr(tag, name) {
  const m = tag.match(
    new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"),
  );
  return m ? decode(m[1] ?? m[2] ?? m[3]) : undefined;
}

function decode(text) {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(Number.parseInt(n, 16)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function pageTitle(html) {
  return decode(
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "",
  ).trim();
}

/** An address without its query, which can hold codes. */
export function bare(url) {
  const u = new URL(url);
  return u.origin + u.pathname;
}

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1";

export class Browser {
  /** @param {typeof fetch} fetchFn */
  constructor(fetchFn, jar = new Map()) {
    this.fetch = fetchFn;
    this.jar = jar;
  }

  /** The same browser at this moment: what it sends next changes nothing here. */
  copy() {
    return new Browser(
      this.fetch,
      new Map([...this.jar].map(([h, c]) => [h, new Map(c)])),
    );
  }

  async request(url, { form } = {}) {
    const { host, origin } = new URL(url);
    const headers = {
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en",
      "user-agent": IPHONE,
    };
    const cookies = this.jar.get(host);
    if (cookies?.size)
      headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    if (form) {
      headers.origin = origin;
      headers["content-type"] = "application/x-www-form-urlencoded";
    }
    const res = await this.fetch(url, {
      method: form ? "POST" : "GET",
      redirect: "manual",
      headers,
      body: form ? new URLSearchParams(form).toString() : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    for (const line of res.headers.getSetCookie()) this.#keep(host, line);
    const location = res.headers.get("location");
    return {
      url,
      status: res.status,
      html: await res.text(),
      next: location ? new URL(location, url).href : undefined,
    };
  }

  #keep(host, line) {
    const [pair, ...attrs] = line.split(";").map((p) => p.trim());
    const eq = pair.indexOf("=");
    if (eq < 1) return;
    const cookies = this.jar.get(host) ?? new Map();
    this.jar.set(host, cookies);
    const gone =
      attrs.some((a) => /^max-age=(0|-\d+)$/i.test(a)) ||
      eq === pair.length - 1;
    if (gone) cookies.delete(pair.slice(0, eq));
    else cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
}
