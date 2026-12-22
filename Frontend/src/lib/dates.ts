export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const now = new Date();
export const TODAY = toIsoDate(now);

/** First day the dashboards show: 1 January, or 12 months of data when the year has only just started. */
export const DEFAULT_FROM =
  now.getMonth() >= 3 ? `${now.getFullYear()}-01-01` : toIsoDate(new Date(now.getFullYear(), now.getMonth() - 11, 1));
