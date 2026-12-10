const BASE_URL = "https://jp-gateway.dev";
const UNIT_PRICE_USD = 0.20;

const args = process.argv.slice(2);
const isLive = args.includes("--live");
const prefArg = args.find((a) => a.startsWith("--prefectures="));
const prefectures = (prefArg ? prefArg.split("=")[1] : "Tokyo,Aichi,Osaka")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const maxUsdArg = args.find((a) => a.startsWith("--max-usd="));
const maxUsd = maxUsdArg ? Number(maxUsdArg.split("=")[1]) : 1.0;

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

  const estimatedUsd = Number((prefectures.length * UNIT_PRICE_USD).toFixed(2));
  console.log(`Target prefectures: ${prefectures.join(", ")} | Estimated x402 cost: $${estimatedUsd} USDC`);

  if (!isLive) {
    const bday = await (await fetch(`${BASE_URL}/free/business-day`)).json();
    console.log("[DRY-RUN] Today Japan bank business day:", bday.data?.is_bank_business_day ?? bday.is_bank_business_day);
    console.log("Run with --live and EVM_PRIVATE_KEY=0x... after npm install to query live JMA ops risk.");
    return;
  }

  if (estimatedUsd > maxUsd) {
    throw new Error(`Estimated cost ($${estimatedUsd}) exceeds --max-usd=${maxUsd}. Aborting.`);
  }

  const paidFetch = await createPaidFetch();
  for (const pref of prefectures) {
    const url = `${BASE_URL}/paid/risk/japan-ops?prefecture=${encodeURIComponent(pref)}&compact=1`;
    const res = await paidFetch(url);
    if (!res.ok) {
      throw new Error(`Request failed for ${pref} with HTTP ${res.status}`);
    }
    const json = await res.json();
    const assess = json.data?.operational_assessment ?? {};
    console.log(
      `[${pref}] status=${assess.status} score=${assess.risk_score}/100 disruption_likely=${assess.physical_disruption_likely}`
    );
  }
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
