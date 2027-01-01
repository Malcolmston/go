import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pipelines, Releases } from '../../../app/git/ProjectHistory';

const hash = 'a'.repeat(40);
const other = 'b'.repeat(40);
const openRef = (ref: string) => '/git#repo-express?ref=' + encodeURIComponent(ref);
const refs = [
  { name: 'refs/tags/v1.0.0', shortName: 'v1.0.0', kind: 'tag', hash },
  { name: 'refs/heads/v1.1.0-rc.1', shortName: 'v1.1.0-rc.1', kind: 'branch', hash: other },
];
const versions = { latest: 'v1.0.0', versions: ['v1.1.0-rc.1', 'v1.0.0'] };

afterEach(() => vi.unstubAllGlobals());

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
  it('orders runs by update time, identifies dry runs and links the exact revision', () => {
    const runs = [
      { sha: hash, version: 'v1.0.0', label: 'Published', dry: false, updated: Date.UTC(2026, 5, 2) },
      { sha: other, version: 'v1.1.0', label: 'Verified', dry: true, updated: Date.UTC(2026, 5, 3) },
    ];
    render(<Pipelines runs={runs} hash={hash} openRef={openRef} ciLink="/git#config" />);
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
  });

  it('distinguishes feed errors from an empty history', () => {
    const props = { hash, openRef, ciLink: undefined };
    const view = render(<Pipelines {...props} runs={undefined} />);
    expect(screen.getByRole('status')).toHaveTextContent('unavailable');
    expect(screen.queryByRole('link', { name: /configuration/ })).toBeNull();
    view.rerender(<Pipelines {...props} runs={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent('No recent PortCI runs');
    expect(screen.getByRole('status')).toHaveTextContent('.goported/ci.yml');
  });
});
