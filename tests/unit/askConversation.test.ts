import { describe, expect, it } from 'vitest';
import { conversationSubject, followUp } from '../../src/askConversation';
import { namedLibrary } from '../../src/askIndex';

const express = namedLibrary('express')!;
const user = (text: string) => ({ role: 'user', parts: [{ type: 'text', text }] });
const previous = conversationSubject([user('what librarys dose express use'), {
  role: 'assistant', parts: [{ type: 'text', text: 'See also Morgan, React and passport.' }],
}]);

describe('Conversational package lookups', () => {
  it.each(['so me a graph', 'Show me a graph!', 'graph it', 'diagram', 'visualize those', 'draw a dependency graph', '/graph'])(
    'keeps the primary question in focus for %s', question => {
      expect(followUp(question, previous)).toMatchObject({
        mode: 'connections', query: express.pkg, graphOptions: { view: 'imports', format: 'graph' },
      });
    });
  it('can change direction or format and follow up with other tools', () => {
    expect(followUp('what librarys dose express use')).toMatchObject({ query: express.pkg, graphOptions: { view: 'imports', format: 'table' } });
    expect(followUp('What about React?', { ...previous!, format: 'table' })).toMatchObject({
      query: 'goported.com/react', graphOptions: { format: 'table', view: 'imports' },
    });
    expect(followUp('Who imports it?', previous)).toMatchObject({ graphOptions: { view: 'importers', format: 'table' } });
    expect(followUp('Show related packages', previous)).toMatchObject({ graphOptions: { view: 'related' } });
    expect(followUp('Show that in a table', previous)).toMatchObject({ graphOptions: { view: 'imports', format: 'table' } });
    expect(followUp('Show the repository', previous)).toMatchObject({ mode: 'repository', lib: express });
    expect(followUp('Show an example', previous)).toMatchObject({ mode: 'examples', lib: express });
    expect(followUp('show me the docs', previous)).toMatchObject({ mode: 'docs', lib: express });
  });
  it('honors a changed subject, selected focus, explicit path and named pair', () => {
    expect(followUp('Show a graph for React', previous)?.lib?.id).toBe('react');
    expect(followUp('Show a graph', previous, namedLibrary('Morgan'))?.lib?.id).toBe('morgan');
    expect(followUp('Graph goported.com/express/etag', previous)?.query).toBe('goported.com/express/etag');
    expect(followUp('Graph the path between Express and Morgan', previous)?.query).toBe('goported.com/express -> goported.com/morgan');
    const prev = conversationSubject([{ role: 'lookup', mode: 'connections', query: 'express -> morgan', library: express }]);
    expect(followUp('graph it', prev)?.query).toBe('goported.com/express -> goported.com/morgan');
    expect(followUp('Show the graph', conversationSubject([{ role: 'lookup', mode: 'connections', query: 'goported.com/express/etag', library: express }]))?.query).toBe('goported.com/express/etag');
  });
  it('chooses a tool-backed package only when the result is unambiguous', () => {
    const result = (library: string) => ({ type: 'tool-getExample', state: 'output-available', output: { found: true, library } });
    const resolve = (...parts: ReturnType<typeof result>[]) => conversationSubject([user('How can I add middleware?'), { role: 'assistant', parts }]);
    expect(resolve(result('express'))?.lib).toBe(express);
    expect(resolve(result('express'), result('morgan'))).toBeUndefined();
    expect(resolve(result('../unlisted'))).toBeUndefined();
    expect(followUp('show a graph')).toEqual({ mode: 'connections', query: '' });
    expect(followUp('show a graph of madeUpPkg', previous)).toBeUndefined();
    expect(followUp('graph libraries by ecosystem', previous)).toBeUndefined();
    expect(followUp('Graph Express and explain all the imports', previous)).toBeUndefined();
    expect(followUp('Which standard library packages does Express use?', previous)).toBeUndefined();
    expect(followUp('How do I write middleware using Express?', previous)).toBeUndefined();
  });
});
