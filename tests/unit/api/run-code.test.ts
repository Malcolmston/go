// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  writeFiles: vi.fn(),
  runCommand: vi.fn(),
  stop: vi.fn(),
}));
vi.mock('@vercel/sandbox', () => ({ Sandbox: { create: mocks.create } }));

import { makeRunCodeTool } from '../../../app/api/chat/runCode';

const result = (exitCode = 0) => ({ exitCode, stdout: async () => 'ok', stderr: async () => '' });
const files = [{ path: 'main.go', content: 'package main\nfunc main() {}' }];
const call = (input: { language: 'go' | 'node'; files: typeof files; goModule?: string }) => {
  const tool = makeRunCodeTool();
  return tool.execute!(input, { toolCallId: 'test', messages: [] });
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.create.mockResolvedValue(mocks);
  mocks.writeFiles.mockResolvedValue(undefined);
  mocks.runCommand.mockResolvedValue(result());
  mocks.stop.mockResolvedValue(undefined);
});

describe('Go playground', () => {
  it('boots the project image and writes a module for a simple Go program', async () => {
    await call({ language: 'go', files });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ image: 'go:1.25.2' }));
    expect(mocks.writeFiles).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ path: 'go.mod', content: 'module sandbox\n\ngo 1.25.2\n' }),
    ]));
    expect(mocks.runCommand).toHaveBeenCalledWith('go', ['run', '.'], expect.anything());
    expect(mocks.stop).toHaveBeenCalledOnce();
  });

  for (const id of ['zod', 'jsonpatch', 'commander', 'xmlparser']) {
    it(`resolves ${id} imports without inventing a v0.0.0 requirement`, async () => {
      await call({ language: 'go', files, goModule: id });
      expect(mocks.writeFiles.mock.calls[0][0].find((f: { path: string }) => f.path === 'go.mod').content).not.toContain('v0.0.0');
      expect(mocks.runCommand).toHaveBeenNthCalledWith(1, 'go', ['mod', 'tidy'], expect.anything());
      expect(mocks.runCommand).toHaveBeenNthCalledWith(2, 'go', ['run', '.'], expect.anything());
    });
  }

  it('keeps a caller-provided go.mod and stops after dependency failure', async () => {
    const custom = [...files, { path: 'go.mod', content: 'module test\n\ngo 1.25.2\n' }];
    mocks.runCommand.mockResolvedValueOnce(result(1));
    const response = await call({ language: 'go', files: custom, goModule: 'zod' });
    expect(mocks.writeFiles).toHaveBeenCalledWith(custom);
    expect(mocks.runCommand).toHaveBeenCalledOnce();
    expect(response).toMatchObject({ exitCode: 1, note: expect.stringContaining('go mod tidy failed') });
    expect(mocks.stop).toHaveBeenCalledOnce();
  });

  it('rejects malformed library names before provisioning', async () => {
    await call({ language: 'go', files, goModule: '../invalid' });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('does not change the node runtime', async () => {
    await call({ language: 'node', files: [{ path: 'index.js', content: 'console.log("ok")' }] });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ runtime: 'node24' }));
  });
});
