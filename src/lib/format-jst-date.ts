/**
 * 日本時間（Asia/Tokyo）基準での図面更新日フォーマット
 * - 当日: HH:mm（例: 12:15）
 * - 当年（当日以外）: MM/DD HH:mm（例: 12/18 14:30）
 * - 昨年以前: YYYY/MM/DD（例: 2025/11/03）
 * - fullTooltip: YYYY/MM/DD HH:mm（title属性用フル日時）
 */

const JST_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function extractJstParts(date: Date): {
  yyyy: string;
  mm: string;
  dd: string;
  hh: string;
  min: string;
} {
  const parts = JST_FORMATTER.formatToParts(date);
  let yyyy = "1970";
  let mm = "01";
  let dd = "01";
  let hh = "00";
  let min = "00";
  for (const p of parts) {
    if (p.type === "year") yyyy = p.value;
    else if (p.type === "month") mm = p.value;
    else if (p.type === "day") dd = p.value;
    else if (p.type === "hour") hh = p.value === "24" ? "00" : p.value;
    else if (p.type === "minute") min = p.value;
  }
  return { yyyy, mm, dd, hh, min };
}

export function formatUpdatedAtJst(
  input: Date | string,
  nowRef: Date = new Date()
): { display: string; fullTooltip: string } {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    return { display: "-", fullTooltip: "-" };
  }
  const target = extractJstParts(d);
  const now = extractJstParts(nowRef);
  const fullTooltip = `${target.yyyy}/${target.mm}/${target.dd} ${target.hh}:${target.min}`;

  if (
    target.yyyy === now.yyyy &&
    target.mm === now.mm &&
    target.dd === now.dd
  ) {
    return {
      display: `${target.hh}:${target.min}`,
      fullTooltip,
    };
  }
  if (target.yyyy === now.yyyy) {
    return {
      display: `${target.mm}/${target.dd} ${target.hh}:${target.min}`,
      fullTooltip,
    };
  }
  return {
    display: `${target.yyyy}/${target.mm}/${target.dd}`,
    fullTooltip,
  };
}
