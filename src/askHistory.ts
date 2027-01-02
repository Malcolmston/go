import type { UIMessage } from 'ai';

// The full transcript stays on screen. The model gets the latest tool results
// for follow-ups and older conversation text within the chat route's limits.
export function askHistory(messages: UIMessage[]): UIMessage[] {
  const history: UIMessage[] = [];
  let remaining = 120_000;
  const encoder = new TextEncoder();
  const size = (message: UIMessage) => encoder.encode(JSON.stringify(message)).length + 1;
  for (let i = messages.length - 1; i >= 0 && history.length < 40; i--) {
    const message = messages[i];
    let next = message;
    if (message.role === 'assistant') {
      const keepResults = i >= messages.length - 2;
      const parts = message.parts.filter(part => part.type === 'text' ||
        (keepResults && (part.type === 'step-start' ||
          (part.type.startsWith('tool-') && 'state' in part && part.state === 'output-available'))));
      next = { ...message, parts };
      if (size(next) > Math.min(remaining, 48_000)) {
        next = { ...message, parts: parts.filter(part => part.type === 'text') };
      }
      if (!next.parts.some(part => part.type !== 'step-start')) continue;
    }
    const bytes = size(next);
    // Never silently truncate the new question. An oversized individual
    // request still gets the route's normal validation response.
    if (bytes > remaining && history.length) break;
    remaining -= bytes;
    history.push(next);
  }
  history.reverse();
  if (history[0]?.role === 'assistant') history.shift();
  return history;
}
