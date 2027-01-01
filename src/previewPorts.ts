// Incubating ports are in the aggregator checkout, not yet standalone releases.
// Import measured live reports rather than maintain a second set of metrics.
import zodReport from '../zod/parity.json';
import jsonPatchReport from '../jsonpatch/parity/parity.json';
import commanderReport from '../commander/parity.json';
import xmlParserReport from '../xmlparser/parity.json';

interface PreviewReport {
  library: string;
  upstream: string;
  cases: number;
  match: number;
  mismatch: number;
  deviations: number;
}

export interface PreviewPort {
  name: string;
  id: string;
  description: string;
  report: PreviewReport;
  reportPath: string;
}

export const PREVIEW_PORTS: PreviewPort[] = [
  {
    name: 'Zod', id: 'zod', description: 'Runtime schema validation, nested issues and defaults.',
    report: zodReport, reportPath: 'zod/parity.json',
  },
  {
    name: 'JSON Patch', id: 'jsonpatch', description: 'RFC 6902 document updates, validation and comparison.',
    report: jsonPatchReport, reportPath: 'jsonpatch/parity/parity.json',
  },
  {
    name: 'Commander', id: 'commander', description: 'Commands, subcommands, options, arguments and help.',
    report: commanderReport, reportPath: 'commander/parity.json',
  },
  {
    name: 'XML Parser', id: 'xmlparser', description: 'XML-to-Go values, building and document validation.',
    report: xmlParserReport, reportPath: 'xmlparser/parity.json',
  },
];

export function previewSummary(port: PreviewPort): string {
  const {cases, match, mismatch, deviations} = port.report;
  return `${match}/${cases} live cases matched · ${mismatch} unexpected differences · ${deviations} declared deviations`;
}
