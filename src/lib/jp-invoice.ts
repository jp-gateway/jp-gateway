export interface InvoiceItemInput {
  description: string;
  amount_jpy: number;
  tax_rate: 10 | 8 | 0;
  reduced_rate_marked?: boolean;
}

export interface InvoiceVerifyInput {
  registration_number?: string;
  issuer_name?: string;
  recipient_name?: string;
  transaction_date?: string;
  simplified_invoice?: boolean;
  tax_included?: boolean;
  rounding?: "floor" | "round" | "ceil";
  items?: InvoiceItemInput[];
}

// 国税庁 法人番号（13桁）チェックデジット公式アルゴリズム（番号法施行令第39条）
function verifyCorporateCheckDigit(digits13: string): boolean {
  if (!/^\d{13}$/.test(digits13)) return false;
  const checkDigit = Number(digits13[0]);
  if (checkDigit < 1 || checkDigit > 9) return false;

  let sum = 0;
  for (let n = 1; n <= 12; n++) {
    const digit = Number(digits13[13 - n]);
    const weight = n % 2 === 1 ? 1 : 2;
    sum += digit * weight;
  }
  const expected = 9 - (sum % 9);
  return checkDigit === expected;
}

// 浮動小数点誤差を完全に排除した厳密な整数端数処理（切り捨て / 四捨五入 / 切り上げ）
function calcRoundedRatio(
  baseAmount: number,
  numerator: number,
  denominator: number,
  mode: "floor" | "round" | "ceil"
): number {
  if (baseAmount === 0 || numerator === 0) return 0;
  const sign = baseAmount < 0 ? -1 : 1;
  const absVal = Math.abs(baseAmount) * numerator;
  const quotient = Math.floor(absVal / denominator);
  const remainder = absVal % denominator;

  if (mode === "floor") return sign * quotient;
  if (mode === "ceil") return sign * (remainder === 0 ? quotient : quotient + 1);
  return sign * (remainder * 2 >= denominator ? quotient + 1 : quotient);
}

export function verifyJapaneseInvoice(input: InvoiceVerifyInput) {
  const issues: string[] = [];
  const warnings: string[] = [];

  const rounding = input.rounding ?? "floor";
  const taxIncluded = input.tax_included ?? false;
  const simplified = input.simplified_invoice ?? false;

  // 1. 適格請求書発行事業者登録番号 (T + 13桁) 検証
  const rawReg = (input.registration_number ?? "").trim().toUpperCase();
  const formatValid = /^T\d{13}$/.test(rawReg);
  let registrationStatus: "corporation_checkdigit_valid" | "sole_proprietor_or_unverified" | "invalid_format" =
    "invalid_format";

  if (!formatValid) {
    issues.push(
      "Missing or invalid registration_number. Japanese Qualified Invoices require 'T' followed by exactly 13 digits (e.g. T1180301018771)."
    );
  } else {
    const digits13 = rawReg.slice(1);
    if (verifyCorporateCheckDigit(digits13)) {
      registrationStatus = "corporation_checkdigit_valid";
    } else {
      registrationStatus = "sole_proprietor_or_unverified";
      warnings.push(
        "Format is valid (T+13 digits), but check digit does not match a Japanese Corporate Number. This is normal for sole proprietors (個人事業主), or could indicate a typo; verify active registration with NTA."
      );
    }
  }

  // 2. インボイス法定記載事項チェック
  if (!input.issuer_name || input.issuer_name.trim() === "") {
    issues.push("Missing issuer_name (法定記載事項: 発行事業者の氏名又は名称).");
  }
  if (!input.transaction_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.transaction_date)) {
    issues.push("Missing or invalid transaction_date. Use YYYY-MM-DD (法定記載事項: 取引年月日).");
  }
  if (!simplified && (!input.recipient_name || input.recipient_name.trim() === "")) {
    issues.push(
      "Missing recipient_name (法定記載事項: 書類の交付を受ける事業者の氏名又は名称). Set simplified_invoice=true only for eligible retail/restaurant receipts."
    );
  }

  // 3. 明細検証と税率別合算（インボイス制度：税率ごとに1回のみ端数処理）
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0) {
    issues.push("At least one line item is required in items[].");
  }

  const sumsByRate: Record<10 | 8 | 0, number> = { 10: 0, 8: 0, 0: 0 };
  let hasReducedRateItems = false;

  items.forEach((item, idx) => {
    if (!item || typeof item.amount_jpy !== "number" || !Number.isInteger(item.amount_jpy)) {
      issues.push(`items[${idx}].amount_jpy must be an integer in JPY.`);
      return;
    }
    if (item.tax_rate !== 10 && item.tax_rate !== 8 && item.tax_rate !== 0) {
      issues.push(`items[${idx}].tax_rate must be 10 (standard), 8 (reduced), or 0 (exempt/non-taxable).`);
      return;
    }
    if (!item.description || item.description.trim() === "") {
      issues.push(`items[${idx}].description is required.`);
    }
    if (item.tax_rate === 8) {
      hasReducedRateItems = true;
      if (item.reduced_rate_marked === false) {
        issues.push(
          `items[${idx}] uses 8% reduced rate but reduced_rate_marked is false. Japanese law requires an explicit symbol (e.g. '※') marking reduced-rate items.`
        );
      }
    }
    sumsByRate[item.tax_rate] += item.amount_jpy;
  });

  // 税率ごとの確定計算
  const computeBucket = (rate: 10 | 8 | 0, base: number) => {
    if (rate === 0) {
      return { tax_rate_percent: 0, subtotal_excl_tax_jpy: base, consumption_tax_jpy: 0, total_incl_tax_jpy: base };
    }
    if (taxIncluded) {
      const tax = calcRoundedRatio(base, rate, 100 + rate, rounding);
      return {
        tax_rate_percent: rate,
        subtotal_excl_tax_jpy: base - tax,
        consumption_tax_jpy: tax,
        total_incl_tax_jpy: base,
      };
    } else {
      const tax = calcRoundedRatio(base, rate, 100, rounding);
      return {
        tax_rate_percent: rate,
        subtotal_excl_tax_jpy: base,
        consumption_tax_jpy: tax,
        total_incl_tax_jpy: base + tax,
      };
    }
  };

  const rate10 = computeBucket(10, sumsByRate[10]);
  const rate8 = computeBucket(8, sumsByRate[8]);
  const rate0 = computeBucket(0, sumsByRate[0]);

  const totalExclTax = rate10.subtotal_excl_tax_jpy + rate8.subtotal_excl_tax_jpy + rate0.subtotal_excl_tax_jpy;
  const totalTax = rate10.consumption_tax_jpy + rate8.consumption_tax_jpy + rate0.consumption_tax_jpy;
  const grandTotal = rate10.total_incl_tax_jpy + rate8.total_incl_tax_jpy + rate0.total_incl_tax_jpy;

  const isCompliant = issues.length === 0;

  return {
    compliant: isCompliant,
    registration_number: rawReg || null,
    registration_check: {
      format_valid: formatValid,
      status: registrationStatus,
    },
    calculation_rule: {
      input_mode: taxIncluded ? "tax_included" : "tax_excluded",
      rounding_method: rounding,
      nta_single_rounding_per_rate_applied: true,
      has_reduced_rate_8pct_items: hasReducedRateItems,
    },
    tax_breakdown: {
      standard_10pct: rate10,
      reduced_8pct: rate8,
      exempt_0pct: rate0,
    },
    totals_jpy: {
      subtotal_excl_tax_jpy: totalExclTax,
      total_consumption_tax_jpy: totalTax,
      grand_total_jpy: grandTotal,
    },
    compliance_issues: issues,
    warnings,
    agent_action_hint: isCompliant
      ? "APPROVED: Invoice satisfies Japanese Qualified Invoice System mathematical and mandatory-field rules."
      : `REJECTED: Fix ${issues.length} compliance issue(s) before approving payment or issuing invoice.`,
  };
}
