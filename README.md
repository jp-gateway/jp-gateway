# JP Gateway (`jp-gateway.dev`)

**Official Japanese Public-Registry & Compliance Data Hub for AI Agents — Pay-Per-Call via x402 v2 (Base Mainnet USDC) & Remote MCP.**

No account signup. No Japanese-language government API application. No API keys. Every paid response includes a cryptographic **HMAC-SHA256 `audit_receipt`** binding the payload to official Japanese primary sources (METI gBizINFO, MLIT Real Estate Transaction Data, FSA EDINET v2, Japan Meteorological Agency, Japanese statutory calendars & tax rules).

- **Live Gateway:** `https://jp-gateway.dev`
- **Remote MCP Endpoint:** `https://jp-gateway.dev/mcp` (Streamable HTTP / JSON-RPC 2.0)
- **LLM Catalog:** `https://jp-gateway.dev/llms.txt`
- **OpenAPI 3.1 Spec:** `https://jp-gateway.dev/openapi.json`
- **Agent Skills Discovery:** `https://jp-gateway.dev/skill.md` & `/.well-known/agent-skills/index.json`
- **Pricing Manifest:** `https://jp-gateway.dev/.well-known/pricing`
- **External Verification:** Live x402 v2 settlement & delivery verified on Base Mainnet (`SettledScout` & `vet402-observatory` / x402 Bazaar indexed)

---

## Endpoints Overview

### Free Endpoints (Zero Auth, Zero Payment)

| Method & Path | What It Solves |
|---|---|
| `GET /free/status` | Live service health, version, and network discovery |
| `GET /free/wareki` | Deterministic Japanese Era (Reiwa/Heisei/Showa) & fiscal year conversion |
| `GET /free/business-day` | Exact Japanese national holidays (including substitute holidays) & bank business days |

### Paid Endpoints (x402 v2 — Exact USDC on Base Mainnet `eip155:8453`)

Append `?compact=1` to any endpoint to cut LLM output tokens while keeping core facts and audit receipts.

| Method & Path | Price (USDC) | Primary Source / Capability |
|---|---|---|
| `GET /paid/ping` | `$0.01` | x402 v2 payment & HMAC-SHA256 audit-receipt connectivity test |
| `GET /paid/address/normalize` | `$0.02` | Japanese address to JIS / ISO-3166-2 + English international shipping label |
| `GET /paid/disaster/latest` | `$0.03` | Live Japan Meteorological Agency (JMA) seismic/earthquake feed |
| `POST /paid/invoice/verify` | `$0.05` | Deterministic T+13 Qualified Invoice format & 10%/8% tax calculation |
| `GET /paid/company/search` | `$0.15` | METI gBizINFO corporate search by name & prefecture |
| `GET /paid/travel/japan-brief` | `$0.15` | Inbound Japan briefing: JMA alerts, stay holidays, Nov 2026 tax-free rules, 50/60Hz |
| `GET /paid/risk/japan-ops` | `$0.20` | 0-100 prefecture supply-chain risk score (JMA weather, 24h quakes, tsunami, bank calendar) |
| `POST /paid/trade/jp-check` | `$0.20` | Cross-border EC & Nov 2026 New Tax-Free Refund compliance pack |
| `GET /paid/company/verify` | `$0.25` | Official METI gBizINFO KYB verification (active/closed status, English address, activity signals) |
| `GET /paid/company/signals` | `$0.35` | Deep corporate signals: subsidies, public tenders, certifications, EDINET finance, MHLW ESG |
| `GET /paid/realestate/jp-market` | `$0.25` | Official MLIT Japan real estate market stats (median/avg JPY, JPY/sqm & tsubo, districts) |
| `GET /paid/company/filings` | `$0.25` | Official FSA EDINET v2 statutory corporate filings & 5% large-holding radar |

---

## Quickstart 1: Connect via Remote MCP (10 Seconds)

Add to Claude Desktop, Cursor, or any Streamable HTTP MCP client (`examples/mcp-client-config.json`):

```json
{
  "mcpServers": {
    "jp-gateway": {
      "url": "https://jp-gateway.dev/mcp"
    }
  }
}
```

---

## Quickstart 2: Ready-to-Run Autonomous x402 Buyer Kits

Run free dry-runs immediately (no wallet required), or pass `--live` with a Base Mainnet USDC wallet to automate Japanese KYB & operational risk monitoring:

```bash
# 1. Free dry-run (checks live gateway + prints estimated USDC cost)
npm run kyb:dry
npm run risk:dry

# 2. Live autonomous x402 v2 execution (with hard --max-usd spend cap)
npm install
EVM_PRIVATE_KEY=0xYOUR_KEY node examples/jp-kyb-batch.mjs examples/sample-suppliers.csv --live --max-usd=2.0
EVM_PRIVATE_KEY=0xYOUR_KEY node examples/jp-ops-risk-monitor.mjs --prefectures=Tokyo,Aichi,Osaka --live --max-usd=1.0
```

### Minimal Code Example (`@x402/fetch` v2)

```js
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

const client = new x402Client();
registerExactEvmScheme(client, { signer: privateKeyToAccount(process.env.EVM_PRIVATE_KEY) });
const paidFetch = wrapFetchWithPayment(fetch, client);

const res = await paidFetch(
  "https://jp-gateway.dev/paid/company/verify?corporate_number=1000012010001&compact=1"
);
console.log(await res.json());
```

---

## Primary Sources, Trust & Legal Notice

- **Corporate Data:** Powered by METI gBizINFO (`https://info.gbiz.go.jp/`, PDL 1.0) & MHLW Shokuba-Labo.
- **Disaster & Weather Data:** Powered by Japan Meteorological Agency (JMA) public feeds.
- **Policies:** [Terms of Service](https://jp-gateway.dev/terms) · [Privacy Policy](https://jp-gateway.dev/privacy) · [Subprocessors](https://jp-gateway.dev/subprocessors) · [Security Policy](https://jp-gateway.dev/.well-known/security.txt)
- **Disclaimer:** JP Gateway provides informational public-record structuring and deterministic calculations only. It is not affiliated with the Government of Japan and does not provide legal, tax, or investment advice.


### Primary Government Data Attribution (v1.8.0)

- **MLIT (Real Estate Market Data):** このサービスは、国土交通省の不動産情報ライブラリのAPI機能を使用していますが、提供情報の最新性、正確性、完全性等が保証されたものではありません ([reinfolib.mlit.go.jp](https://www.reinfolib.mlit.go.jp/) — Independently structured and aggregated by JP Gateway; informational reference only.)
- **FSA EDINET API v2:** Derived and structured from Financial Services Agency of Japan EDINET filing metadata ([disclosure2.edinet-fsa.go.jp](https://disclosure2.edinet-fsa.go.jp/) — Informational only; not investment advice.)
