interface ZipCloudResult {
  zipcode: string;
  prefcode: string;
  address1: string;
  address2: string;
  address3: string;
  kana1: string;
  kana2: string;
  kana3: string;
}

interface ZipCloudResponse {
  status: number;
  message: string | null;
  results: ZipCloudResult[] | null;
}

const PREF_EN: Record<string, { name: string; iso: string; region: string }> = {
  "01": { name: "Hokkaido", iso: "JP-01", region: "Hokkaido" },
  "02": { name: "Aomori", iso: "JP-02", region: "Tohoku" },
  "03": { name: "Iwate", iso: "JP-03", region: "Tohoku" },
  "04": { name: "Miyagi", iso: "JP-04", region: "Tohoku" },
  "05": { name: "Akita", iso: "JP-05", region: "Tohoku" },
  "06": { name: "Yamagata", iso: "JP-06", region: "Tohoku" },
  "07": { name: "Fukushima", iso: "JP-07", region: "Tohoku" },
  "08": { name: "Ibaraki", iso: "JP-08", region: "Kanto" },
  "09": { name: "Tochigi", iso: "JP-09", region: "Kanto" },
  "10": { name: "Gunma", iso: "JP-10", region: "Kanto" },
  "11": { name: "Saitama", iso: "JP-11", region: "Kanto" },
  "12": { name: "Chiba", iso: "JP-12", region: "Kanto" },
  "13": { name: "Tokyo", iso: "JP-13", region: "Kanto" },
  "14": { name: "Kanagawa", iso: "JP-14", region: "Kanto" },
  "15": { name: "Niigata", iso: "JP-15", region: "Chubu" },
  "16": { name: "Toyama", iso: "JP-16", region: "Chubu" },
  "17": { name: "Ishikawa", iso: "JP-17", region: "Chubu" },
  "18": { name: "Fukui", iso: "JP-18", region: "Chubu" },
  "19": { name: "Yamanashi", iso: "JP-19", region: "Chubu" },
  "20": { name: "Nagano", iso: "JP-20", region: "Chubu" },
  "21": { name: "Gifu", iso: "JP-21", region: "Chubu" },
  "22": { name: "Shizuoka", iso: "JP-22", region: "Chubu" },
  "23": { name: "Aichi", iso: "JP-23", region: "Chubu" },
  "24": { name: "Mie", iso: "JP-24", region: "Kansai" },
  "25": { name: "Shiga", iso: "JP-25", region: "Kansai" },
  "26": { name: "Kyoto", iso: "JP-26", region: "Kansai" },
  "27": { name: "Osaka", iso: "JP-27", region: "Kansai" },
  "28": { name: "Hyogo", iso: "JP-28", region: "Kansai" },
  "29": { name: "Nara", iso: "JP-29", region: "Kansai" },
  "30": { name: "Wakayama", iso: "JP-30", region: "Kansai" },
  "31": { name: "Tottori", iso: "JP-31", region: "Chugoku" },
  "32": { name: "Shimane", iso: "JP-32", region: "Chugoku" },
  "33": { name: "Okayama", iso: "JP-33", region: "Chugoku" },
  "34": { name: "Hiroshima", iso: "JP-34", region: "Chugoku" },
  "35": { name: "Yamaguchi", iso: "JP-35", region: "Chugoku" },
  "36": { name: "Tokushima", iso: "JP-36", region: "Shikoku" },
  "37": { name: "Kagawa", iso: "JP-37", region: "Shikoku" },
  "38": { name: "Ehime", iso: "JP-38", region: "Shikoku" },
  "39": { name: "Kochi", iso: "JP-39", region: "Shikoku" },
  "40": { name: "Fukuoka", iso: "JP-40", region: "Kyushu" },
  "41": { name: "Saga", iso: "JP-41", region: "Kyushu" },
  "42": { name: "Nagasaki", iso: "JP-42", region: "Kyushu" },
  "43": { name: "Kumamoto", iso: "JP-43", region: "Kyushu" },
  "44": { name: "Oita", iso: "JP-44", region: "Kyushu" },
  "45": { name: "Miyazaki", iso: "JP-45", region: "Kyushu" },
  "46": { name: "Kagoshima", iso: "JP-46", region: "Kyushu" },
  "47": { name: "Okinawa", iso: "JP-47", region: "Kyushu" },
};

const KANA_MAP: Record<string, string> = {
  キャ: "kya", キュ: "kyu", キョ: "kyo", シャ: "sha", シュ: "shu", ショ: "sho",
  チャ: "cha", チュ: "chu", チョ: "cho", ニャ: "nya", ニュ: "nyu", ニョ: "nyo",
  ヒャ: "hya", ヒュ: "hyu", ヒョ: "hyo", ミャ: "mya", ミュ: "myu", ミョ: "myo",
  リャ: "rya", リュ: "ryu", リョ: "ryo", ギャ: "gya", ギュ: "gyu", ギョ: "gyo",
  ジャ: "ja", ジュ: "ju", ジョ: "jo", ビャ: "bya", ビュ: "byu", ビョ: "byo",
  ピャ: "pya", ピュ: "pyu", ピョ: "pyo", ティ: "ti", ディ: "di", ファ: "fa",
  フィ: "fi", フェ: "fe", フォ: "fo", ウィ: "wi", ウェ: "we", ウォ: "wo",
  ア: "a", イ: "i", ウ: "u", エ: "e", オ: "o",
  カ: "ka", キ: "ki", ク: "ku", ケ: "ke", コ: "ko",
  サ: "sa", シ: "shi", ス: "su", セ: "se", ソ: "so",
  タ: "ta", チ: "chi", ツ: "tsu", テ: "te", ト: "to",
  ナ: "na", ニ: "ni", ヌ: "nu", ネ: "ne", ノ: "no",
  ハ: "ha", ヒ: "hi", フ: "fu", ヘ: "he", ホ: "ho",
  マ: "ma", ミ: "mi", ム: "mu", メ: "me", モ: "mo",
  ヤ: "ya", ユ: "yu", ヨ: "yo",
  ラ: "ra", リ: "ri", ル: "ru", レ: "re", ロ: "ro",
  ワ: "wa", ヲ: "o", ン: "n",
  ガ: "ga", ギ: "gi", グ: "gu", ゲ: "ge", ゴ: "go",
  ザ: "za", ジ: "ji", ズ: "zu", ゼ: "ze", ゾ: "zo",
  ダ: "da", ヂ: "ji", ヅ: "zu", デ: "de", ド: "do",
  バ: "ba", ビ: "bi", ブ: "bu", ベ: "be", ボ: "bo",
  パ: "pa", ピ: "pi", プ: "pu", ペ: "pe", ポ: "po",
  ァ: "a", ィ: "i", ゥ: "u", ェ: "e", ォ: "o",
};

function halfWidthKanaToFullWidth(str: string): string {
  return str.normalize("NFKC");
}

function katakanaToHepburn(rawKana: string): string {
  const kana = halfWidthKanaToFullWidth(rawKana).replace(/\s+/g, " ").trim();
  let out = "";
  for (let i = 0; i < kana.length; i++) {
    const ch = kana[i];
    if (ch === "ッ") {
      const nextTwo = kana.slice(i + 1, i + 3);
      const nextOne = kana[i + 1] ?? "";
      const nextRomaji = KANA_MAP[nextTwo] ?? KANA_MAP[nextOne] ?? "";
      if (nextRomaji) {
        out += nextRomaji.startsWith("ch") ? "t" : nextRomaji[0];
      }
      continue;
    }
    if (ch === "ー") {
      continue;
    }
    const two = kana.slice(i, i + 2);
    if (KANA_MAP[two]) {
      out += KANA_MAP[two];
      i++;
      continue;
    }
    if (KANA_MAP[ch]) {
      out += KANA_MAP[ch];
      continue;
    }
    out += ch;
  }
  return out
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/(Ku|Shi|Cho|Machi|Mura|Gun)$/i, (m) => `-${m.toLowerCase()}`);
}

function normalizePostalDigits(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[^\d]/g, "");
}

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30日間D1キャッシュ

export async function normalizeJapaneseAddress(
  db: D1Database | undefined,
  rawPostalCode: string,
  streetLine?: string
) {
  const digits = normalizePostalDigits(rawPostalCode);
  if (digits.length !== 7) {
    return {
      valid: false,
      error: "Postal code must contain exactly 7 digits (e.g. 125-0053 or 1000001).",
    };
  }

  const formattedZip = `${digits.slice(0, 3)}-${digits.slice(3)}`;
  const cacheKey = `jp:zip:v1:${digits}`;
  const nowMs = Date.now();

  let records: ZipCloudResult[] | null = null;
  let cacheHit = false;

  if (db) {
    try {
      const row = await db
        .prepare("SELECT payload, expires_at FROM kv_cache WHERE cache_key = ?")
        .bind(cacheKey)
        .first<{ payload: string; expires_at: number }>();
      if (row && row.expires_at > nowMs) {
        records = JSON.parse(row.payload) as ZipCloudResult[];
        cacheHit = true;
      }
    } catch {
      // キャッシュ読み取り失敗時はライブ取得へ
    }
  }

  if (records === null) {
    const res = await fetch(`https://zipcloud.ibsnet.co.jp/api/search?zipcode=${digits}&limit=100`, {
      headers: { "User-Agent": "jp-gateway.dev/1.0 (+https://jp-gateway.dev)" },
    });
    if (!res.ok) {
      throw new Error(`Postal upstream returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as ZipCloudResponse;
    if (json.status !== 200) {
      throw new Error(json.message || `Postal upstream status ${json.status}`);
    }
    records = json.results ?? [];

    if (db) {
      await db
        .prepare(
          "INSERT INTO kv_cache (cache_key, payload, expires_at) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at"
        )
        .bind(cacheKey, JSON.stringify(records), nowMs + CACHE_TTL_MS)
        .run()
        .catch(() => {});
    }
  }

  if (records.length === 0) {
    return {
      valid: true,
      exists: false,
      postal_code: formattedZip,
      cache_hit: cacheHit,
      matches: [],
      agent_action_hint: "INVALID_POSTAL_CODE: No matching Japanese postal code exists. Request corrected address before shipping.",
    };
  }

  const cleanStreet = streetLine ? streetLine.normalize("NFKC").trim() : null;

  const matches = records.map((r) => {
    const prefCode = r.prefcode.padStart(2, "0");
    const prefMeta = PREF_EN[prefCode] ?? { name: katakanaToHepburn(r.kana1), iso: `JP-${prefCode}`, region: "Japan" };
    const cityEn = katakanaToHepburn(r.kana2);
    const townEn = r.address3 ? katakanaToHepburn(r.kana3) : "";

    const enParts = [cleanStreet, townEn, cityEn, prefMeta.name, formattedZip, "JAPAN"].filter(
      (p): p is string => Boolean(p && p.length > 0)
    );

    return {
      postal_code: formattedZip,
      prefecture_code_jis: prefCode,
      iso_3166_2: prefMeta.iso,
      region: prefMeta.region,
      japanese: {
        prefecture: r.address1,
        city_ward: r.address2,
        town: r.address3,
        full_address: `${r.address1}${r.address2}${r.address3}${cleanStreet ? " " + cleanStreet : ""}`,
      },
      kana_fullwidth: {
        prefecture: halfWidthKanaToFullWidth(r.kana1),
        city_ward: halfWidthKanaToFullWidth(r.kana2),
        town: halfWidthKanaToFullWidth(r.kana3),
      },
      english_shipping_format: {
        street: cleanStreet,
        town: townEn || null,
        city_ward: cityEn,
        prefecture: prefMeta.name,
        postal_code: formattedZip,
        country: "JAPAN",
        formatted_single_line: enParts.join(", "),
      },
    };
  });

  return {
    valid: true,
    exists: true,
    postal_code: formattedZip,
    match_count: matches.length,
    cache_hit: cacheHit,
    primary: matches[0],
    matches,
    agent_action_hint:
      matches.length === 1
        ? "VERIFIED: Exact Japanese postal code match. Safe to use primary.english_shipping_format for cross-border shipping labels."
        : `AMBIGUOUS_TOWN: Postal code maps to ${matches.length} towns. Match recipient town against matches[] before shipping.`,
  };
}
