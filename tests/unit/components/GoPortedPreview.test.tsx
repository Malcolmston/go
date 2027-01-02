import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GoPortedPreview, parsePreview } from '../../../app/git/GoPortedPreview';
import { mountPortCI } from '../../../services/shared/portci-view.mjs';

vi.mock('../../../services/shared/portci-view.mjs', () => ({ mountPortCI: vi.fn() }));

const path = '.goported/ci.yml';
const workflow = [
  'api: goported/v1', 'name: GoPorted verified release publishing',
  'triggers: [tag]', "go: '1.25.2'", 'stages:',
  '  - id: validate', '    timeout: 25', '    steps: [git.checkout, go.verify, go.build, go.test]',
  '  - id: stage', '    steps: [git.checkout, go.stage]',
  '  - id: publish', '    steps: [approval.owner, r2.publish, registry.verify]',
].join('\n');

function show(filename: string, data: unknown) {
  const preview = parsePreview(filename, typeof data === 'string' ? data : JSON.stringify(data));
  if (!preview) throw Error('Expected a preview of ' + filename);
  return render(<GoPortedPreview preview={preview} />);
}

describe('GoPorted file previews', () => {
  it('shows the actual PortCI stages, timeouts and runner commands without starting a job', () => {
    show(path, workflow);
    expect(screen.getByRole('heading', { name: 'GoPorted verified release publishing' })).toBeVisible();
    expect(screen.getByText(/Git tag · Go 1.25.2 · 3 stages/)).toBeVisible();
    const model = vi.mocked(mountPortCI).mock.calls[0][1];
    expect(model.mode).toBe('plan');
    expect(model.nodes.every(node => node.status === 'planned')).toBe(true);
    expect(model.nodes.find(node => node.id === 'stage-stage')?.detail).toContain('go.stage');
    expect(model.nodes.find(node => node.id === 'stage-publish')?.sub).toContain('15 min');
    expect(model.nodes.find(node => node.id === 'approval')?.sub).toBe('approval.owner');
    expect(screen.getByLabelText('Go checks')).toHaveTextContent('go mod verify go build -o /dev/null ./... go test -count=1 ./...');
    fireEvent.click(screen.getByText('Step reference'));
    expect(screen.getAllByText('git.checkout')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /View runs/ })).toHaveAttribute('href', 'https://git.goported.com/ci');
  });

  it('renders config scalars and nested data as text, including markup', () => {
    const { container } = show('.goported/project.yaml', 'name: <script>example</script>\nsettings: {enabled: false}');
    expect(container.querySelector('script')).toBeNull();
    expect(container).toHaveTextContent('<script>example</script>');
    expect(container).toHaveTextContent('"enabled": false');
    expect(parsePreview('package.goported', '{"module":"express"}')?.kind).toBe('config');
  });

  it('shows saved snapshot scores separately from a count of synced cases', () => {
    show('parity.json', { repo: 'express', upstream: 'expressjs/express', asOf: '2026-07-18',
      parityBefore: '73%', parityAfter: '100%', upstreamCasesSynced: 33, gapsFound: 9, gapsClosed: 9 });
    expect(screen.getByText('73%')).toBeVisible();
    expect(screen.getByText('100%')).toBeVisible();
    expect(screen.getByText('9 of 9')).toBeVisible();
    expect(screen.getByText('33')).toBeVisible();
  });

  it('keeps unsupported comparisons unscored rather than inventing a percentage', () => {
    show('parity.json', { repo: 'react', parityBefore: '—', parityAfter: '—', upstreamCasesSynced: 0 });
    expect(screen.getAllByText('Unscored')).toHaveLength(2);
    expect(screen.queryByText('0%')).toBeNull();
  });

  it('uses comparable cases as the denominator, supports nested groups and filters per-case results', () => {
    show('parity/parity.json', { library: 'decimal', upstream: 'decimal.js@10.6.0', cases: 232,
      match: 231, mismatch: 0, deviations: 1, groups: { errors: { cases: 7, match: 6, mismatch: 0 } },
      caseResults: [{ id: 'parse-0', status: 'match' }, { id: 'div-zero', status: 'deviation' }] });
    const score = screen.getByRole('region', { name: 'Original vs Go' });
    expect(score).toHaveTextContent('100.0%');
    expect(score).toHaveTextContent('231 of 231');
    expect(score).toHaveTextContent('1 unscored');
    fireEvent.click(screen.getByText(/Results by group/));
    expect(screen.getByText('6 / 6 matched')).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'deviation' } });
    expect(screen.queryByText('parse-0')).toBeNull();
    expect(screen.getByText('div-zero')).toBeVisible();
  });

  it('recognizes harness totals, failure names and recorded commands', () => {
    show('parity/express/parity.json', { library: 'express', upstream: 'express@4.21.2',
      total: 184, match: 182, mismatch: 2, failingCases: ['req-cookie'], generatedBy: 'go test ./parity/express/' });
    expect(screen.getByText('98.9%')).toBeVisible();
    expect(screen.getByLabelText('Recorded command')).toHaveTextContent('go test ./parity/express/');
    fireEvent.click(screen.getByText(/Failing cases/));
    expect(screen.getByText('req-cookie')).toBeVisible();
  });

  it('pages through cases and preserves null, false and zero as recorded values', () => {
    const cases = Array.from({ length: 16 }, (_, i) => ({ id: 'parse-' + i, fn: 'new', input: 0, expected: null, actual: false }));
    show('parity/cases/numbers.json', { group: 'parse', cases });
    expect(screen.queryByText('parse-15')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: /parse-15/ }));
    expect(screen.getByLabelText('Input')).toHaveTextContent('0');
    expect(screen.getByLabelText('Expected output')).toHaveTextContent('null');
    expect(screen.getByLabelText('Actual output')).toHaveTextContent('false');
  });

  it('supports upstream result arrays with nested values and no invented input', () => {
    show('parity/upstream.json', [{ id: 'null-property', result: { defined: true, value: null } }]);
    fireEvent.click(screen.getByRole('button', { name: 'null-property' }));
    expect(screen.getByLabelText('Result')).toHaveTextContent('"value": null');
    expect(screen.queryByLabelText('Input')).toBeNull();
  });

  it('leaves malformed metadata, oversized input and unsupported files in source view', () => {
    for (const text of [workflow + '\nname: duplicate', workflow.replace('go.test', 'run.command'),
      workflow.replace('go.verify, go.build', 'go.build, go.verify'),
      workflow.replace('approval.owner, r2.publish', 'r2.publish, approval.owner'),
      workflow.replace('25\n', '61\n'), 'a: !custom value', 'a: &x [1, 2]\nb: *x', 'jobs: [', ' '.repeat(65537)]) {
      expect(parsePreview(path, text)).toBeNull();
    }
    expect(parsePreview('.goported/file.yaml', 'v: &x 1\nb: *x')).toBeNull();
    expect(parsePreview('.goported/file.yaml', 'v: !unsafe payload')).toBeNull();
    expect(parsePreview('parity.json', '{"total":1,"match":1,"mismatch":2}')).toBeNull();
    expect(parsePreview('cases.json', '[1]')).toBeNull();
    expect(parsePreview('src/data.json', '{"hello":true}')).toBeNull();
    expect(parsePreview('.goported/test.json', '{"content":"' + 'é'.repeat(140000) + '"}')).toBeNull();
    expect(parsePreview('.goported/test.json', '{"data":' + '['.repeat(40) + ']'.repeat(40) + '}')).toBeNull();
  });
});
