import fs from "node:fs";

const BASE_URL = "https://jp-gateway.dev";
const UNIT_PRICE_USD = 0.25;

const args = process.argv.slice(2);
const isLive = args.includes("--live");
const csvPath = args.find((a) => !a.startsWith("--")) ?? "examples/sample-suppliers.csv";
const maxUsdArg = args.find((a) => a.startsWith("--max-usd="));
const maxUsd = maxUsdArg ? Number(maxUsdArg.split("=")[1]) : 2.0;

function sanitizeCsvCell(value) {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  const safe = /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
  return '"' + safe.replace(/"/g, '""') + '"';
}

async function createPaidFetch() {
  const key = process.env.EVM_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("Set EVM_PRIVATE_KEY=0x... (funded with Base Mainnet USDC) for --live mode.");
  }
  const { wrapFetchWithPayment, x402Client } = await import("@x402/fetch");
  const { registerExactEvmScheme } = await import("@x402/evm/exact/client");
  const { privateKeyToAccount } = await import("viem/accounts");

  const signer = privateKeyToAccount(key);
  const client = new x402Client();
  registerExactEvmScheme(client, { signer });
  return wrapFetchWithPayment(fetch, client);
}

async function main() {
  if (!Number.isFinite(maxUsd) || maxUsd <= 0) {
    throw new Error("Invalid --max-usd value.");
  }

  const lines = fs.readFileSync(csvPath, "utf8").trim().split(/\r?\n/).slice(1);
  const rows = lines
    .map((line) => line.split(","))
    .map(([corp, label]) => ({ corp: (corp ?? "").trim(), label: (label ?? "").trim() }))
    .filter((r) => r.corp.length > 0);

  const estimatedUsd = Number((rows.length * UNIT_PRICE_USD).toFixed(2));
  console.log(`Loaded ${rows.length} Japanese entities from ${csvPath}.`);
  console.log(`Estimated x402 cost: $${estimatedUsd} USDC (budget cap: $${maxUsd} USDC).`);

  if (!isLive) {
    console.log("\n[DRY-RUN] Checking JP Gateway status (free)...");
    const st = await (await fetch(`${BASE_URL}/free/status`)).json();
    console.log("Gateway status:", st.ok ? "ONLINE" : "CHECK", "| Network:", st.data?.network ?? "base");
    console.log("Run with --live and EVM_PRIVATE_KEY=0x... after npm install to execute paid KYB verification.");
    return;
  }

  if (estimatedUsd > maxUsd) {
    throw new Error(`Estimated cost ($${estimatedUsd}) exceeds --max-usd=${maxUsd}. Aborting.`);
  }

  const paidFetch = await createPaidFetch();
  const out = [["corporate_number", "label", "verified", "status", "trust_tier", "name_en", "audit_sig"]];

  for (const row of rows) {
    const url = `${BASE_URL}/paid/company/verify?corporate_number=${encodeURIComponent(row.corp)}&compact=1`;
    const res = await paidFetch(url);
    if (!res.ok) {
      throw new Error(`Request failed for ${row.corp} with HTTP ${res.status}`);
    }
    const json = await res.json();
    const d = json.data ?? {};
    out.push([
      row.corp,
      row.label,
      d.verified ?? false,
      d.kyb_assessment?.company_status ?? d.company_profile?.status ?? "unknown",
      d.kyb_assessment?.trust_tier ?? "unknown",
      d.company_profile?.name_en ?? d.company_profile?.name_ja ?? "",
      json.audit_receipt?.signature ?? "",
    ]);
    console.log(`[OK] ${row.corp} -> verified=${d.verified} tier=${d.kyb_assessment?.trust_tier ?? "n/a"}`);
  }

  const outFile = `kyb-report-${new Date().toISOString().slice(0, 10)}.csv`;
  fs.writeFileSync(outFile, out.map((r) => r.map(sanitizeCsvCell).join(",")).join("\n") + "\n");
  console.log(`Saved audit report to ${outFile}`);
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
