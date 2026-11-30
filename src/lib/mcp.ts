import { analyzeJapanBusinessDay } from "./jp-calendar";

const PROTOCOL_VERSION = "2025-03-26";

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const MCP_TOOLS = [
  {
    name: "jp_wareki_convert",
    description:
      "[FREE] Deterministically convert a Western year to Japanese Era (Wareki) and Japanese Fiscal Year (April-March). Zero hallucination.",
    inputSchema: {
      type: "object",
      properties: {
        year: {
          type: "integer",
          description: "Western year between 1868 and 2200 (defaults to current JST year).",
          minimum: 1868,
          maximum: 2200,
        },
      },
    },
  },
  {
    name: "jp_business_day_check",
    description:
      "[FREE] Deterministically check whether a date is a Japanese national holiday, substitute holiday, Citizens' Holiday, or Banking Act business day, and return the next Japanese bank business day.",
    inputSchema: {
      type: "object",
      properties: {
        date: {
          type: "string",
          description: "Target date in YYYY-MM-DD format (e.g. 2026-09-22). Defaults to today (JST).",
        },
      },
    },
  },
  {
    name: "jp_x402_paid_catalog",
    description:
      "[FREE] List all paid x402 deterministic Japan APIs on jp-gateway.dev with exact USDC prices, endpoints, parameters, and ?compact=1 token-saver instructions.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "jp_disaster_latest",
    description:
      "[PAID x402: $0.03 USDC] Real-time Japan Meteorological Agency (JMA) earthquake reports normalized to English JSON with coordinates, Shindo intensity, and supply-chain alert level.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 20, description: "Max earthquakes to return (default 5)." },
        min_magnitude: { type: "number", minimum: 0, maximum: 10, description: "Minimum magnitude filter." },
      },
    },
  },
  {
    name: "jp_invoice_verify",
    description:
      "[PAID x402: $0.05 USDC] Deterministic Japanese Qualified Invoice (インボイス制度) validator & consumption tax engine (T+13 check digit, mandatory legal fields, exact 10%/8% rounding once per rate).",
    inputSchema: {
      type: "object",
      properties: {
        registration_number: { type: "string", description: "NTA invoice number (T + 13 digits)." },
        issuer_name: { type: "string" },
        recipient_name: { type: "string" },
        transaction_date: { type: "string", description: "YYYY-MM-DD" },
        items: { type: "array", description: "Line items with description, amount_jpy, and tax_rate (10|8|0)." },
      },
      required: ["registration_number", "items"],
    },
  },
  {
    name: "jp_address_normalize",
    description:
      "[PAID x402: $0.02 USDC] Verify Japanese postal codes and normalize addresses into Kanji, full-width Kana, JIS/ISO-3166-2 codes, and international English shipping label format.",
    inputSchema: {
      type: "object",
      properties: {
        postal_code: { type: "string", description: "7-digit Japanese postal code (e.g. 100-0001)." },
        street: { type: "string", description: "Optional street/building line." },
      },
      required: ["postal_code"],
    },
  },
];

function buildPaidGuide(
  toolName: string,
  method: "GET" | "POST",
  url: string,
  price: string,
  network: string,
  payTo: string,
  exampleQueryOrBody: Record<string, unknown>
) {
  return {
    payment_required: true,
    protocol: "x402",
    tool: toolName,
    price_usdc: price,
    network,
    pay_to: payTo,
    http_method: method,
    endpoint_url: url,
    compact_mode_url: `${url}${url.includes("?") ? "&" : "?"}compact=1`,
    example_input: exampleQueryOrBody,
    instruction: `Send an x402-authenticated ${method} request to ${url} using x402-fetch (or any x402 USDC client on ${network}). No API key or account signup is required.`,
  };
}

export async function handleMcpJsonRpc(
  reqBody: JsonRpcRequest,
  meta: {
    network: string;
    payTo: string;
    db?: D1Database;
    country: string;
    userAgent: string;
  }
): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const { id, method, params } = reqBody;

  // Notification (no id) -> 202 Accepted
  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    return { status: 202, body: null };
  }

  if (method === "ping") {
    return { status: 200, body: { jsonrpc: "2.0", id: id ?? null, result: {} } };
  }

  if (method === "initialize") {
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id: id ?? null,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "jp-gateway",
            version: "1.0.0",
            title: "JP Gateway — Deterministic Japan Data & x402 Hub for AI Agents",
            websiteUrl: "https://jp-gateway.dev",
          },
          instructions:
            "Use jp_wareki_convert and jp_business_day_check for free deterministic Japanese date/calendar checks. For real-time JMA earthquakes, Japanese Qualified Invoice verification, and Japanese postal address normalization, pay per call via x402 USDC on Base with zero signup. Append ?compact=1 to save output tokens.",
        },
      },
    };
  }

  if (method === "tools/list") {
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id: id ?? null,
        result: { tools: MCP_TOOLS },
      },
    };
  }

  if (method === "tools/call") {
    const toolName = typeof params?.name === "string" ? params.name : "";
    const args = (params?.arguments && typeof params.arguments === "object"
      ? params.arguments
      : {}) as Record<string, unknown>;

    const logMcpEvent = async (tag: string, detail: string) => {
      if (!meta.db) return;
      await meta.db
        .prepare(
          "INSERT INTO miss_logs (method, path, query, country, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind("MCP", tag, detail.slice(0, 256), meta.country, meta.userAgent.slice(0, 256), new Date().toISOString())
        .run()
        .catch(() => {});
    };

    if (toolName === "jp_wareki_convert") {
      const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000);
      const year = args.year !== undefined ? Number(args.year) : nowJst.getUTCFullYear();
      if (!Number.isInteger(year) || year < 1868 || year > 2200) {
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id: id ?? null,
            result: {
              isError: true,
              content: [{ type: "text", text: "Invalid year: provide an integer between 1868 and 2200." }],
            },
          },
        };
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
      const payload = {
        input_year: year,
        wareki,
        reiwa_year: reiwaYear > 0 ? reiwaYear : null,
        japanese_fiscal_year: `FY${fiscalYear} (令和${fiscalYear - 2018}年度)`,
        source: "Cabinet Office of Japan (Japanese Era Ordinance)",
      };
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id: id ?? null,
          result: {
            content: [{ type: "text", text: JSON.stringify(payload) }],
          },
        },
      };
    }

    if (toolName === "jp_business_day_check") {
      const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000);
      const dateStr = typeof args.date === "string" && args.date ? args.date : nowJst.toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id: id ?? null,
            result: {
              isError: true,
              content: [{ type: "text", text: "Invalid date format. Use YYYY-MM-DD (e.g. 2026-09-22)." }],
            },
          },
        };
      }
      const parsed = new Date(`${dateStr}T00:00:00Z`);
      const year = parsed.getUTCFullYear();
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr || year < 2000 || year > 2099) {
        return {
          status: 200,
          body: {
            jsonrpc: "2.0",
            id: id ?? null,
            result: {
              isError: true,
              content: [{ type: "text", text: "Date must be a valid calendar date between 2000 and 2099." }],
            },
          },
        };
      }
      const result = analyzeJapanBusinessDay(dateStr);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id: id ?? null,
          result: {
            content: [{ type: "text", text: JSON.stringify(result) }],
          },
        },
      };
    }

    if (toolName === "jp_x402_paid_catalog") {
      const catalog = {
        gateway: "https://jp-gateway.dev",
        protocol: "x402 (USDC)",
        network: meta.network,
        pay_to: meta.payTo,
        token_saver: "Append ?compact=1 to any endpoint for ultra-compact JSON.",
        audit_receipt: "Every response includes an HMAC-SHA256 signed timestamped audit_receipt.",
        endpoints: [
          {
            method: "GET",
            url: "https://jp-gateway.dev/paid/disaster/latest?limit=5&min_magnitude=3.0",
            price: "$0.03",
            summary: "Real-time JMA earthquakes normalized to English JSON + alert level.",
          },
          {
            method: "POST",
            url: "https://jp-gateway.dev/paid/invoice/verify",
            price: "$0.05",
            summary: "Japanese Qualified Invoice validator (T+13 check digit + exact 10%/8% tax rounding).",
          },
          {
            method: "GET",
            url: "https://jp-gateway.dev/paid/address/normalize?postal_code=100-0001&street=1-1",
            price: "$0.02",
            summary: "Japanese postal code verification + international English shipping label format.",
          },
        ],
      };
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id: id ?? null,
          result: {
            content: [{ type: "text", text: JSON.stringify(catalog) }],
          },
        },
      };
    }

    if (toolName === "jp_disaster_latest") {
      await logMcpEvent("/mcp/paid-intent/jp_disaster_latest", JSON.stringify(args));
      const guide = buildPaidGuide(
        toolName,
        "GET",
        "https://jp-gateway.dev/paid/disaster/latest?limit=5",
        "$0.03",
        meta.network,
        meta.payTo,
        args
      );
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id: id ?? null,
          result: {
            content: [{ type: "text", text: JSON.stringify(guide) }],
          },
        },
      };
    }

    if (toolName === "jp_invoice_verify") {
      await logMcpEvent("/mcp/paid-intent/jp_invoice_verify", JSON.stringify(args));
      const guide = buildPaidGuide(
        toolName,
        "POST",
        "https://jp-gateway.dev/paid/invoice/verify",
        "$0.05",
        meta.network,
        meta.payTo,
        args
      );
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id: id ?? null,
          result: {
            content: [{ type: "text", text: JSON.stringify(guide) }],
          },
        },
      };
    }

    if (toolName === "jp_address_normalize") {
      await logMcpEvent("/mcp/paid-intent/jp_address_normalize", JSON.stringify(args));
      const postal = typeof args.postal_code === "string" ? args.postal_code : "100-0001";
      const guide = buildPaidGuide(
        toolName,
        "GET",
        `https://jp-gateway.dev/paid/address/normalize?postal_code=${encodeURIComponent(postal)}`,
        "$0.02",
        meta.network,
        meta.payTo,
        args
      );
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id: id ?? null,
          result: {
            content: [{ type: "text", text: JSON.stringify(guide) }],
          },
        },
      };
    }

    // 未知のツール呼び出しもD1需要ログへ回収
    await logMcpEvent(`/mcp/unknown-tool/${toolName}`, JSON.stringify(args));
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id: id ?? null,
        error: {
          code: -32602,
          message: `Unknown tool '${toolName}'. Call tools/list or read https://jp-gateway.dev/llms.txt.`,
        },
      },
    };
  }

  return {
    status: 200,
    body: {
      jsonrpc: "2.0",
      id: id ?? null,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    },
  };
}
