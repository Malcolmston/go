import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Releases } from '../../../app/git/ProjectHistory';
import Pipelines from '../../../app/git/Pipelines';
import { mountPortCI } from '../../../services/shared/portci-view.mjs';

vi.mock('../../../services/shared/portci-view.mjs', () => ({ mountPortCI: vi.fn() }));

const hash = 'a'.repeat(40);
const other = 'b'.repeat(40);
const openRef = (ref: string) => '/git#repo-express?ref=' + encodeURIComponent(ref);
const refs = [
  { name: 'refs/tags/v1.0.0', shortName: 'v1.0.0', kind: 'tag', hash },
  { name: 'refs/heads/v1.1.0-rc.1', shortName: 'v1.1.0-rc.1', kind: 'branch', hash: other },
];
const versions = { latest: 'v1.0.0', versions: ['v1.1.0-rc.1', 'v1.0.0'] };

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('Git releases', () => {
  it('uses the proxy’s latest version and only links matching tags', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn().mockResolvedValue(Response.json(versions));
    vi.stubGlobal('fetch', fetcher);
    render(<Releases id="express" refs={refs} openRef={openRef} />);
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go get goported.com/express@v1.0.0');
    expect(fetcher).toHaveBeenCalledWith('/api/repository?module=express', expect.objectContaining({ signal: expect.anything() }));
    expect(screen.getByRole('link', { name: /Go Repository/ })).toHaveAttribute('href', '/repository#module-express');
    expect(screen.getByRole('link', { name: 'Source for v1.0.0' })).toHaveAttribute('href', openRef(refs[0].name));
    expect(screen.queryByRole('link', { name: 'Source for v1.1.0-rc.1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeVisible();
    const install = screen.getByRole('button', { name: 'Install v1.1.0-rc.1' });
    await user.click(install);
    expect(install).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Terminal')).toHaveTextContent('go get goported.com/express@v1.1.0-rc.1');
    await user.click(install);
    expect(screen.queryByLabelText('Terminal')).toBeNull();
  });

  it('retries a failed lookup and shows go install for a CLI', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(Response.json(versions)));
    render(<Releases id="reactcli" refs={[]} openRef={openRef} />);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Terminal')).toHaveTextContent('go install goported.com/reactcli@v1.0.0');
  });

  it('does not invent a release from a tag when the module is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    render(<Releases id="express" refs={refs} openRef={openRef} />);
    expect(await screen.findByText(/No module versions published/)).toBeVisible();
    expect(screen.queryByLabelText('Terminal')).toBeNull();
  });
});

describe('Git CI/CD', () => {
  const config = { path: '.goported/ci.yml', href: '/git#config' };
  const props = { id: 'express', hash, openRef };
  const latestModel = () => vi.mocked(mountPortCI).mock.calls.at(-1)?.[1];
  const workflow = [
    'api: goported/v1', 'name: Tagged checks', "go: '1.25.2'", 'triggers: [tag]',
    'stages:', '  - id: vet', '    steps: [git.checkout, go.vet]',
  ].join('\n');

  it('selects a matching revision before newer runs and switches graphs without fetching files', async () => {
    const user = userEvent.setup();
    const load = vi.fn();
    vi.stubGlobal('fetch', load);
    const runs = [
      { sha: hash, version: 'v1.0.0', label: 'Published', dry: false, updated: Date.UTC(2026, 5, 2) },
      { sha: other, version: 'v1.1.0', label: 'Verified', dry: true, updated: Date.UTC(2026, 5, 3) },
    ];
    render(<Pipelines {...props} runs={runs} config={config} />);
    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('Verified');
    expect(first).toHaveTextContent('Dry run');
    expect(first).not.toHaveTextContent('This revision');
    expect(first.querySelector('time')).toHaveAttribute('datetime', '2026-06-03T00:00:00.000Z');
    expect(within(first).getByRole('link')).toHaveAttribute('href', openRef(other));
    expect(second).toHaveTextContent('Published');
    expect(second).toHaveTextContent('This revision');
    expect(screen.getByRole('link', { name: /View configuration/ })).toHaveAttribute('href', '/git#config');
    expect(screen.getByRole('link', { name: /Open PortCI/ })).toHaveAttribute('href', 'https://git.goported.com/ci');
    expect(latestModel()).toMatchObject({ mode: 'run', title: 'express v1.0.0' });
    await user.click(within(first).getByRole('button', { name: /View run/ }));
    expect(latestModel()).toMatchObject({ mode: 'run', title: 'express v1.1.0', summary: expect.stringContaining('Dry run') });
    expect(screen.getByText(/Historical run/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Back to/ }));
    expect(latestModel()?.title).toBe('express v1.0.0');
    expect(load).not.toHaveBeenCalled();
  });

  it('reads only the selected commit’s configuration and preserves it across historical runs', async () => {
    const user = userEvent.setup();
    const load = vi.fn().mockResolvedValueOnce(Response.json({ hash, text: workflow }));
    vi.stubGlobal('fetch', load);
    const runs = [{ sha: other, version: 'v1.1.0', label: 'Verified', dry: true, updated: Date.UTC(2026, 5, 3) }];
    render(<Pipelines {...props} config={config} runs={runs} />);
    await waitFor(() => expect(latestModel()?.mode).toBe('plan'));
    const params = new URL(load.mock.calls[0][0], window.location.href).searchParams;
    expect(Object.fromEntries(params)).toEqual({ repo: props.id, view: 'file', ref: hash, path: config.path });
    expect(latestModel()?.nodes.some(node => node.detail.includes('go.vet'))).toBe(true);
    expect(latestModel()?.nodes.every(node => node.status === 'planned')).toBe(true);
    await user.click(screen.getByRole('button', { name: /View run/ }));
    expect(latestModel()?.mode).toBe('run');
    await user.click(screen.getByRole('button', { name: /Back to/ }));
    expect(latestModel()?.mode).toBe('plan');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('never treats a run at a different revision as the current pipeline', async () => {
    const user = userEvent.setup();
    const load = vi.fn();
    vi.stubGlobal('fetch', load);
    const runs = [{ sha: other, version: 'v1.1.0', label: 'Published', dry: false, updated: Date.UTC(2026, 5, 3) }];
    render(<Pipelines {...props} runs={runs} />);
    expect(mountPortCI).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /View run/ }));
    expect(latestModel()?.nodes.find(node => node.id === 'commit')?.detail).toContain(other);
    expect(screen.getByText(/Historical run/)).toBeVisible();
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps a valid plan available during feed outages and aborts the next read on navigation', async () => {
    const load = vi.fn().mockResolvedValueOnce(Response.json({ hash, text: workflow }))
      .mockImplementationOnce(() => new Promise(() => {}));
    vi.stubGlobal('fetch', load);
    const { rerender, unmount } = render(<Pipelines key={hash} {...props} config={config} />);
    await waitFor(() => expect(latestModel()?.mode).toBe('plan'));
    expect(screen.getByText(/Run history is unavailable/)).toBeVisible();
    rerender(<Pipelines key={other} {...props} hash={other} config={config} />);
    expect(screen.getByText(/Loading pipeline configuration/)).toBeVisible();
    unmount();
    expect(load.mock.calls[1][1].signal.aborted).toBe(true);
  });

  it('rejects mismatched revisions and unsupported workflow files even when history is offline', async () => {
    const user = userEvent.setup();
    const load = vi.fn().mockResolvedValueOnce(Response.json({ hash: other, text: workflow }))
      .mockResolvedValueOnce(Response.json({ hash, text: 'invalid: workflow' }));
    vi.stubGlobal('fetch', load);
    render(<Pipelines {...props} config={config} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the pipeline');
    await user.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText(/can’t be previewed/)).toBeVisible();
    expect(screen.getByText(/Run history is unavailable/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'View configuration' })).toHaveAttribute('href', config.href);
    expect(mountPortCI).not.toHaveBeenCalled();
  });

  it('distinguishes feed errors from an empty history', () => {
    const load = vi.fn();
    vi.stubGlobal('fetch', load);
    const view = render(<Pipelines {...props} runs={undefined} />);
    expect(screen.getByRole('status')).toHaveTextContent('unavailable');
    expect(screen.queryByRole('link', { name: /configuration/ })).toBeNull();
    view.rerender(<Pipelines {...props} runs={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent('No recent PortCI runs');
    expect(screen.getByRole('status')).toHaveTextContent('.goported/ci.yml');
    expect(load).not.toHaveBeenCalled();
    expect(mountPortCI).not.toHaveBeenCalled();
  });
});
