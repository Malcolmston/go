// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { create, writeFiles, runCommand, updateNetworkPolicy, stop } = vi.hoisted(() => ({
  create: vi.fn(), writeFiles: vi.fn(), runCommand: vi.fn(),
  updateNetworkPolicy: vi.fn(), stop: vi.fn(),
}));

vi.mock('ai', () => ({ tool: (definition: unknown) => definition }));
vi.mock('@vercel/sandbox', () => ({ Sandbox: { create } }));

import { makeRunCodeTool } from '../../../app/api/chat/runCode';

type Execute = NonNullable<ReturnType<typeof makeRunCodeTool>['execute']>;

function run(input: Parameters<Execute>[0]) {
  return makeRunCodeTool().execute!(
    input,
    // The mocked tool deliberately supplies only the execution fields this test uses.
    { toolCallId: 'sandbox-test', messages: [] } as unknown as Parameters<Execute>[1],
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  create.mockResolvedValue({ writeFiles, runCommand, updateNetworkPolicy, stop });
  writeFiles.mockResolvedValue(undefined);
  runCommand.mockResolvedValue({
    exitCode: 0,
    stdout: async () => 'PLAYGROUND_OK',
    stderr: async () => '',
  });
  updateNetworkPolicy.mockResolvedValue(undefined);
  stop.mockResolvedValue(undefined);
});

describe('playground toolchains', () => {
  it('uses the published Go image and creates a module for standalone programs', async () => {
    const result = await run({
      language: 'go',
      files: [{ path: 'main.go', content: 'package main\nfunc main() {}' }],
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      image: 'go:1.25.2', persistent: false, networkPolicy: 'deny-all',
    }));
    expect(writeFiles).toHaveBeenCalledWith(expect.arrayContaining([
      { path: 'go.mod', content: 'module sandbox\n\ngo 1.25.2\n' },
    ]), expect.anything());
    expect(runCommand).toHaveBeenCalledWith('go', ['run', '.'], expect.anything());
    expect(result).toMatchObject({ exitCode: 0, stdout: 'PLAYGROUND_OK' });
    expect(stop).toHaveBeenCalledOnce();
  });

  it.each(['chalk', 'zod', 'jsonpatch', 'commander', 'xmlparser'])('resolves %s before denying egress for code execution', async (library) => {
    await run({
      language: 'go', goModule: library,
      files: [{ path: 'main.go', content: `package main\nimport _ "github.com/malcolmston/${library}"\nfunc main() {}` }],
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      networkPolicy: { allow: ['proxy.golang.org', 'sum.golang.org', 'storage.googleapis.com'] },
    }));
    expect(writeFiles).toHaveBeenCalledWith(expect.arrayContaining([
      { path: 'go.mod', content: 'module sandbox\n\ngo 1.25.2\n' },
    ]), expect.anything());
    expect(runCommand).toHaveBeenNthCalledWith(1, 'go', ['mod', 'tidy'], expect.anything());
    expect(updateNetworkPolicy).toHaveBeenCalledWith('deny-all', expect.anything());
    expect(updateNetworkPolicy.mock.invocationCallOrder[0]).toBeLessThan(runCommand.mock.invocationCallOrder[1]);
    expect(runCommand).toHaveBeenNthCalledWith(2, 'go', ['run', '.'], expect.anything());
    expect(stop).toHaveBeenCalledOnce();
  });

  it('rejects invalid module IDs before creating a sandbox', async () => {
    const result = await run({ language: 'go', goModule: '../bad', files: [{ path: 'main.go', content: 'package main' }] });
    expect(create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ exitCode: -1 });
  });

  it.each([
    ['node', 'index.js', 'node24', 'node', ['index.js']],
    ['typescript', 'index.ts', 'node24', 'node', ['--experimental-strip-types', 'index.ts']],
    ['python', 'main.py', 'python3.13', 'python3', ['main.py']],
  ] as const)('runs %s without external network access', async (language, path, runtime, command, args) => {
    await run({ language, files: [{ path, content: '' }] });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ runtime, persistent: false, networkPolicy: 'deny-all' }));
    expect(runCommand).toHaveBeenCalledWith(command, args, expect.anything());
    expect(stop).toHaveBeenCalledOnce();
  });
});
