import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
const { mockSearch } = vi.hoisted(() => ({ mockSearch: vi.fn() }));
vi.mock('../../../src/api/graph', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/api/graph')>(),
  search: mockSearch,
}));

const { Ask, messageSources } = await import('../../../src/components/Ask');

describe('Ask', () => {
  beforeEach(() => {
    chat.messages = [];
    chat.status = 'ready';
    chat.error = undefined;
    chat.sendMessage.mockClear();
    chat.regenerate.mockClear();
    chat.stop.mockClear();
    chat.clearError.mockClear();
    mockSearch.mockReset().mockResolvedValue({ backend: 'memory', hits: [{
      id: 'express-listen', name: 'Listen', kind: 'func', library: 'express',
      packageImportPath: 'goported.com/express', signature: 'func Listen(addr string) error',
      doc: 'Start the server.', anchor: 'sym-Listen', score: 1,
    }] });
  });

  it('shows one composer and no AI-mode tabs, and sends documentation requests through Claude', async () => {
    const user = userEvent.setup();
    render(<Ask />);
    expect(screen.queryByRole('navigation', { name: 'Ask tools' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Search docs' })).toBeNull();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByText('Claude Sonnet 5.6')).toBeVisible();
    await user.type(screen.getByRole('textbox'), 'Find the Listen API in Express{Enter}');
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: 'Find the Listen API in Express' });
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it('routes security, library discovery, graph and navigation requests into the same AI conversation', async () => {
    const user = userEvent.setup();
    render(<Ask />);
    for (const text of ['Show security issues for Express', 'Go to releases', 'Find libraries for JWT', 'How are Express and Morgan connected?']) {
      await user.type(screen.getByRole('textbox'), text + '{Enter}');
      expect(chat.sendMessage).toHaveBeenLastCalledWith({ text });
    }
    expect(chat.sendMessage).toHaveBeenCalledTimes(4);
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it('uses the same composer for an inline API lookup when Claude is disabled', async () => {
    const user = userEvent.setup();
    render(<Ask aiEnabled={false} />);
    expect(screen.queryByRole('navigation', { name: 'Ask tools' })).toBeNull();
    expect(screen.getByText('API index')).toBeVisible();
    await user.type(screen.getByRole('textbox'), 'Listen{Enter}');
    expect(await screen.findByRole('link', { name: 'Listen' })).toHaveAttribute(
      'href', '/lib/express#doc/goported.com%2Fexpress/sym-Listen',
    );
    expect(screen.getByRole('log')).toHaveTextContent('Documentation results');
    expect(mockSearch).toHaveBeenCalledWith('Listen', 12, undefined);
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it('links a returned package connection to Explore without switching tools', () => {
    chat.messages = [{ id: 'a', role: 'assistant', parts: [
      { type: 'text', text: 'There is a connection.' },
      { type: 'tool-getConnections', state: 'output-available', output: { found: true, package: 'goported.com/express' } },
    ] }];
    render(<Ask />);
    expect(screen.getByRole('link', { name: /Inspect express/ })).toHaveAttribute('href', '/explore?package=goported.com%2Fexpress');
  });

  it('offers a direct lookup in the conversation after an AI error', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Ask />);
    await user.type(screen.getByRole('textbox'), 'Listen{Enter}');
    chat.error = new Error('provider unavailable');
    rerender(<Ask />);
    await user.click(screen.getByRole('button', { name: 'Look up documentation' }));
    expect(await screen.findByRole('link', { name: 'Listen' })).toBeVisible();
    expect(chat.sendMessage).toHaveBeenCalledTimes(1);
    expect(mockSearch).toHaveBeenCalledWith('Listen', 12, undefined);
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
    await user.click(screen.getByRole('button', { name: /Edit question: .*cheerio/ }));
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

  it('sends a suggestion when one is clicked', async () => {
    render(<Ask />);
    await userEvent.click(screen.getByRole('button', { name: 'How do I sign a JWT?' }));
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: 'How do I sign a JWT?' });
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
    // The composer is disabled, and even a suggestion click is a no-op.
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeVisible();
    await userEvent.type(screen.getByRole('textbox'), 'Second question{Enter}');
    expect(chat.sendMessage).not.toHaveBeenCalled();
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
