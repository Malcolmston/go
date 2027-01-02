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
    expect(screen.getByRole('button', { expanded: true })).toHaveTextContent(run.nodes[0].detail);
    fireEvent.click(button('Next stage'));
    expect(screen.getByRole('status')).toHaveTextContent(run.nodes[1].label);
    fireEvent.click(screen.getByText('View pipeline JSON'));
    const source = screen.getByLabelText('Pipeline JSON');
    expect(source).toBeVisible();
    expect(JSON.parse(source.textContent!)).toEqual(run);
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
