# Check an MCP connector

Uses one of our connectors the way Claude does and fails when a person would get stuck. It runs before a release, right after it, and on a schedule.

## Settings

Each connector keeps `.github/connector-check.json`:

| Key      | What it says                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------- |
| `name`   | The connector's name, for reports.                                                              |
| `url`    | The address people add to Claude.                                                               |
| `worker` | The Cloudflare Worker's name.                                                                   |
| `signIn` | `false` when nothing asks for a sign-in. Otherwise leave it out.                                |
| `open`   | `true` when the tools can be listed and `read` can be called without signing in.                |
| `gated`  | With `open`: a tool that must ask for a sign-in.                                                |
| `read`   | A read-only `tool`, its `arguments`, and optionally `expect`, a pattern the answer has to hold. |
| `card`   | `false` when `read` draws no card yet. Otherwise leave it out.                                  |

The Worker answers every request with an `x-worker-version` header that holds its version id, from the [version metadata binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/version-metadata/). Without it, nobody can tell whether the new version answered.

## What it can't see

- The Claude apps themselves. The browsers and the bridge are the ones the apps are built on, at the size of an iPhone.
- Anything after the sign-in page on the live address, because no real person signs in. A connector that is closed until then runs the check on a local copy too, with `via` and `stand-in`, where the identity provider is played by the check.

## Tests

`npm ci && npm test`. The card's tests need browsers: `MCP_CHECK_BROWSERS=1 npm test`.
