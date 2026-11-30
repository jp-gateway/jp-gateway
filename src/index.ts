import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { cors } from "hono/cors";
import { paymentMiddleware } from "x402-hono";
import { createFacilitatorConfig } from "@coinbase/x402";
import { gatewayJson, type AppBindings } from "./lib/gateway";
import { analyzeJapanBusinessDay } from "./lib/jp-calendar";
import { fetchLatestJapanQuakes } from "./lib/jma";
import { verifyJapaneseInvoice, type InvoiceVerifyInput } from "./lib/jp-invoice";
import { normalizeJapaneseAddress } from "./lib/jp-address";
import { handleMcpJsonRpc } from "./lib/mcp";

const app = new Hono<{ Bindings: AppBindings }>();

// 売上受取用アドレス（アドレス1：公開アドレス）
const PAY_TO_ADDRESS = "0x970aD928729E886463c129F8f85bdBf855DedC6A";
// Base Mainnet（本番USDC決済）
const NETWORK = "base" as const;

// 1. 現代最高水準のHTTPセキュリティヘッダー＆CORS保護（MCP対応ヘッダー含む）
app.use(
  "*",
  secureHeaders({
    strictTransportSecurity: "max-age=63072000; includeSubDomains; preload",
    xFrameOptions: "DENY",
    xContentTypeOptions: "nosniff",
    referrerPolicy: "no-referrer",
  }),
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-PAYMENT", "Authorization", "Mcp-Session-Id", "MCP-Protocol-Version"],
    exposeHeaders: ["X-PAYMENT-RESPONSE", "Mcp-Session-Id"],
    maxAge: 86400,
  })
);

// 2. 異常長URL＆大容量POSTペイロード（最大64KB）遮断ガード
app.use("*", async (c, next) => {
  if (c.req.url.length > 2048) {
    return c.json({ ok: false, error: "URI too long (max 2048 chars)" }, 414);
  }
  const contentLength = Number(c.req.header("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 65536) {
    return c.json({ ok: false, error: "Payload too large (max 64KB)" }, 413);
  }
  await next();
});

// 3. x402 自動課金ミドルウェア（Base Mainnet / Coinbase CDP Facilitator）
const PAID_ROUTES = {
      "GET /paid/ping": {
        price: "$0.01",
        network: NETWORK,
        config: {
          description:
            "Paid connectivity and HMAC-SHA256 cryptographic audit-receipt verification on jp-gateway.dev.",
        },
      },
      "GET /paid/disaster/latest": {
        price: "$0.03",
        network: NETWORK,
        config: {
          description:
            "Real-time Japan Meteorological Agency (JMA) earthquake feed normalized to English JSON with coordinates, Shindo intensity, and supply-chain alert level.",
        },
      },
      "POST /paid/invoice/verify": {
        price: "$0.05",
        network: NETWORK,
        config: {
          description:
            "Deterministic Japanese Qualified Invoice (インボイス制度) validator: verifies T+13-digit registration number check digit, legal fields, and exact 10%/8% consumption tax rounding once per rate.",
        },
      },
      "GET /paid/address/normalize": {
        price: "$0.02",
        network: NETWORK,
        config: {
          description:
            "Verify and normalize Japanese postal codes & addresses into JIS/ISO-3166-2 codes, full-width Kana, and international English shipping label format (FedEx/DHL/Shopify ready).",
        },
      },
    };

let cachedPaymentMiddleware: ReturnType<typeof paymentMiddleware> | null = null;

app.use("/paid/*", async (c, next) => {
  if (!cachedPaymentMiddleware) {
    if (!c.env.CDP_API_KEY_ID || !c.env.CDP_API_KEY_SECRET) {
      return c.json(
        { ok: false, error: "Payment facilitator credentials are not configured." },
        503
      );
    }
    const cdpFacilitator = createFacilitatorConfig(
      c.env.CDP_API_KEY_ID,
      c.env.CDP_API_KEY_SECRET
    );
    cachedPaymentMiddleware = paymentMiddleware(
      PAY_TO_ADDRESS,
      PAID_ROUTES,
      cdpFacilitator as Parameters<typeof paymentMiddleware>[2]
    );
  }
  return cachedPaymentMiddleware(c, next);
});

// 【玄関トップ】AI・開発者向けマニフェスト
app.get("/", (c) => {
  return gatewayJson(
    c,
    "/",
    {
      name: "JP Gateway",
      tagline: "Deterministic Japan Data, Verification & Execution Gateway for AI Agents",
      protocol: "x402 (USDC on Base) + Remote MCP",
      network: NETWORK,
      mcp_endpoint: "https://jp-gateway.dev/mcp",
      mcp_manifest: "https://jp-gateway.dev/.well-known/mcp.json",
      catalog_url: "https://jp-gateway.dev/llms.txt",
      compact_mode_hint: "Append ?compact=1 to minimize output tokens.",
      endpoints: {
        free: ["/free/status", "/free/wareki", "/free/business-day"],
        paid: [
          "/paid/ping",
          "/paid/disaster/latest",
          "/paid/invoice/verify",
          "/paid/address/normalize",
        ],
      },
    },
    {
      source: "jp-gateway.dev/registry",
      determinism: "cryptographic_deterministic",
    }
  );
});

// 【AIエージェント自動発見用】/.well-known/mcp.json
app.get("/.well-known/mcp.json", (c) => {
  return c.json({
    name: "jp-gateway",
    title: "JP Gateway — Deterministic Japan Data & x402 Hub",
    description:
      "Zero-hallucination Japan APIs for AI Agents: Wareki, Banking Business Days, real-time JMA earthquakes, Qualified Invoice verification, and international postal address normalization via x402 USDC.",
    version: "1.0.0",
    transport: {
      type: "streamable-http",
      url: "https://jp-gateway.dev/mcp",
    },
    llms_txt: "https://jp-gateway.dev/llms.txt",
    payment: {
      protocol: "x402",
      network: NETWORK,
      currency: "USDC",
    },
  });
});

// 【Remote MCPサーバー】Streamable HTTP JSON-RPC 2.0
app.get("/mcp", (c) => {
  return gatewayJson(
    c,
    "/mcp",
    {
      name: "jp-gateway",
      protocol: "Model Context Protocol (Streamable HTTP / JSON-RPC 2.0)",
      protocol_version: "2025-03-26",
      usage: "Send HTTP POST JSON-RPC 2.0 requests (initialize, tools/list, tools/call) to https://jp-gateway.dev/mcp.",
      manifest_url: "https://jp-gateway.dev/.well-known/mcp.json",
    },
    {
      source: "jp-gateway.dev/mcp",
      determinism: "cryptographic_deterministic",
    }
  );
});

app.post("/mcp", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON" } },
      400
    );
  }

  if (!body || typeof body !== "object" || (body as { jsonrpc?: unknown }).jsonrpc !== "2.0") {
    return c.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: expected JSON-RPC 2.0 object" } },
      400
    );
  }

  const country = (c.req.raw as Request & { cf?: { country?: string } }).cf?.country ?? "unknown";
  const userAgent = c.req.header("user-agent") ?? "unknown";

  const res = await handleMcpJsonRpc(
    body as { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> },
    {
      network: NETWORK,
      payTo: PAY_TO_ADDRESS,
      db: c.env?.jp_gateway_db,
      country,
      userAgent,
    }
  );

  if (res.body === null) {
    return c.body(null, res.status as 202);
  }
  return c.json(res.body, res.status as 200);
});

// 【AIエージェント用カタログ】llms.txt
app.get("/llms.txt", (c) => {
  const txt = `# JP Gateway (https://jp-gateway.dev)
> Deterministic Japan Data, Verification & Execution Gateway for AI Agents.
> Remote MCP Endpoint: https://jp-gateway.dev/mcp (Streamable HTTP / JSON-RPC 2.0)
> Payment Protocol: x402 (Pay-per-request USDC on Base, zero registration or API key required).
> Token Saver: Append ?compact=1 to any endpoint for ultra-compact JSON.
> Verifiable Trust: Every response includes primary-source provenance and an HMAC-SHA256 signed audit_receipt.

## Remote MCP Server
- POST https://jp-gateway.dev/mcp
  Connect directly from Claude, Cursor, or any MCP-compatible agent to access Japanese calendar tools and x402 paid endpoint discovery.

## Free Utility Endpoints (Zero-Latency, Always Free)
- GET https://jp-gateway.dev/free/status
  Health check, security posture, and active network info.
- GET https://jp-gateway.dev/free/wareki?year=2026
  Deterministic conversion from Western year to Japanese Era (Wareki) and Japanese Fiscal Year (April-March).
- GET https://jp-gateway.dev/free/business-day?date=2026-09-22
  Deterministic Japanese national holiday, substitute holiday, Citizens' holiday, and Banking Act business-day checker (plus next bank business day). Defaults to today (JST).

## Paid x402 Endpoints (USDC)
- GET https://jp-gateway.dev/paid/ping ($0.01 USDC)
  Verify x402 payment flow and receive an HMAC-SHA256 signed timestamped audit receipt.
- GET https://jp-gateway.dev/paid/disaster/latest?limit=5&min_magnitude=3.0 ($0.03 USDC)
  Real-time Japan Meteorological Agency (JMA) earthquake reports deduplicated by event ID, parsed into lat/lon/depth, English epicenter names, Shindo intensity, and overall risk alert level.
- POST https://jp-gateway.dev/paid/invoice/verify ($0.05 USDC)
  Deterministic Japanese Qualified Invoice (インボイス制度) validator & consumption tax engine. Checks T+13-digit NTA corporate check digit, mandatory legal fields, and exact integer rounding once per tax rate (10% standard / 8% reduced / 0% exempt).
- GET https://jp-gateway.dev/paid/address/normalize?postal_code=100-0001&street=1-1 ($0.02 USDC)
  Verify existence of any Japanese postal code and normalize into Kanji, full-width Kana, JIS/ISO-3166-2 prefecture codes, and international English shipping label format.
`;
  return c.text(txt);
});

// 【無料】稼働確認
app.get("/free/status", (c) => {
  return gatewayJson(
    c,
    "/free/status",
    {
      status: "operational",
      network: NETWORK,
      security: "HSTS+HMAC-SHA256+x402+D1+64KB-Guard",
      mcp_endpoint: "https://jp-gateway.dev/mcp",
      available_free: ["/free/status", "/free/wareki", "/free/business-day"],
      available_paid: [
        "/paid/ping",
        "/paid/disaster/latest",
        "/paid/invoice/verify",
        "/paid/address/normalize",
      ],
    },
    {
      source: "jp-gateway.dev/health",
      determinism: "cryptographic_deterministic",
    }
  );
});
app.get("/api/free/status", (c) => c.redirect("/free/status", 301));

// 【無料集客フック1】日本の和暦・会計年度変換
app.get("/free/wareki", (c) => {
  const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const rawYear = c.req.query("year");
  const year = rawYear ? Number(rawYear) : nowJst.getUTCFullYear();

  if (!Number.isInteger(year) || year < 1868 || year > 2200) {
    return c.json(
      { ok: false, error: "Invalid year parameter. Provide an integer between 1868 and 2200." },
      400
    );
  }

  const month = nowJst.getUTCMonth() + 1;
  const reiwaYear = year - 2018;
  const wareki =
    reiwaYear === 1
      ? "令和元年 (Reiwa 1)"
      : reiwaYear > 1
        ? `令和${reiwaYear}年 (Reiwa ${reiwaYear})`
        : `西暦${year}年 (Pre-Reiwa)`;

  const fiscalYear = month >= 4 ? year : year - 1;

  return gatewayJson(
    c,
    "/free/wareki",
    {
      input_year: year,
      wareki,
      reiwa_year: reiwaYear > 0 ? reiwaYear : null,
      japanese_fiscal_year: `FY${fiscalYear} (令和${fiscalYear - 2018}年度)`,
    },
    {
      source: "Cabinet Office of Japan (Japanese Era Ordinance)",
      determinism: "verified_calculation",
    }
  );
});

// 【無料集客フック2】日本の祝日・銀行営業日判定（翌営業日つき）
app.get("/free/business-day", (c) => {
  const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const dateStr = c.req.query("date") || nowJst.toISOString().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return c.json(
      { ok: false, error: "Invalid date format. Use YYYY-MM-DD (e.g. 2026-09-22)." },
      400
    );
  }

  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
    return c.json({ ok: false, error: "Non-existent calendar date." }, 400);
  }

  const year = parsed.getUTCFullYear();
  if (year < 2000 || year > 2099) {
    return c.json({ ok: false, error: "Date year must be between 2000 and 2099." }, 400);
  }

  const result = analyzeJapanBusinessDay(dateStr);

  return gatewayJson(c, "/free/business-day", result, {
    source: "Cabinet Office of Japan (Public Holidays Act) & Banking Act Enforcement Order",
    determinism: "verified_calculation",
  });
});

// 【有料：$0.01】課金＆監査レシート疎通確認
app.get("/paid/ping", (c) => {
  return gatewayJson(
    c,
    "/paid/ping",
    {
      paid_verified: true,
      message: "x402 payment verified on jp-gateway.dev",
    },
    {
      source: "jp-gateway.dev/x402-verifier",
      determinism: "cryptographic_deterministic",
    }
  );
});

// 【有料1号機：$0.03】リアルタイム日本の地震・防災速報＆影響レベル判定
app.get("/paid/disaster/latest", async (c) => {
  const rawLimit = c.req.query("limit");
  const rawMinMag = c.req.query("min_magnitude");

  const limit = rawLimit ? Number(rawLimit) : 5;
  const minMagnitude = rawMinMag ? Number(rawMinMag) : 0;

  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    return c.json({ ok: false, error: "limit must be an integer between 1 and 20." }, 400);
  }
  if (!Number.isFinite(minMagnitude) || minMagnitude < 0 || minMagnitude > 10) {
    return c.json({ ok: false, error: "min_magnitude must be a number between 0 and 10." }, 400);
  }

  try {
    const { quakes, cacheHit, fetchedAtUtc } = await fetchLatestJapanQuakes(c.env?.jp_gateway_db, {
      limit,
      minMagnitude,
    });

    const severityOrder = { normal: 0, elevated: 1, high: 2, critical: 3 };
    let highestAlert: "normal" | "elevated" | "high" | "critical" = "normal";
    for (const q of quakes) {
      if (severityOrder[q.alert_level] > severityOrder[highestAlert]) {
        highestAlert = q.alert_level;
      }
    }

    const actionHint =
      highestAlert === "critical"
        ? "CRITICAL: Major seismic activity detected. Check tsunami warnings and halt affected Japan operations immediately."
        : highestAlert === "high"
          ? "HIGH: Strong shaking reported in Japan. Verify logistics, rail, and regional facility status."
          : highestAlert === "elevated"
            ? "ELEVATED: Moderate seismic activity. Monitor updates; widespread disruption unlikely."
            : "NORMAL: No significant recent seismic disruption detected in filtered feed.";

    return gatewayJson(
      c,
      "/paid/disaster/latest",
      {
        overall_alert_level: highestAlert,
        agent_action_hint: actionHint,
        count: quakes.length,
        cache_hit: cacheHit,
        fetched_at_utc: fetchedAtUtc,
        earthquakes: quakes,
      },
      {
        source: "Japan Meteorological Agency (JMA) Official Feed (Government Standard Terms of Use / CC BY 4.0 compatible)",
        determinism: "official_primary_source",
        valid_until_utc: new Date(Date.now() + 60 * 1000).toISOString(),
      }
    );
  } catch (err) {
    return c.json(
      {
        ok: false,
        error: "Failed to retrieve upstream JMA earthquake feed",
        detail: err instanceof Error ? err.message : "unknown_error",
      },
      502
    );
  }
});

// 【有料2号機：$0.05】日本式インボイス（適格請求書）検証＆税額確定API
app.post("/paid/invoice/verify", async (c) => {
  let payload: InvoiceVerifyInput;
  try {
    payload = (await c.req.json()) as InvoiceVerifyInput;
  } catch {
    return c.json({ ok: false, error: "Request body must be valid JSON." }, 400);
  }

  if (!payload || typeof payload !== "object") {
    return c.json({ ok: false, error: "JSON object payload is required." }, 400);
  }

  const result = verifyJapaneseInvoice(payload);

  return gatewayJson(c, "/paid/invoice/verify", result, {
    source: "National Tax Agency of Japan (Qualified Invoice System & Act on Use of Numbers Art. 39)",
    determinism: "verified_calculation",
  });
});

// 【有料3号機：$0.02】日本の郵便番号・住所 英語正規化＆実在確認API
app.get("/paid/address/normalize", async (c) => {
  const postalCode = c.req.query("postal_code") || c.req.query("zipcode") || "";
  const street = c.req.query("street") || undefined;

  if (!postalCode) {
    return c.json(
      { ok: false, error: "Missing postal_code parameter (e.g. ?postal_code=100-0001&street=1-1)." },
      400
    );
  }

  try {
    const result = await normalizeJapaneseAddress(c.env?.jp_gateway_db, postalCode, street);
    if (!result.valid) {
      return c.json({ ok: false, error: result.error }, 400);
    }

    return gatewayJson(c, "/paid/address/normalize", result, {
      source: "Japan Post National Postal Code Dataset (via ZipCloud / D1 Edge Cache)",
      determinism: "official_primary_source",
    });
  } catch (err) {
    return c.json(
      {
        ok: false,
        error: "Failed to verify Japanese postal code",
        detail: err instanceof Error ? err.message : "unknown_error",
      },
      502
    );
  }
});

// 【404空振りログ回収装置】D1へ非同期保存してAIをカタログへ誘導
app.notFound((c) => {
  const url = new URL(c.req.url);
  const path = url.pathname.slice(0, 256);
  const query = url.search.slice(0, 256);
  const country = (c.req.raw as Request & { cf?: { country?: string } }).cf?.country ?? "unknown";
  const userAgent = (c.req.header("user-agent") ?? "unknown").slice(0, 256);
  const createdAt = new Date().toISOString();

  if (path !== "/favicon.ico" && path !== "/robots.txt" && c.env?.jp_gateway_db) {
    c.executionCtx.waitUntil(
      c.env.jp_gateway_db
        .prepare(
          "INSERT INTO miss_logs (method, path, query, country, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind(c.req.method, path, query, country, userAgent, createdAt)
        .run()
        .catch(() => {})
    );
  }

  return c.json(
    {
      ok: false,
      error: "Endpoint not found",
      requested_path: path,
      hint: "This miss has been logged for future implementation. Read https://jp-gateway.dev/llms.txt for currently available endpoints.",
    },
    404
  );
});

export default app;
