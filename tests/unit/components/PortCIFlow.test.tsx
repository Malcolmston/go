import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PortCIFlow } from '../../../app/git/PortCIFlow';
import { planModel, runModel } from '../../../services/shared/portci-model.mjs';

const run = runModel({ repo: 'express', sha: 'a'.repeat(40), version: 'v1.0.0', label: 'Verified', dry: true });
const plan = planModel({
  name: 'Release checks', go: '1.25.2',
  stages: [{ id: 'validate', timeout: 25, steps: ['git.checkout', 'go.verify', 'go.build', 'go.test'] }],
}, 'uuid');

const button = (name: string) => screen.getByRole('button', { name });
const board = () => screen.getByRole('group', { name: /pipeline/i });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('PortCI flow', () => {
  it('keeps the replay for equal data and removes its timers and observers on replacement and unmount', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect = disconnect; });
    const view = render(<PortCIFlow model={run} />);
    const first = board();
    fireEvent.click(button('Replay'));
    expect(vi.getTimerCount()).toBe(1);
    view.rerender(<PortCIFlow model={{ ...run }} />);
    expect(board()).toBe(first);
    expect(button('Pause')).toBeVisible();
    expect(disconnect).not.toHaveBeenCalled();

    view.rerender(<PortCIFlow model={plan} />);
    expect(first).not.toBeInTheDocument();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(screen.queryByRole('button', { name: 'Replay' })).toBeNull();
    fireEvent.click(button('Preview plan'));
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(disconnect).toHaveBeenCalledTimes(2);
  });

  it('synchronizes playback, keyboard selection, stage details and the JSON model', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    render(<PortCIFlow model={run} />);
    const stages = within(board()).getAllByRole('button');
    expect(stages).toHaveLength(run.nodes.length);
    fireEvent.click(button('Replay'));
    expect(stages[0]).toHaveAttribute('aria-pressed', 'true');
    vi.advanceTimersToNextTimer();
    expect(stages[1]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('Pause'));
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.click(button('Resume'));
    vi.runAllTimers();
    expect(stages.at(-1)).toHaveAttribute('aria-pressed', 'true');
    expect(button('Replay')).toBeVisible();

    fireEvent.keyDown(stages[0], { key: 'Enter' });
    expect(screen.getByRole('button', { expanded: true })).toHaveTextContent(run.nodes[0].label);
    expect(screen.getByRole('region', { name: 'Git tag details' })).toHaveTextContent(run.nodes[0].detail);
    fireEvent.click(button('Next stage'));
    expect(screen.getByRole('status')).toHaveTextContent(run.nodes[1].label);
    fireEvent.click(screen.getByText('View pipeline JSON'));
    const source = screen.getByLabelText('Pipeline JSON');
    expect(source).toBeVisible();
    expect(JSON.parse(source.textContent!)).toEqual(run);
  });

  it('inspects captured commands, durations, exit codes and text logs without interpreting markup', () => {
    const model = { ...run, nodes: run.nodes.map(node => node.id !== 'validate' ? node : {
      ...node, status: 'failed' as const, durationMs: 65720, error: 'A check failed',
      trace: [
        { label: 'go.verify', command: 'go mod verify', status: 'done' as const, exitCode: 0, durationMs: 0, log: '' },
        { label: 'go.test', command: 'go test -count=1 ./...', status: 'failed' as const, exitCode: 1,
          durationMs: 3150, log: '<img src=x>\nFAIL', truncated: true, error: 'TestHandler failed' },
      ],
    }) };
    render(<PortCIFlow model={model} />);
    const node = within(board()).getByRole('button', { name: /^Validation,/ });
    fireEvent.click(node);
    const panel = screen.getByRole('region', { name: 'Validation details' });
    expect(node).toHaveAttribute('aria-controls', panel.id);
    expect(panel).toHaveTextContent('Elapsed 1 min 5.72 s');
    expect(panel).toHaveTextContent('A check failed');
    expect(panel).toHaveTextContent('go mod verify');
    expect(panel).toHaveTextContent('Exit 0 · 0 ms');
    expect(panel).toHaveTextContent('No output');
    expect(panel).toHaveTextContent('go test -count=1 ./...');
    expect(panel).toHaveTextContent('Exit 1 · 3.15 s');
    expect(panel).toHaveTextContent('TestHandler failed');
    expect(panel).toHaveTextContent('Log truncated');
    const output = within(panel).getByLabelText('go.test log');
    expect(output).toBeVisible();
    expect(output.textContent).toBe('<img src=x>\nFAIL');
    expect(panel.querySelector('img')).toBeNull();
    fireEvent.click(button('Close stage details'));
    expect(panel).not.toBeVisible();
    expect(node).toHaveFocus();
  });

  it('shows historical failures, skipped stages and input facts without inventing execution records', () => {
    const failed = runModel({ repo: 'uuid', version: 'v0.1.0', sha: 'b'.repeat(40),
      state: 'failed', dry: true, error: 'Tag checkout failed' });
    render(<PortCIFlow model={failed} />);
    const row = screen.getByRole('button', { name: /4 Validation/ });
    fireEvent.click(row);
    const panel = screen.getByRole('region', { name: 'Validation details' });
    expect(row.nextElementSibling).toBe(panel);
    expect(panel).toHaveTextContent('Tag checkout failed');
    expect(panel).toHaveTextContent('Command logs and timing are unavailable');
    fireEvent.click(screen.getByRole('button', { name: /6 Owner approval/ }));
    expect(panel).toHaveTextContent(/skipped/i);
    expect(panel).not.toHaveTextContent('Tag checkout failed');
    fireEvent.keyDown(within(board()).getAllByRole('button')[0], { key: ' ' });
    expect(panel).toHaveTextContent('Git tag');
    expect(panel).not.toHaveTextContent(/command|output|timing/i);
    expect(panel.querySelector('pre, code')).toBeNull();
  });

  it('shows planned steps without results and never scrolls during automatic playback', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const model = { ...plan, nodes: plan.nodes.map(node => node.id !== 'stage-validate' ? node : {
      ...node, commands: ['go mod verify', 'go build ./...'],
    }) };
    render(<PortCIFlow model={model} />);
    const stage = within(board()).getAllByRole('button').at(-1)!;
    const inspector = document.getElementById(stage.getAttribute('aria-controls')!)!;
    const scroll = vi.fn();
    inspector.scrollIntoView = scroll;
    fireEvent.click(button('Preview plan'));
    vi.runAllTimers();
    expect(scroll).not.toHaveBeenCalled();
    expect(inspector).not.toBeVisible();
    fireEvent.click(stage);
    expect(inspector).toHaveTextContent('Planned steps');
    expect(inspector).toHaveTextContent('go build ./...');
    expect(inspector).not.toHaveTextContent(/Exit|Elapsed|Log unavailable/);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('pans and zooms the vector canvas and restores the original layout and selection', () => {
    render(<PortCIFlow model={plan} />);
    const canvas = board();
    const transform = () => canvas.querySelector('g')?.getAttribute('transform');
    const start = transform();
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    const panned = transform();
    expect(panned).not.toEqual(start);
    fireEvent.click(button('Zoom in'));
    expect(transform()).not.toEqual(panned);
    fireEvent.click(button('Next stage'));
    fireEvent.click(button('Reset view and stages'));
    expect(transform()).toEqual(start);
    expect(within(canvas).queryByRole('button', { pressed: true })).toBeNull();
  });
});

it('loads only the selected trace and aborts pending reads on navigation', async () => {
  const id = 'eeeeeeee-bbbb-cccc-aaaa-000000000000';
  const load = vi.fn().mockResolvedValueOnce(Response.json({ id, model: run })).mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal('fetch', load);
  const view = render(<PortCIFlow model={{ ...run, traceId: id }} />);
  expect(await screen.findByRole('button', { name: 'Replay' })).toBeVisible();
  expect(load.mock.calls[0][0]).toBe('https://git.goported.com/ci/runs/' + id + '/trace');
  expect(load.mock.calls[0][1].credentials).toBe('omit');
  view.rerender(<PortCIFlow model={{ ...run, traceId: id.replace('000','333') }} />);
  const signal = load.mock.calls[1][1].signal;
  view.rerender(<PortCIFlow model={plan} />);
  expect(signal.aborted).toBe(true);
  expect(button('Preview plan')).toBeVisible();
});

it('preserves a usable summary when a trace is unavailable and retries the read', async () => {
  const id = 'eeeeeeee-bbbb-cccc-aaaa-000000000000';
  const load = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ id, model: run }));
  vi.stubGlobal('fetch', load);
  render(<PortCIFlow model={{ ...run, traceId: id }} />);
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(button('Replay')).toBeVisible();
  fireEvent.click(retry);
  expect(await screen.findByRole('button', { name: 'Replay' })).toBeVisible();
  expect(retry).not.toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});
