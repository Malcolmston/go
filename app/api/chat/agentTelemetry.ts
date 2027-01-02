import * as Sentry from '@sentry/nextjs';

const toolNames = new Set(['findLibraries', 'getConnections', 'searchSymbols', 'getExample', 'getSecurityNotes', 'getRepository', 'getCatalogStats', 'getParity', 'runCode']);
const agentName = 'GoPorted Ask';
type Outcome = 'ok' | 'error' | 'cancelled';
type Usage = { inputTokens?: number; outputTokens?: number; totalTokens?: number };
type ToolCall = { toolCall: { toolCallId: string; toolName: string } };

function endSpan(span: Sentry.Span | undefined, outcome: Outcome) {
  if (!span) return;
  span.setStatus(outcome === 'ok' ? { code: 1 } :
    { code: 2, message: outcome === 'cancelled' ? 'cancelled' : 'internal_error' });
  span.end();
}

// Each invocation owns its spans. The route returns before the stream finishes,
// and multiple tools may overlap. Never forward SDK callback objects to Sentry.
// In particular call IDs are local map keys only, never span attributes.
export function monitorAsk(cloudflare: boolean, signal: AbortSignal) {
  const started = Date.now();
  const model = cloudflare ? '@cf/openai/gpt-oss-20b' : 'gateway';
  const agent = Sentry.startInactiveSpan({
    name: 'invoke_agent ' + agentName, op: 'gen_ai.invoke_agent',
    attributes: { 'gen_ai.operation.name': 'invoke_agent', 'gen_ai.agent.name': agentName },
  });
  const calls = new Map<string, Sentry.Span>();
  const tools = new Map<string, Sentry.Span>();
  let done = false;

  function abort() { finish('cancelled'); }
  function finish(outcome: Outcome) {
    if (done) return;
    done = true;
    signal.removeEventListener('abort', abort);
    if (signal.aborted) outcome = 'cancelled';
    for (const span of [...calls.values(), ...tools.values()]) endSpan(span, outcome);
    calls.clear();
    tools.clear();
    if (outcome === 'error') {
      Sentry.withActiveSpan(agent, () => Sentry.captureException(
        Object.assign(new Error('Ask stream failed'), { name: 'AskStreamError' }),
      ));
    }
    const attributes = { outcome };
    Sentry.metrics.count('goported.ask.turn', 1, { attributes });
    Sentry.metrics.distribution('goported.ask.duration', Math.max(0, Date.now() - started), {
      unit: 'millisecond', attributes,
    });
    endSpan(agent, outcome);
  }

  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });

  function finishTool(id: string, outcome: Outcome) {
    endSpan(tools.get(id), outcome);
    tools.delete(id);
  }
  const fail = () => finish('error');
  return {
    fail,
    toolFailed(id?: string) { if (id) finishTool(id, 'error'); },
    // Also close spans for a synchronous provider or response setup error.
    setup<T>(create: () => T) {
      try { return create(); }
      catch (error) { fail(); throw error; }
    },
    callbacks: {
      onLanguageModelCallStart({ callId }: { callId: string }) {
        if (done) return;
        endSpan(calls.get(callId), 'error');
        calls.set(callId, Sentry.startInactiveSpan({
          name: 'chat ' + model, op: 'gen_ai.chat', parentSpan: agent,
          attributes: {
            'gen_ai.operation.name': 'chat', 'gen_ai.agent.name': agentName,
            'gen_ai.request.model': model, 'gen_ai.provider.name': cloudflare ? 'cloudflare' : 'vercel.ai_gateway',
          },
        }));
      },
      onLanguageModelCallEnd({ callId, usage, finishReason }: { callId: string; usage: Usage; finishReason: string }) {
        const span = calls.get(callId);
        if (!span) return;
        calls.delete(callId);
        span.setAttribute('gen_ai.response.model', model);
        for (const [kind, value] of [['input', usage.inputTokens], ['output', usage.outputTokens], ['total', usage.totalTokens]] as const) {
          if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
            span.setAttribute('gen_ai.usage.' + kind + '_tokens', value);
          }
        }
        endSpan(span, finishReason === 'error' ? 'error' : 'ok');
      },
      onToolExecutionStart({ toolCall }: ToolCall) {
        if (done) return;
        const name = toolNames.has(toolCall.toolName) ? toolCall.toolName : 'unknown';
        finishTool(toolCall.toolCallId, 'error');
        tools.set(toolCall.toolCallId, Sentry.startInactiveSpan({
          name: 'execute_tool ' + name, op: 'gen_ai.execute_tool', parentSpan: agent,
          attributes: {
            'gen_ai.operation.name': 'execute_tool', 'gen_ai.agent.name': agentName,
            'gen_ai.tool.name': name,
          },
        }));
      },
      onToolExecutionEnd({ toolCall, toolOutput }: ToolCall & { toolOutput: { type: string } }) {
        finishTool(toolCall.toolCallId, toolOutput.type === 'tool-error' ? 'error' : 'ok');
      },
      onAbort: abort,
      onStepError: fail,
      onEnd({ finishReason }: { finishReason: string }) {
        finish(finishReason === 'error' ? 'error' : 'ok');
      },
    },
  };
}
