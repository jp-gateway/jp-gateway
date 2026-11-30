function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): number {
  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (weekday - firstDay + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

// 1980-2099年の春分・秋分の日（国立天文台算出式に準拠）
function vernalEquinoxDay(year: number): number {
  return Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

function autumnalEquinoxDay(year: number): number {
  return Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

function fmt(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getJapaneseHolidays(year: number): Map<string, string> {
  const holidays = new Map<string, string>();
  const add = (m: number, d: number, name: string) => holidays.set(fmt(year, m, d), name);

  // 固定・ハッピーマンデー・天文祝日（現行祝日法）
  add(1, 1, "New Year's Day (元日)");
  add(1, nthWeekdayOfMonth(year, 1, 1, 2), "Coming of Age Day (成人の日)");
  add(2, 11, "National Foundation Day (建国記念の日)");
  add(2, 23, "Emperor's Birthday (天皇誕生日)");
  add(3, vernalEquinoxDay(year), "Vernal Equinox Day (春分の日)");
  add(4, 29, "Showa Day (昭和の日)");
  add(5, 3, "Constitution Memorial Day (憲法記念日)");
  add(5, 4, "Greenery Day (みどりの日)");
  add(5, 5, "Children's Day (こどもの日)");
  add(7, nthWeekdayOfMonth(year, 7, 1, 3), "Marine Day (海の日)");
  add(8, 11, "Mountain Day (山の日)");
  add(9, nthWeekdayOfMonth(year, 9, 1, 3), "Respect for the Aged Day (敬老の日)");
  add(9, autumnalEquinoxDay(year), "Autumnal Equinox Day (秋分の日)");
  add(10, nthWeekdayOfMonth(year, 10, 1, 2), "Sports Day (スポーツの日)");
  add(11, 3, "Culture Day (文化の日)");
  add(11, 23, "Labor Thanksgiving Day (勤労感謝の日)");

  // 振替休日（祝日が日曜の場合、その後の最初の非祝日平日）
  const baseDates = Array.from(holidays.keys()).sort();
  for (const dateStr of baseDates) {
    const dt = new Date(`${dateStr}T00:00:00Z`);
    if (dt.getUTCDay() === 0) {
      const next = new Date(dt);
      do {
        next.setUTCDate(next.getUTCDate() + 1);
      } while (holidays.has(next.toISOString().slice(0, 10)));
      holidays.set(next.toISOString().slice(0, 10), "Substitute Holiday (振替休日)");
    }
  }

  // 国民の休日（前後が祝日に挟まれた平日：例 2026-09-22）
  const allBase = Array.from(holidays.keys()).sort();
  for (let i = 0; i < allBase.length - 1; i++) {
    const d1 = new Date(`${allBase[i]}T00:00:00Z`);
    const d2 = new Date(`${allBase[i + 1]}T00:00:00Z`);
    if (d2.getTime() - d1.getTime() === 2 * 86400000) {
      const mid = new Date(d1.getTime() + 86400000);
      const midStr = mid.toISOString().slice(0, 10);
      if (mid.getUTCDay() !== 0 && !holidays.has(midStr)) {
        holidays.set(midStr, "Citizens' Holiday (国民の休日)");
      }
    }
  }

  return holidays;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function analyzeJapanBusinessDay(dateStr: string) {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  const year = dt.getUTCFullYear();
  const month = dt.getUTCMonth() + 1;
  const day = dt.getUTCDate();
  const dow = dt.getUTCDay();

  const holidays = getJapaneseHolidays(year);
  const holidayName = holidays.get(dateStr) ?? null;
  const isWeekend = dow === 0 || dow === 6;
  const isBankYearEndHoliday =
    (month === 12 && day === 31) || (month === 1 && (day === 1 || day === 2 || day === 3));

  const isPublicHoliday = holidayName !== null;
  const isBankBusinessDay = !isWeekend && !isPublicHoliday && !isBankYearEndHoliday;

  let reason = "Normal Japanese business day";
  if (holidayName) reason = holidayName;
  else if (isBankYearEndHoliday) reason = "Japanese Bank Year-End/New-Year Holiday (銀行法施行令 12/31-1/3)";
  else if (isWeekend) reason = `Weekend (${WEEKDAYS[dow]})`;

  // 翌銀行営業日を算出
  const cursor = new Date(dt);
  let nextBusinessDay = "";
  let cachedYear = year;
  let cursorHolidays = holidays;

  for (let step = 0; step < 15; step++) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const cy = cursor.getUTCFullYear();
    const cm = cursor.getUTCMonth() + 1;
    const cd = cursor.getUTCDate();
    const cdow = cursor.getUTCDay();
    const cStr = cursor.toISOString().slice(0, 10);

    if (cy !== cachedYear) {
      cachedYear = cy;
      cursorHolidays = getJapaneseHolidays(cy);
    }

    const cBankHoliday =
      (cm === 12 && cd === 31) || (cm === 1 && (cd === 1 || cd === 2 || cd === 3));
    if (cdow !== 0 && cdow !== 6 && !cursorHolidays.has(cStr) && !cBankHoliday) {
      nextBusinessDay = cStr;
      break;
    }
  }

  return {
    date: dateStr,
    day_of_week: WEEKDAYS[dow],
    is_weekend: isWeekend,
    is_public_holiday: isPublicHoliday,
    holiday_name: holidayName,
    is_bank_year_end_holiday: isBankYearEndHoliday,
    is_bank_business_day: isBankBusinessDay,
    reason,
    next_bank_business_day: nextBusinessDay,
  };
}
