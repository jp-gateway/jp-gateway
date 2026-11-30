export interface NormalizedQuake {
  event_id: string;
  occurred_at_jst: string | null;
  reported_at_jst: string | null;
  epicenter_ja: string;
  epicenter_en: string;
  latitude: number | null;
  longitude: number | null;
  depth_km: number | null;
  magnitude: number | null;
  max_shindo: string | null;
  alert_level: "normal" | "elevated" | "high" | "critical";
}

interface RawJmaItem {
  eid?: string;
  rdt?: string;
  at?: string;
  ttl?: string;
  anm?: string;
  en_anm?: string;
  cod?: string;
  mag?: string;
  maxi?: string;
}

const JMA_LIST_URL = "https://www.jma.go.jp/bosai/quake/data/list.json";
const CACHE_KEY = "jma:quake:list:v1";
const CACHE_TTL_MS = 60 * 1000; // 60秒キャッシュ（気象庁への負荷軽減＆爆速応答）

function parseIso6709(cod?: string): { lat: number | null; lon: number | null; depthKm: number | null } {
  if (!cod) return { lat: null, lon: null, depthKm: null };
  const match = cod.match(/^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?\//);
  if (!match) return { lat: null, lon: null, depthKm: null };
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  const depthMeters = match[3] !== undefined ? Math.abs(Number(match[3])) : null;
  return {
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
    depthKm: depthMeters !== null && Number.isFinite(depthMeters) ? Math.round(depthMeters / 100) / 10 : null,
  };
}

function shindoRank(maxi?: string): number {
  const map: Record<string, number> = {
    "1": 1, "2": 2, "3": 3, "4": 4,
    "5-": 5, "5+": 6, "6-": 7, "6+": 8, "7": 9,
  };
  return maxi ? (map[maxi] ?? 0) : 0;
}

function classifyAlert(mag: number | null, maxi?: string): NormalizedQuake["alert_level"] {
  const rank = shindoRank(maxi);
  if (rank >= 7 || (mag !== null && mag >= 6.5)) return "critical";
  if (rank >= 5 || (mag !== null && mag >= 5.5)) return "high";
  if (rank >= 3 || (mag !== null && mag >= 4.5)) return "elevated";
  return "normal";
}

function normalizeList(raw: RawJmaItem[]): NormalizedQuake[] {
  const byEvent = new Map<string, NormalizedQuake>();

  for (const item of raw) {
    if (!item.eid || !item.anm) continue;
    // 同じ地震の複数速報のうち、最も情報が揃っている最新の詳細レコードを優先
    if (byEvent.has(item.eid)) continue;

    const coords = parseIso6709(item.cod);
    const magNum = item.mag && item.mag !== "" ? Number(item.mag) : null;
    const magnitude = magNum !== null && Number.isFinite(magNum) ? magNum : null;
    const maxShindo = item.maxi && item.maxi !== "" ? item.maxi : null;

    byEvent.set(item.eid, {
      event_id: item.eid,
      occurred_at_jst: item.at ?? null,
      reported_at_jst: item.rdt ?? null,
      epicenter_ja: item.anm,
      epicenter_en: item.en_anm && item.en_anm.trim() !== "" ? item.en_anm : item.anm,
      latitude: coords.lat,
      longitude: coords.lon,
      depth_km: coords.depthKm,
      magnitude,
      max_shindo: maxShindo,
      alert_level: classifyAlert(magnitude, maxShindo ?? undefined),
    });
  }

  return Array.from(byEvent.values());
}

export async function fetchLatestJapanQuakes(
  db: D1Database | undefined,
  options: { limit: number; minMagnitude: number }
): Promise<{ quakes: NormalizedQuake[]; cacheHit: boolean; fetchedAtUtc: string }> {
  const nowMs = Date.now();
  let allQuakes: NormalizedQuake[] | null = null;
  let cacheHit = false;
  let fetchedAtUtc = new Date(nowMs).toISOString();

  // 1. D1キャッシュを最優先チェック
  if (db) {
    try {
      const row = await db
        .prepare("SELECT payload, expires_at FROM kv_cache WHERE cache_key = ?")
        .bind(CACHE_KEY)
        .first<{ payload: string; expires_at: number }>();

      if (row && row.expires_at > nowMs) {
        const parsed = JSON.parse(row.payload) as { quakes: NormalizedQuake[]; fetchedAtUtc: string };
        allQuakes = parsed.quakes;
        fetchedAtUtc = parsed.fetchedAtUtc;
        cacheHit = true;
      }
    } catch {
      // キャッシュ読取エラー時はライブ取得へフォールバック
    }
  }

  // 2. キャッシュ期限切れなら気象庁からリアルタイム取得
  if (!allQuakes) {
    const res = await fetch(JMA_LIST_URL, {
      headers: { "User-Agent": "jp-gateway.dev/1.0 (+https://jp-gateway.dev)" },
    });
    if (!res.ok) {
      throw new Error(`JMA upstream returned HTTP ${res.status}`);
    }
    const raw = (await res.json()) as RawJmaItem[];
    allQuakes = normalizeList(raw);
    fetchedAtUtc = new Date().toISOString();

    if (db) {
      await db
        .prepare(
          "INSERT INTO kv_cache (cache_key, payload, expires_at) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at"
        )
        .bind(CACHE_KEY, JSON.stringify({ quakes: allQuakes, fetchedAtUtc }), nowMs + CACHE_TTL_MS)
        .run()
        .catch(() => {});
    }
  }

  const filtered = allQuakes
    .filter((q) => (q.magnitude ?? 0) >= options.minMagnitude)
    .slice(0, options.limit);

  return { quakes: filtered, cacheHit, fetchedAtUtc };
}
