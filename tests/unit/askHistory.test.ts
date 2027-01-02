import { describe, it, expect } from 'vitest';
import type { UIMessage } from 'ai';
import { askHistory } from '../../src/askHistory';

const question = (id: string): UIMessage => ({ id, role: 'user', parts: [{ type: 'text', text: id }] });
const answer = (id: string): UIMessage => ({
  id, role: 'assistant', parts: [
    { type: 'step-start' },
    { type: 'tool-getExample', toolCallId: id, state: 'output-available', input: {}, output: { code: 'x'.repeat(12_000) } },
    { type: 'text', text: 'Try this example.' },
  ],
});

describe('Ask conversation context', () => {
  it('keeps the latest tool output for follow-ups without resending older cards or changing the visible history', () => {
    const messages = [question('a'), answer('1'), question('b'), answer('2'), question('c')];
    const result = askHistory(messages);
    expect(result[1].parts).toEqual([messages[1].parts[2]]);
    expect(result[3]).toEqual(messages[3]);
    expect(messages[1].parts).toHaveLength(3);
  });

  it('retains only recent complete turns while preserving the new question and removing incomplete calls', () => {
    const messages = Array.from({ length: 25 }, (_, i) => [question(String(i)), answer('answer' + i)]).flat();
    const latest = answer('latest');
    latest.parts.push({ type: 'tool-getExample', toolCallId: 'pending', state: 'input-available', input: {} });
    const result = askHistory([...messages, question('one more'), latest, question('follow-up')]);
    expect(result[0].role).toBe('user');
    expect(result.length).toBeLessThanOrEqual(40);
    expect(result.at(-1)).toEqual(question('follow-up'));
    expect(result.at(-2)).toEqual(answer('latest'));
    expect(JSON.stringify(result).length).toBeLessThan(128000);
  });
});
