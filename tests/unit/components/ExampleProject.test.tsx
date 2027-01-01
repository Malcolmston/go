import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { ExampleProject } from '../../../src/components/ExampleProject';
describe('ExampleProject', () => {
  it('shows real project files, including pinned dependency files, and a local run command', async () => {
    render(<ExampleProject example={{ library:'express',path:'examples/express/main.go',code:'package main\nfunc main() {}',goMod:'module example\ngo 1.25.2',goSum:'example v1.0.0 h1:checksum',readme:'A runnable example' }}/>);
    const project=screen.getByRole('region',{name:'Runnable example project'});
    expect(within(project).getByText(/package main/)).toBeInTheDocument();
    await userEvent.click(within(project).getByRole('button',{name:'go.mod'}));
    expect(within(project).getByText(/module example/)).toBeInTheDocument();
    await userEvent.click(within(project).getByRole('button',{name:'go.sum'}));
    expect(within(project).getByText(/h1:checksum/)).toBeInTheDocument();
    expect(within(project).getByText(/GOWORK=off go run/)).toBeInTheDocument();
    expect(within(project).getByRole('link',{name:'View source'})).toHaveAttribute('href','https://github.com/Malcolmston/go/tree/main/examples/express');
  });
  it('does not offer a truncated source as a complete download', () => {
    render(<ExampleProject example={{ library:'express',path:'examples/express/main.go',code:'package main',codeTruncated:true,readme:'' }}/>);
    expect(screen.getByRole('button',{name:'Download'})).toBeDisabled();
    expect(screen.getByText(/preview is shortened/i)).toBeInTheDocument();
  });
});
