// Both API transports include private workspace flags. Only explicitly public
// fields on published advisories may enter the website or its backup snapshot.
export type Advisory = {
  id: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'unknown';
  score: number | null;
  publishedAt: string | null;
};

export function publicAdvisories(rows: unknown): Advisory[] {
  if (!Array.isArray(rows)) return [];
  const issues: Advisory[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    if (row?.state !== 'PUBLISHED' || typeof row.cve_id !== 'string' ||
        !/^CVE-\d{4}-\d{4,}$/.test(row.cve_id) || ids.has(row.cve_id)) continue;
    const severity = typeof row.severity === 'string' ? row.severity.toLowerCase() : '';
    const published = typeof row.date_published === 'string' ? Date.parse(row.date_published) : NaN;
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    ids.add(row.cve_id);
    issues.push({
      id: row.cve_id,
      title: title.slice(0, 350) || 'No title provided',
      severity: severity === 'low' || severity === 'medium' || severity === 'high' || severity === 'critical'
        ? severity : 'unknown',
      score: Number.isFinite(row.score) && row.score >= 0 && row.score <= 10 ? row.score : null,
      publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : null,
    });
    if (issues.length === 12) break;
  }
  return issues;
}
