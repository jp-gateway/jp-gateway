export const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "JP Gateway",
    version: "1.0.0",
    description:
      "Deterministic, zero-hallucination Japan data, compliance, and verification hub for AI agents. Pay per call via x402 USDC on Base Mainnet with zero signup or API key.",
    contact: {
      name: "JP Gateway",
      url: "https://jp-gateway.dev",
      email: "sololab176@gmail.com",
    },
    "x-guidance":
      "JP Gateway provides deterministic Japan-specific data and verification APIs. Free endpoints (/free/status, /free/wareki, /free/business-day) require no payment or authentication. Paid endpoints (/paid/ping, /paid/disaster/latest, /paid/invoice/verify, /paid/address/normalize) use x402 USDC on Base Mainnet (eip155:8453) with zero signup. Append ?compact=1 to any endpoint to minimize output tokens. Every response includes official provenance metadata, prompt-injection boundaries, and an HMAC-SHA256 audit receipt.",
  },
  servers: [{ url: "https://jp-gateway.dev" }],
  paths: {
    "/free/status": {
      get: {
        operationId: "getStatus",
        summary: "Health and network status check (Free)",
        description: "Returns service health, active x402 network, and security capabilities.",
        security: [],
        responses: {
          "200": {
            description: "Service status payload",
            content: {
              "application/json": {
                schema: { type: "object", properties: { ok: { type: "boolean" }, data: { type: "object" } } },
              },
            },
          },
        },
      },
    },
    "/free/wareki": {
      get: {
        operationId: "convertWareki",
        summary: "Convert Western year to Japanese Era / Wareki (Free)",
        description: "Deterministically converts a Gregorian year to Reiwa, Heisei, Showa, Taisho, or Meiji.",
        security: [],
        parameters: [
          {
            name: "year",
            in: "query",
            required: true,
            description: "4-digit Western year (e.g. 2026)",
            schema: { type: "integer", minimum: 1868, maximum: 2100, default: 2026 },
          },
          {
            name: "compact",
            in: "query",
            required: false,
            description: "Set to 1 to reduce output tokens",
            schema: { type: "string", enum: ["1"] },
          },
        ],
        responses: {
          "200": {
            description: "Wareki conversion result",
            content: {
              "application/json": {
                schema: { type: "object", properties: { ok: { type: "boolean" }, data: { type: "object" } } },
              },
            },
          },
        },
      },
    },
    "/free/business-day": {
      get: {
        operationId: "checkJapanBusinessDay",
        summary: "Check Japanese national holidays & banking business days (Free)",
        description:
          "Checks whether a date (YYYY-MM-DD) is a Japanese national holiday, substitute holiday, Citizens' Holiday, or banking business day, and returns the next business day.",
        security: [],
        parameters: [
          {
            name: "date",
            in: "query",
            required: true,
            description: "Date in YYYY-MM-DD format (e.g. 2026-09-22)",
            schema: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
          },
          {
            name: "compact",
            in: "query",
            required: false,
            description: "Set to 1 to reduce output tokens",
            schema: { type: "string", enum: ["1"] },
          },
        ],
        responses: {
          "200": {
            description: "Japan business day analysis",
            content: {
              "application/json": {
                schema: { type: "object", properties: { ok: { type: "boolean" }, data: { type: "object" } } },
              },
            },
          },
        },
      },
    },
    "/paid/ping": {
      get: {
        operationId: "paidPing",
        summary: "Paid x402 connectivity & cryptographic audit-receipt check ($0.01)",
        description:
          "Verifies end-to-end x402 USDC payment on Base Mainnet and returns a timestamped HMAC-SHA256 audit receipt.",
        "x-payment-info": {
          price: { mode: "fixed", currency: "USD", amount: "0.01" },
          protocols: [{ x402: {} }],
        },
        parameters: [
          {
            name: "compact",
            in: "query",
            required: false,
            description: "Set to 1 to reduce output tokens",
            schema: { type: "string", enum: ["1"] },
          },
        ],
        responses: {
          "200": {
            description: "Payment verified with cryptographic audit receipt",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean" },
                    data: {
                      type: "object",
                      properties: {
                        paid_verified: { type: "boolean" },
                        message: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
          "402": { description: "Payment Required" },
        },
      },
    },
    "/paid/disaster/latest": {
      get: {
        operationId: "getLatestJapanEarthquakes",
        summary: "Real-time Japan Meteorological Agency (JMA) earthquake feed ($0.03)",
        description:
          "Returns real-time official JMA earthquake reports normalized to English JSON with coordinates, Shindo intensity, and supply-chain alert level.",
        "x-payment-info": {
          price: { mode: "fixed", currency: "USD", amount: "0.03" },
          protocols: [{ x402: {} }],
        },
        parameters: [
          {
            name: "limit",
            in: "query",
            required: false,
            description: "Number of recent earthquakes to return (1-20, default 5)",
            schema: { type: "integer", minimum: 1, maximum: 20, default: 5 },
          },
          {
            name: "min_magnitude",
            in: "query",
            required: false,
            description: "Minimum magnitude filter (0-10, default 0)",
            schema: { type: "number", minimum: 0, maximum: 10, default: 0 },
          },
          {
            name: "compact",
            in: "query",
            required: false,
            description: "Set to 1 to reduce output tokens",
            schema: { type: "string", enum: ["1"] },
          },
        ],
        responses: {
          "200": {
            description: "Normalized JMA earthquake feed with alert level",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean" },
                    data: {
                      type: "object",
                      properties: {
                        overall_alert_level: { type: "string", enum: ["normal", "elevated", "high", "critical"] },
                        agent_action_hint: { type: "string" },
                        count: { type: "integer" },
                        cache_hit: { type: "boolean" },
                        fetched_at_utc: { type: "string" },
                        earthquakes: { type: "array", items: { type: "object" } },
                      },
                    },
                  },
                },
              },
            },
          },
          "402": { description: "Payment Required" },
        },
      },
    },
    "/paid/invoice/verify": {
      post: {
        operationId: "verifyJapaneseInvoice",
        summary: "Deterministic Japanese Qualified Invoice (インボイス制度) validator ($0.05)",
        description:
          "Verifies T+13-digit registration number check digit (NTA algorithm), mandatory statutory fields, and exact 10%/8% consumption tax rounding once per rate.",
        "x-payment-info": {
          price: { mode: "fixed", currency: "USD", amount: "0.05" },
          protocols: [{ x402: {} }],
        },
        parameters: [
          {
            name: "compact",
            in: "query",
            required: false,
            description: "Set to 1 to reduce output tokens",
            schema: { type: "string", enum: ["1"] },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  registration_number: { type: "string", description: "Qualified Invoice Issuer Number (T + 13 digits)" },
                  issuer_name: { type: "string" },
                  recipient_name: { type: "string" },
                  transaction_date: { type: "string", description: "YYYY-MM-DD" },
                  simplified_invoice: { type: "boolean" },
                  tax_included: { type: "boolean" },
                  rounding: { type: "string", enum: ["floor", "round", "ceil"] },
                  items: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["description", "amount_jpy", "tax_rate"],
                      properties: {
                        description: { type: "string" },
                        amount_jpy: { type: "number" },
                        tax_rate: { type: "integer", enum: [10, 8, 0] },
                        reduced_rate_marked: { type: "boolean" },
                      },
                    },
                  },
                },
                required: ["registration_number", "items"],
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Deterministic Japanese Qualified Invoice verification result",
            content: {
              "application/json": {
                schema: { type: "object", properties: { ok: { type: "boolean" }, data: { type: "object" } } },
              },
            },
          },
          "402": { description: "Payment Required" },
        },
      },
    },
    "/paid/address/normalize": {
      get: {
        operationId: "normalizeJapaneseAddress",
        summary: "Japanese postal code verification & international English address normalizer ($0.02)",
        description:
          "Verifies Japanese 7-digit postal codes and normalizes addresses into Kanji, full-width Kana, JIS/ISO-3166-2 codes, and international English shipping label format.",
        "x-payment-info": {
          price: { mode: "fixed", currency: "USD", amount: "0.02" },
          protocols: [{ x402: {} }],
        },
        parameters: [
          {
            name: "postal_code",
            in: "query",
            required: true,
            description: "7-digit Japanese postal code (e.g. 100-0001)",
            schema: { type: "string" },
          },
          {
            name: "street",
            in: "query",
            required: false,
            description: "Optional street / chome-banchi-go (e.g. 1-1)",
            schema: { type: "string" },
          },
          {
            name: "compact",
            in: "query",
            required: false,
            description: "Set to 1 to reduce output tokens",
            schema: { type: "string", enum: ["1"] },
          },
        ],
        responses: {
          "200": {
            description: "Normalized Japanese & English shipping address",
            content: {
              "application/json": {
                schema: { type: "object", properties: { ok: { type: "boolean" }, data: { type: "object" } } },
              },
            },
          },
          "402": { description: "Payment Required" },
        },
      },
    },
  },
} as const;
