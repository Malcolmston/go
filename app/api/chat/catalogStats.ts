import { z } from 'zod';
import { getGraph } from '../../../api/_lib/data';
import { maxStatsRows, summarizeCatalog, type CatalogStatsInput } from '../../../src/askStats';

export const catalogStatsSchema = z.object({
  metric: z.enum(['libraries', 'packages', 'symbols']).describe('Count ports, Go packages, or documented API symbols.'),
  groupBy: z.enum(['ecosystem', 'library']).describe('Group by original ecosystem for library counts, or library for a ranking.'),
  libraries: z.array(z.string().trim().min(1).max(80).regex(/^(?:goported\.com\/)?[A-Za-z0-9][A-Za-z0-9._ -]*$/))
    .min(1).max(8).optional().describe('Compare only these library IDs or GoPorted module paths. Omit for all libraries.'),
  ecosystem: z.string().trim().min(1).max(32).regex(/^[A-Za-z][A-Za-z.]*$/).optional()
    .describe('Optional original ecosystem, e.g. Python or Node.js.'),
  limit: z.number().int().min(1).max(maxStatsRows).optional().describe('Maximum rows, highest counts first.'),
}).strict();

export async function getCatalogStats(input: CatalogStatsInput) {
  const query = catalogStatsSchema.parse(input);
  return summarizeCatalog(query, getGraph().libraries);
}
