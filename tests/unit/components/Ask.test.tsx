import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// The chat transport is not what these tests are about: stub @ai-sdk/react so
// the view's own states (empty, streaming, error) can be driven directly.
const chat = {
  messages: [] as unknown[],
  sendMessage: vi.fn(),
  setMessages: vi.fn(),
  status: 'ready' as string,
  error: undefined as Error | undefined,
  regenerate: vi.fn(),
  stop: vi.fn(),
  clearError: vi.fn(),
};

vi.mock('@ai-sdk/react', () => ({ useChat: () => chat }));

vi.mock('../../../src/api/graph', () => ({
  loadFallbackGraph: vi.fn(async () => ({ packages: [], edges: [], libraries: [] })),
  search: vi.fn(async (query: string) => ({ hits: [{
    id: 's', kind: 'method', name: query, library: 'express',
    packageImportPath: 'goported.com/express', anchor: 'sym-Listen',
  }] })),
}));

const { loadFallbackGraph } = await import('../../../src/api/graph');
const importGraph = () => {
  const prefix = 'goported.com/express';
  const paths = ['encodeurl', 'etag', 'httperrors', 'statuses'].map(id => prefix + '/' + id);
  const caller = prefix + '/middleware/abtest';
  return {
    generatedAt: '', libraries: [],
    packages: [prefix, ...paths, 'goported.com/morgan', caller].map(path => ({
      id: path, importPath: path, name: path.split('/').at(-1)!, library: path.split('/')[1],
      synopsis: 'Package summary', symbolCount: 1,
    })),
    edges: [
      { source: prefix, target: 'goported.com/morgan', kind: 'shared-upstream' as const, weight: 1 },
      ...paths.map(target => ({ source: prefix, target, kind: 'import' as const, weight: 1 })),
      { source: caller, target: prefix, kind: 'import' as const, weight: 1 },
    ],
  };
};
const { Ask, messageSources } = await import('../../../src/components/Ask');

describe('Ask', () => {
  beforeEach(() => {
    chat.messages = [];
    chat.status = 'ready';
    chat.error = undefined;
    chat.sendMessage.mockClear();
    chat.setMessages.mockClear();
    chat.regenerate.mockClear();
    chat.stop.mockClear();
    chat.clearError.mockClear();
  });

  it('answers the Express typo and embeds the subsequent graph without a model call', async () => {
    vi.mocked(loadFallbackGraph).mockResolvedValueOnce(importGraph());
    const user = userEvent.setup();
    render(<Ask />);
    const field = screen.getByRole('textbox');
    await user.type(field, 'what librarys dose express use{Enter}');
    const table = await screen.findByRole('table', { name: 'Imported packages' });
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(table).not.toHaveTextContent(/morgan|abtest/);
    await user.type(field, 'so me a graph{Enter}');
    const graph = await screen.findByRole('figure');
    for (const name of ['encodeurl', 'etag', 'httperrors', 'statuses'])
      expect(within(graph).getByRole('button', { name: 'Imports express/' + name })).toBeVisible();
    expect(graph).not.toHaveTextContent(/morgan|abtest/);
    await user.type(field, 'who imports it?{Enter}');
    expect(await screen.findByRole('table', { name: 'Importing packages' })).toHaveTextContent('abtest');
    await user.type(field, 'show me a graph{Enter}');
    expect(within(screen.getAllByRole('figure').at(-1)!).getByRole('button', { name: 'Imported by 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(chat.sendMessage).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'New chat' }));
    await user.type(field, 'show a graph{Enter}');
    expect(screen.getByText('Which library should I use?')).toBeVisible();
    expect(screen.queryByRole('figure')).toBeNull();
  });
  it('resolves a graph request after a previous streamed answer mentioning multiple libraries', async () => {
    vi.mocked(loadFallbackGraph).mockResolvedValueOnce(importGraph());
    chat.messages = [
      { id: 'q', role: 'user', parts: [{ type: 'text', text: 'what librarys dose express use' }] },
      { id: 'a', role: 'assistant', parts: [{ type: 'text', text: 'Express is related to Morgan.' }] },
    ];
    const user = userEvent.setup();
    render(<Ask />);
    expect(screen.getByRole('button', { name: 'Graph Express' })).toBeVisible();
    await user.type(screen.getByRole('textbox'), 'so me a graph{Enter}');
    expect(await screen.findByRole('button', { name: 'Imports 4' })).toHaveAttribute('aria-pressed', 'true');
    expect(chat.sendMessage).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox'), 'Explain those packages{Enter}');
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: 'Previous package lookup: goported.com/express (imports).\n\nExplain those packages' });
  });

  it('embeds a graph when a compound request only received a prose link, without duplicating a tool card', async () => {
    vi.mocked(loadFallbackGraph).mockResolvedValueOnce(importGraph());
    const parts: unknown[] = [{ type: 'text', text: 'See the [package graph](/explore).' }];
    chat.messages = [
      { id: 'q', role: 'user', parts: [{ type: 'text', text: 'Show an Express dependency graph and explain the imports.' }] },
      { id: 'a', role: 'assistant', parts },
    ];
    const view = render(<Ask />);
    expect(await screen.findByRole('button', { name: 'Imports 4' })).toBeVisible();
    parts.push({ type: 'tool-getConnections', state: 'output-available', output: { found: true, package: 'goported.com/express', library: 'express' } });
    view.rerender(<Ask />);
    expect(screen.getAllByRole('figure')).toHaveLength(1);
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it('keeps local answers and later messages in one thread, without mode tabs', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Ask />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Ask tools' })).toBeNull();
    const field = screen.getByRole('textbox');
    await user.type(field, 'Find docs for Listen{Enter}');
    expect(await screen.findByRole('link', { name: 'Listen' })).toHaveAttribute(
      'href', '/lib/express#doc/goported.com%2Fexpress/sym-Listen',
    );
    await user.type(field, 'Go to releases{Enter}');
    expect(screen.getByRole('link', { name: 'Releases' })).toHaveAttribute('href', '/releases');
    expect(chat.sendMessage).not.toHaveBeenCalled();
    await user.type(field, 'How do I create a router?{Enter}');
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: 'How do I create a router?' });
    chat.messages = [
      { id: 'q', role: 'user', parts: [{ type: 'text', text: 'How do I create a router?' }] },
      { id: 'a', role: 'assistant', parts: [{ type: 'text', text: 'Use the router.' }] },
    ];
    rerender(<Ask />);
    await user.type(field, 'Show Express examples{Enter}');
    expect(screen.getByRole('log')).toHaveTextContent(/Listen.*Releases.*Use the router.*Edit and run/);
    expect(screen.getByRole('textbox')).toBe(field);
    await user.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByRole('link', { name: 'Listen' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit and run' })).toBeNull();
  });

  it('understands a reference to the last library without forwarding the lookup result', async () => {
    const user = userEvent.setup();
    render(<Ask />);
    const field = screen.getByRole('textbox');
    await user.type(field, 'Show Express examples{Enter}');
    await user.type(field, 'How can I test that example?{Enter}');
    expect(chat.sendMessage).toHaveBeenCalledExactlyOnceWith({
      text: "I'm using Express (goported.com/express).\n\nHow can I test that example?",
    });
  });

  it('opens the requested published report and navigates without spending an AI request', async () => {
    const user = userEvent.setup();
    render(<Ask records={[{
      id: 'sample-one', library: 'express', port: 'Express', severity: 'medium',
      summary: 'Example published record', affectedVersions: 'v1', status: 'unknown', fixedIn: null, hasScopeNote: false,
    }]} />);
    await user.type(screen.getByRole('textbox'), 'Show security issues for Express{Enter}');
    expect(screen.getByRole('link', { name: /View recorded evidence/ })).toHaveAttribute(
      'href', '/security?library=express&finding=sample-one',
    );
    expect(screen.getByText('Release status unverified')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox'), 'Go to releases{Enter}');
    expect(screen.getByRole('link', { name: 'Releases' })).toHaveAttribute('href', '/releases');
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it('keeps searchable tools available when the model is disabled', async () => {
    const user = userEvent.setup();
    render(<Ask aiEnabled={false} />);
    const field = screen.getByRole('textbox');
    await user.type(field, 'Listen{Enter}');
    expect(await screen.findByRole('link', { name: 'Listen' })).toBeVisible();
    await user.type(field, 'Find library Express{Enter}');
    expect(screen.getByRole('link', { name: 'Express' })).toHaveAttribute('href', '/lib/express');
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it('passes the selected library as visible context and resets it with a new chat', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Ask />);
    const picker = screen.getByRole('combobox', { name: 'Library focus' });
    await user.click(picker);
    await user.click(screen.getByRole('option', { name: 'Express' }));
    expect(screen.getByRole('link', { name: 'Express docs' })).toHaveAttribute(
      'href', '/lib/express#doc/goported.com%2Fexpress',
    );
    const example = 'Show me a complete example I can run.';
    await user.click(screen.getByRole('button', { name: example }));
    expect(screen.getByRole('textbox')).toHaveValue(example);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    const text = "I'm using Express (goported.com/express).\n\n" + example;
    expect(chat.sendMessage).toHaveBeenCalledWith({ text });
    chat.messages = [{ id: 'q', role: 'user', parts: [{ type: 'text', text }] }];
    rerender(<Ask />);
    expect(screen.getByRole('log')).toHaveTextContent('goported.com/express');
    await user.click(screen.getByRole('button', { name: 'New chat' }));
    expect(picker).toHaveTextContent('All libraries');
  });

  it('can browse and add a suggested question without sending or replacing a draft', async () => {
    const user = userEvent.setup();
    render(<Ask />);
    const field = screen.getByRole('textbox');
    await user.type(field, 'My project uses Go.');
    await user.click(screen.getByRole('button', { name: 'More ideas' }));
    await user.click(screen.getByRole('button', { name: /extract links from HTML with cheerio/ }));
    expect(field).toHaveValue('My project uses Go.\nHow do I extract links from HTML with cheerio?');
    expect(field).toHaveFocus();
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it('copies a completed answer as Markdown without including tool output', async () => {
    const user = userEvent.setup();
    const text = 'Start with `express.New()`.';
    chat.messages = [{ id: 'a', role: 'assistant', parts: [
      { type: 'tool-searchSymbols', state: 'output-available', output: [] },
      { type: 'text', text },
    ] }];
    render(<Ask />);
    await user.click(screen.getByRole('button', { name: 'Copy answer' }));
    expect(await navigator.clipboard.readText()).toBe(text);
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('starts over without sending a second request', async () => {
    chat.messages = [{ id: 'q', role: 'user', parts: [{ type: 'text', text: 'First question' }] }];
    render(<Ask />);
    await userEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(chat.setMessages).toHaveBeenCalledWith([]);
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  it('renders the hero, the conversation log and the composer', () => {
    const { container } = render(<Ask />);
    expect(container.querySelector('#view-ask')).not.toBeNull();
    expect(screen.getByRole('log', { name: 'Conversation' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Ask the go assistant/ })).toBeInTheDocument();
  });

  it('disables Send until the question is non-empty', async () => {
    render(<Ask />);
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox'), 'how do I sign a JWT?');
    expect(send).toBeEnabled();
  });

  it('sends a question and clears the composer', async () => {
    render(<Ask />);
    await userEvent.type(screen.getByRole('textbox'), 'where is the HTML parser?');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: 'where is the HTML parser?' });
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('lets a reader edit a suggested question before sending', async () => {
    const user = userEvent.setup();
    render(<Ask />);
    const text = 'How do I add middleware to an Express route?';
    await user.click(screen.getByRole('button', { name: text }));
    expect(screen.getByRole('textbox')).toHaveValue(text);
    expect(chat.sendMessage).not.toHaveBeenCalled();
    await user.keyboard(' Include code.{Enter}');
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: text + ' Include code.' });
  });

  it('surfaces a failed request with a retry, instead of failing silently', async () => {
    chat.error = new Error('rate limited');
    render(<Ask />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/couldn't answer/i);
    expect(alert).toHaveTextContent('rate limited');

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(chat.regenerate).toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(chat.clearError).toHaveBeenCalled();
  });

  it('highlights Go code in Markdown answers and leaves inline code inline', async () => {
    const fence = '```';
    chat.messages = [{ id: 'answer', role: 'assistant', parts: [{ type: 'text',
      text: ['Use `fmt`.', '', fence + 'go', 'fmt.Println("hello")', fence, '', fence, 'package main', fence].join('\n'),
    }] }];
    const { container } = render(<Ask />);
    await waitFor(() => expect(container.querySelector('.lib-code .ace_string')).toHaveTextContent('"hello"'));
    expect(container.querySelectorAll('.lib-code')).toHaveLength(2);
    expect(container.querySelector('.ask-md p > code')).toHaveTextContent('fmt');
    expect(screen.getAllByRole('button', { name: 'Copy' })).toHaveLength(2);
  });

  it('inserts a line with Shift+Enter and sends with Enter', async () => {
    const user = userEvent.setup();
    render(<Ask />);
    await user.type(screen.getByRole('textbox'), 'First line{Shift>}{Enter}{/Shift}Next line');
    expect(chat.sendMessage).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: 'First line\nNext line' });
  });

  it('repairs local citations in answer tables while preserving literal code and ignoring arbitrary HTML', async () => {
    const text = [
      '| Library | Page |', '| --- | --- |',
      '| Express | <a href="https://goported.com/express">/lib/express</a> |',
      '| Morgan | <a href="/lib/morgan">Morgan docs</a> |',
      '', '<a href="//elsewhere.example">untrusted</a>',
      '', '<a href="/lib/express" class="extra">extra attributes</a>',
      '', '`<a href="/lib/react">example</a>`',
    ].join('\n');
    chat.messages = [{ id: 'a', role: 'assistant', parts: [{ type: 'text', text }] }];
    render(<Ask />);
    expect(screen.getByRole('link', { name: '/lib/express' })).toHaveAttribute('href', '/lib/express');
    expect(screen.getByRole('link', { name: 'Morgan docs' })).toHaveAttribute('href', '/lib/morgan');
    expect(screen.queryByRole('link', { name: /untrusted|extra attributes|example/ })).toBeNull();
    expect(screen.getByText('<a href="/lib/react">example</a>').tagName).toBe('CODE');
  });

  it('routes module URLs to library pages and package URLs to API docs', () => {
    const text = '[Express](https://goported.com/express) [Morgan](goported.com/morgan) ' +
      '[Router](https://goported.com/express/router) [Examples](/lib/express#examples)';
    chat.messages = [{ id: 'a', role: 'assistant', parts: [{ type: 'text', text }] }];
    render(<Ask />);
    expect(screen.getByRole('link', { name: 'Express' })).toHaveAttribute('href', '/lib/express');
    expect(screen.getByRole('link', { name: 'Morgan' })).toHaveAttribute('href', '/lib/morgan');
    expect(screen.getByRole('link', { name: 'Router' })).toHaveAttribute('href', '/lib/express#doc/goported.com%2Fexpress%2Frouter');
    expect(screen.getByRole('link', { name: 'Examples' })).toHaveAttribute('href', '/lib/express#examples');
  });

  it('shows the retrieved program and a retry action when lookups use the whole reply', async () => {
    chat.messages = [{ id: 'a', role: 'assistant', parts: [
      { type: 'tool-getExample', state: 'output-available',
        output: { found: true, library: 'express', url: '/lib/express#examples', code: 'package main\nfunc main() {}' } },
      { type: 'tool-searchSymbols', state: 'output-available', output: [] },
    ] }];
    render(<Ask />);
    expect(screen.getByText(/published Express program/)).toBeVisible();
    expect(screen.getByLabelText('Go')).toHaveTextContent('func main()');
    expect(screen.getByRole('link', { name: /Open example/ })).toHaveAttribute('href', '/lib/express#examples');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(chat.regenerate).toHaveBeenCalledTimes(1);
  });

  it('keeps identically named symbols linked to the correct subpackage', () => {
    const hit = { name: 'New', library: 'express', kind: 'func', url: '/lib/express#sym-New' };
    chat.messages = [{ id: 'reply', role: 'assistant', parts: [{
      type: 'tool-searchSymbols', state: 'output-available', output: [
        { ...hit, package: 'goported.com/express' },
        { ...hit, package: 'goported.com/express/router' },
      ],
    }] }];
    render(<Ask />);
    const links = screen.getAllByRole('link', { name: 'New' });
    expect(links[0]).toHaveAttribute('href', '/lib/express#doc/goported.com%2Fexpress/sym-New');
    expect(links[1]).toHaveAttribute('href', '/lib/express#doc/goported.com%2Fexpress%2Frouter/sym-New');
  });

  it('inserts an editable tool prompt and closes on Escape without sending anything', async () => {
    const user = userEvent.setup();
    render(<Ask />);
    const button = screen.getByRole('button', { name: 'Tools' });
    await user.click(button);
    expect(screen.getByRole('button', { name: 'Catalog chart' })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Repository' }));
    expect(screen.getByRole('textbox')).toHaveValue('Show the Express repository');
    expect(screen.getByRole('textbox')).toHaveFocus();
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it('shows streamed results in order, deduplicates repeated calls and preserves the written answer', async () => {
    const tool = (name: string, output: unknown) => ({ type: 'tool-' + name, state: 'output-available', output });
    const lib = { library: 'express', found: true };
    const repo = tool('getRepository', { ...lib, latest: 'v0.6.0', gitUrl: 'https://other.example' });
    const stats = tool('getCatalogStats', {
      source: 'GoPorted package index', metric: 'packages', groupBy: 'library', total: 4, groupCount: 1,
      rows: [{ value: 4, label: 'Express', id: 'express' }], missingCounts: 0, unmatched: 0, libraryCount: 1,
    });
    const parts: unknown[] = [repo, repo, stats];
    chat.messages = [{ id: 'a', role: 'assistant', parts }];
    chat.status = 'streaming';
    const view = render(<Ask />);
    expect(screen.getAllByRole('article', { name: 'Express repository' })).toHaveLength(1);
    expect(screen.getByRole('table', { name: 'Packages by library' })).toHaveTextContent('Express4');
    expect(screen.getByRole('link', { name: 'Browse Git' })).toHaveAttribute('href', '/git#repo-express');
    parts.push(
      tool('getConnections', { ...lib, package: 'goported.com/express', counts: { neighbors: 0 }, neighbors: [] }),
      tool('getExample', { ...lib, code: 'package main' }),
      tool('getParity', { ...lib, match: 182, mismatch: 2, total: 184, deviations: 1, upstream: 'express@4.21.2' }),
      tool('searchSymbols', [{ ...lib, kind: 'func', name: 'New', signature: 'func New()', url: '/lib/express' }]),
      { type: 'text', text: 'Use the published example. ![external](https://other.example/pixel)' },
    );
    chat.status = 'ready';
    view.rerender(<Ask />);
    expect(screen.getByRole('log')).toHaveTextContent(/Package graph.*published Express program.*98.9%.*Use the published example/);
    expect(screen.queryByText(/without a written answer/)).toBeNull();
    expect(view.container.querySelector('img[src*="other.example"]')).toBeNull();
    await userEvent.click(screen.getByText('Declaration'));
    expect(screen.getByLabelText('Go signature')).toHaveTextContent('func New()');
    await userEvent.click(screen.getByText(/published Express program/));
    expect(screen.getByLabelText('Go')).toHaveTextContent('package main');
  });

  it('keeps malformed, unfinished or untrusted tool parts out of the conversation', () => {
    const parts = [
      { type: 'tool-getRepository', state: 'input-available', output: { found: true, library: 'express' } },
      { type: 'tool-getExample', state: 'output-available', output: { found: true, library: 'express', code: {} } },
      { type: 'tool-getParity', state: 'output-available', output: { found: true, library: 'express', match: -1 } },
      { type: 'tool-findLibraries', state: 'output-available', output: [{ library: '../bad' }, null] },
      { type: 'tool-other', state: 'output-available', output: { html: '<iframe src="https://other.example">' } },
    ];
    chat.messages = [{ id: 'a', role: 'assistant', parts }];
    const view = render(<Ask />);
    expect(view.container.querySelector('iframe, meter, article')).toBeNull();
    expect(screen.getByText(/without a written answer/)).toBeVisible();
  });

  it('offers a Stop control only while a response is streaming', () => {
    const { rerender } = render(<Ask />);
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();

    chat.status = 'streaming';
    rerender(<Ask />);
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
  });

  it('does not send while a response is in flight', async () => {
    chat.status = 'streaming';
    render(<Ask />);
    const field = screen.getByRole('textbox');
    await userEvent.type(field, 'Another question{Enter}');
    expect(field).toHaveValue('Another question');
    expect(chat.sendMessage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(chat.stop).toHaveBeenCalledOnce();
  });
});

describe('messageSources', () => {
  const hit = {
    name: 'Sign',
    kind: 'func',
    library: 'jwt',
    package: 'goported.com/jwt',
    url: '/lib/jwt',
  };

  it('collects the completed searchSymbols results', () => {
    expect(
      messageSources([{ type: 'tool-searchSymbols', state: 'output-available', output: [hit] }]),
    ).toEqual([hit]);
  });

  it('ignores parts that are still running or are a different tool', () => {
    expect(
      messageSources([
        { type: 'tool-searchSymbols', state: 'input-available', output: [hit] },
        { type: 'tool-searchPastAnswers', state: 'output-available', output: [hit] },
        { type: 'text' },
      ]),
    ).toEqual([]);
  });

  it('prioritizes exact declaration results across repeated searches with the same query', () => {
    const input = { query: 'Listen' };
    const result = { type: 'tool-searchSymbols', state: 'output-available', input };
    const listen = { ...hit, name: 'Application.Listen', url: '/lib/express' };
    expect(messageSources([
      { ...result, output: [hit] }, { ...result, output: [listen] },
    ])).toEqual([listen]);
    expect(messageSources([
      { ...result, input: { query: 'Sign' }, output: [hit] }, { ...result, output: [listen] },
    ])).toEqual([hit, listen]);
  });

  it('dedupes by url', () => {
    expect(
      messageSources([
        { type: 'tool-searchSymbols', state: 'output-available', output: [hit, { ...hit }] },
      ]),
    ).toHaveLength(1);
  });

  it('drops malformed records rather than rendering junk', () => {
    // The tool output crosses a network boundary, so its shape is not typed at
    // runtime: anything missing a url/name/kind/library must be skipped.
    expect(
      messageSources([
        {
          type: 'tool-searchSymbols',
          state: 'output-available',
          output: [null, 'nope', { url: '' }, { url: '/x' }, hit],
        },
      ]),
    ).toEqual([hit]);
  });

  it('tolerates a non-array output', () => {
    expect(
      messageSources([{ type: 'tool-searchSymbols', state: 'output-available', output: 'oops' }]),
    ).toEqual([]);
  });
});
