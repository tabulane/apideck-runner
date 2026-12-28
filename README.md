# ApiDeck — .http File Runner & API Tester for VS Code

Run the requests in your `.http` files and inspect responses, without leaving the editor.

## Features

- **Run Request at Cursor** — sends the request block under your cursor and opens a
  preview with status, headers and body
- `@variables` and `# @name` support, `{{variable}}` substitution (missing variables are reported)
- **Run All Requests (Pro)** — execute a whole file in order, with one combined report
- **Export as cURL (Pro)** — turn any request into a ready-to-paste `curl` command
- **Run History (Pro)** — last 20 runs with status and timing, kept locally

## Free vs Pro

| Feature | Free | Pro |
|---|:---:|:---:|
| Run a single request | ✓ | ✓ |
| Run all requests in file | — | ✓ |
| cURL export | — | ✓ |
| Run history | — | ✓ |

Pro is a one-time purchase licence sold through Gumroad:
<https://tabulane.gumroad.com/l/apideck-pro>. Buy the licence there,
then run **ApiDeck: Activate License Key** and paste the key from your receipt.
The Marketplace listing itself never asks for your legal name or address.

Example:

```http
@baseUrl = https://api.example.com

### Get user
# @name getUser
GET {{baseUrl}}/users/42 HTTP/1.1
Accept: application/json

### Create user
POST {{baseUrl}}/users
Content-Type: application/json

{"name": "Ada"}
```

## Commands

- `ApiDeck: Run Request at Cursor`
- `ApiDeck: Run All Requests (Pro)`
- `ApiDeck: Export as cURL (Pro)`
- `ApiDeck: Show Run History (Pro)`
- `ApiDeck: Activate License Key`
- `ApiDeck: Show License Status`

## Privacy

- Requests go only to the URLs in your own files, when you run them.
- Response bodies are shown locally; the run history (method/URL/status/timing)
  is stored in VS Code global state on your machine.
- The only other network request is license verification against Gumroad.
- The license key is stored in VS Code **SecretStorage**.
- Gumroad is the merchant of record; buyers see only the store/profile name
  and a support email.

## License & Terms

The source code in this repository is MIT licensed (see `LICENSE`).

Pro features are commercial software licensed to the purchaser through Gumroad:
one license key per purchaser (or per seat, where seat purchase is enabled),
for use on your own machines. Redistributing the packaged extension (.vsix),
sharing or reselling license keys, and removing copyright notices are not
permitted. Gumroad can revoke keys for purchases that are refunded or charged back.

## More from Tabulane

- [DataConvert](https://marketplace.visualstudio.com/items?itemName=tabulane.dataconvert) — Convert JSON, CSV, TSV and YAML locally.
- [MdTable](https://marketplace.visualstudio.com/items?itemName=tabulane.mdtable) — Format and convert Markdown tables.
- [EnvManager](https://marketplace.visualstudio.com/items?itemName=tabulane.envmanager-pro) — Mask and validate .env files.
- [RegexLab](https://marketplace.visualstudio.com/items?itemName=tabulane.regexlab) — Test regex, highlight matches and generate code.
- [CronExplain](https://marketplace.visualstudio.com/items?itemName=tabulane.cronexplain) — Explain cron expressions and preview next runs.
- [PortDeck](https://marketplace.visualstudio.com/items?itemName=tabulane.portdeck) — See listening ports and free busy ports.
- [DriftGuard](https://marketplace.visualstudio.com/items?itemName=tabulane.driftguard) — Scan for leaked secrets and .env drift.
- [ReleaseNote](https://marketplace.visualstudio.com/items?itemName=tabulane.releasenote) — Generate release notes from git history.
- [AiCommitMate](https://marketplace.visualstudio.com/items?itemName=tabulane.aicommitmate) — Generate commit messages from your staged diff (BYOK AI).
- [LogLens](https://marketplace.visualstudio.com/items?itemName=tabulane.loglens-plus) — Filter, summarize and export log files.
- [TeamConfigSync](https://marketplace.visualstudio.com/items?itemName=tabulane.teamconfigsync) — Share and compare VS Code settings with your team.
- [UpdateRadar](https://marketplace.visualstudio.com/items?itemName=tabulane.updateradar) — Check npm dependencies against the registry.

All run locally, with optional Pro licenses via Gumroad.
