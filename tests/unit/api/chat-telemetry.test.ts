// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { streamText, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { z } from 'zod';
import { monitorAsk } from '../../../app/api/chat/agentTelemetry';

const sentry = vi.hoisted(() => ({
  startInactiveSpan: vi.fn((_config: { op: string; parentSpan?: unknown }) => ({
    setAttribute: vi.fn(), setStatus: vi.fn(), end: vi.fn(),
  })),
  captureException: vi.fn(),
  withActiveSpan: (_span: unknown, callback: () => void) => callback(),
  metrics: { count: vi.fn(), distribution: vi.fn() },
}));
vi.mock('@sentry/nextjs', () => sentry);
beforeEach(() => { vi.clearAllMocks(); });

const privateText = 'private-sample-42';
const spans = () => sentry.startInactiveSpan.mock.results.map(r => r.value);
function assertPrivate() {
  const serialized = JSON.stringify([
    sentry.startInactiveSpan.mock.calls,
    sentry.captureException.mock.calls,
    sentry.metrics.count.mock.calls,
    sentry.metrics.distribution.mock.calls,
    spans().map(s => [s.setAttribute.mock.calls, s.setStatus.mock.calls]),
  ]);
  expect(serialized).not.toContain(privateText);
}

describe('Ask agent monitoring', () => {
  it('uses actual AI SDK streaming lifecycle events without recording model data', async () => {
    const monitor = monitorAsk(true, new AbortController().signal);
    const model = new MockLanguageModelV4({
      doStream: {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            controller.enqueue({ type: 'text-start', id: 'a' });
            controller.enqueue({ type: 'text-delta', id: 'a', delta: privateText });
            controller.enqueue({ type: 'text-end', id: 'a' });
            controller.enqueue({ type: 'tool-call', toolCallId: privateText, toolName: 'getExample',
              input: JSON.stringify({ library: privateText }) });
            controller.enqueue({
              type: 'finish', finishReason: { unified: 'tool-calls', raw: undefined },
              usage: {
                inputTokens: { total: 8, noCache: 8, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 2, text: 2, reasoning: 0 },
              },
            });
            controller.close();
          },
        }),
      },
    });
    const result = streamText({
      ...monitor.callbacks, model, prompt: privateText,
      tools: { getExample: tool({ inputSchema: z.object({ library: z.string() }), execute: async () => privateText }) },
    });
    expect(spans()[0].end).not.toHaveBeenCalled();
    await result.consumeStream();
    expect(sentry.startInactiveSpan.mock.calls.map(([s]) => s.op).sort()).toEqual([
      'gen_ai.chat', 'gen_ai.execute_tool', 'gen_ai.invoke_agent',
    ]);
    const [agent, modelCall, lookup] = spans();
    for (const child of sentry.startInactiveSpan.mock.calls.slice(1)) expect(child[0].parentSpan).toBe(agent);
    for (const span of [agent, modelCall, lookup]) expect(span.end).toHaveBeenCalledOnce();
    expect(modelCall.setAttribute).toHaveBeenCalledWith('gen_ai.usage.input_tokens', 8);
    expect(modelCall.setAttribute).toHaveBeenCalledWith('gen_ai.usage.output_tokens', 2);
    expect(modelCall.setAttribute).toHaveBeenCalledWith('gen_ai.usage.total_tokens', 10);
    expect(sentry.metrics.count).toHaveBeenCalledWith('goported.ask.turn', 1, { attributes: { outcome: 'ok' } });
    expect(sentry.metrics.distribution).toHaveBeenCalledWith('goported.ask.duration', expect.any(Number),
      { unit: 'millisecond', attributes: { outcome: 'ok' } });
    assertPrivate();
  });

  it('closes overlapping operations once on cancellation without reporting an error', () => {
    const request = new AbortController();
    const monitor = monitorAsk(false, request.signal);
    monitor.callbacks.onLanguageModelCallStart({ callId: privateText });
    for (const id of ['first', 'second']) {
      monitor.callbacks.onToolExecutionStart({ toolCall: { toolName: privateText, toolCallId: id } });
    }
    monitor.toolFailed('first');
    request.abort(privateText);
    monitor.callbacks.onAbort();
    monitor.fail();
    expect(spans()).toHaveLength(4);
    for (const span of spans()) expect(span.end).toHaveBeenCalledOnce();
    expect(spans()[2].setStatus).toHaveBeenCalledWith({ code: 2, message: 'internal_error' });
    expect(spans()[3].setStatus).toHaveBeenCalledWith({ code: 2, message: 'cancelled' });
    expect(sentry.metrics.count).toHaveBeenCalledOnce();
    expect(sentry.metrics.count).toHaveBeenCalledWith('goported.ask.turn', 1, { attributes: { outcome: 'cancelled' } });
    expect(sentry.captureException).not.toHaveBeenCalled();
    assertPrivate();
  });

  it('reports a stream error once, with a fixed exception and no model payload', () => {
    const monitor = monitorAsk(true, new AbortController().signal);
    monitor.callbacks.onLanguageModelCallStart({ callId: privateText });
    monitor.callbacks.onStepError();
    monitor.fail();
    monitor.callbacks.onEnd({ finishReason: 'error' });
    expect(sentry.captureException).toHaveBeenCalledOnce();
    expect(sentry.captureException.mock.calls[0][0]).toMatchObject({ name: 'AskStreamError', message: 'Ask stream failed' });
    expect(sentry.metrics.count).toHaveBeenCalledWith('goported.ask.turn', 1, { attributes: { outcome: 'error' } });
    for (const span of spans()) expect(span.end).toHaveBeenCalledOnce();
    assertPrivate();
  });

  it('preserves synchronous failures and reports only a fixed error', () => {
    const monitor = monitorAsk(false, new AbortController().signal);
    expect(() => monitor.setup(() => { throw new Error(privateText); })).toThrow(privateText);
    expect(sentry.captureException).toHaveBeenCalledOnce();
    assertPrivate();
  });
});
