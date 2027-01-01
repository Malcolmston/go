// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { create, list, getExample } = vi.hoisted(() => ({
  create: vi.fn(), list: vi.fn(), getExample: vi.fn(),
}));
vi.mock('@vercel/sandbox', () => ({ Sandbox: { create, list } }));
vi.mock('../../../api/_lib/data', () => ({ getExample }));
import { POST } from '../../../app/api/playground/route';

const example = { library: 'sample', goMod: 'module sample', goSum: 'pinned',
  files: [{ name: 'extra.go', content: 'package main' }] };
const body = { library: 'sample', files: { 'main.go': 'package main\nfunc main() { println("edited") }' } };
function request(value: unknown = body, headers = {}, signal?: AbortSignal) {
  return POST(new Request('https://www.goported.com/api/playground', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof value === 'string' ? value : JSON.stringify(value),
  }));
}
const box = { runCommand: vi.fn(), writeFiles: vi.fn(), stop: vi.fn() };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('GO_PLAYGROUND_SNAPSHOT_ID', 'test-snapshot');
  list.mockResolvedValue({ sandboxes: [] });
  create.mockResolvedValue(box);
  getExample.mockImplementation(id => id === example.library ? example : null);
  box.runCommand.mockResolvedValue({
    stdout: async () => 'edited', stderr: async () => '', exitCode: 0,
  });
  box.stop.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('POST /api/playground', () => {
  it('uses a fresh offline VM with server-pinned dependencies and returns output', async () => {
    const result = await request();
    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toContain('no-store');
    expect(await result.json()).toMatchObject({ exitCode: 0, stdout: 'edited', timedOut: false });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      source: { type: 'snapshot', snapshotId: 'test-snapshot' },
      networkPolicy: 'deny-all', persistent: false, timeout: 30000,
    }));
    const files = box.writeFiles.mock.calls[0][0] as { path: string; content: string }[];
    expect(Object.fromEntries(files.map(f => [f.path.split('/').pop(), f.content]))).toEqual({
      ...body.files, 'extra.go': 'package main', 'go.mod': 'module sample', 'go.sum': 'pinned',
    });
    const cmd = box.runCommand.mock.calls[0][0];
    expect(cmd.args[1]).toContain('GOPROXY=off');
    expect(cmd.args[1]).not.toContain('edited');
    expect(box.stop).toHaveBeenCalledOnce();
  });
  it('runs a quick start without including other project sources, and reports timeouts', async () => {
    box.runCommand.mockResolvedValueOnce({ exitCode: 124, stdout: async () => '', stderr: async () => 'partial' });
    const result = await request({ ...body, variant: 'quick' });
    expect(box.writeFiles.mock.calls[0][0]).toHaveLength(3);
    expect(await result.json()).toMatchObject({ timedOut: true, stderr: 'partial', exitCode: 124 });
    expect(box.stop).toHaveBeenCalledOnce();
  });
  it('recognizes same-origin local development after Next normalizes loopback addresses', async () => {
    const result = await request(body, { host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173' });
    expect(result.status).toBe(200);
    expect((await request(body, { origin: 'http://www.goported.com' })).status).toBe(403);
  });
  it('rejects invalid requests before allocating compute', async () => {
    expect((await request(body, { origin: 'https://other.example' })).status).toBe(403);
    expect((await request(body, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await request('bad JSON')).status).toBe(400);
    expect((await request('x'.repeat(192 * 1024 + 1))).status).toBe(413);
    expect((await request({ ...body, library: 'unknown' })).status).toBe(400);
    expect((await request({ ...body, files: { ...body.files, 'go.mod': 'replacement' } })).status).toBe(400);
    vi.stubEnv('GO_PLAYGROUND_SNAPSHOT_ID', '');
    expect((await request()).status).toBe(503);
    expect(list).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  it('backs off while the shared VM budget is busy', async () => {
    list.mockResolvedValue({ sandboxes: Array(6).fill({ status: 'running', createdAt: Date.now() }) });
    const result = await request();
    expect(result.status).toBe(429);
    expect(result.headers.get('Retry-After')).toBe('15');
    expect(create).not.toHaveBeenCalled();
  });
  it('cleans up on failure without returning or logging source', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    box.writeFiles.mockRejectedValueOnce(new Error('private source'));
    const result = await request();
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain('private source');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private source');
    expect(box.stop).toHaveBeenCalledOnce();
  });
  it('stops the VM with a fresh signal when the browser cancels', async () => {
    const client = new AbortController();
    box.runCommand.mockImplementationOnce(async () => { client.abort(); throw new Error('aborted'); });
    expect((await request(body, {}, client.signal)).status).toBe(408);
    expect(box.stop.mock.calls[0][0].signal.aborted).toBe(false);
  });
});
