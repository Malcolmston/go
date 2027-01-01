import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { ExampleProject } from '../../../src/components/ExampleProject';
describe('ExampleProject', () => {
  it('shows real project files, including pinned dependency files, and a local run command', async () => {
    render(<ExampleProject example={{ library:'express',path:'examples/express/main.go',code:'package main\nfunc main() {}',goMod:'module example\ngo 1.25.2',goSum:'example v1.0.0 h1:checksum',readme:'A runnable example' }}/>);
    const project=screen.getByRole('region',{name:'Runnable example project'});
    expect(project.querySelector('.portal-example-code pre')).toHaveTextContent('package main');
    await userEvent.click(within(project).getByRole('button',{name:'go.mod'}));
    expect(project.querySelector('.portal-example-code pre')).toHaveTextContent('module example');
    await userEvent.click(within(project).getByRole('button',{name:'go.sum'}));
    expect(project.querySelector('.portal-example-code pre')).toHaveTextContent('h1:checksum');
    expect(project.querySelector('.lib-section pre')).toHaveTextContent('GOWORK=off go run');
    expect(within(project).getByRole('link',{name:'View source'})).toHaveAttribute('href','https://github.com/Malcolmston/go/tree/main/examples/express');
  });
  it('keeps nested supporting files accessible and offers the complete project ZIP', async () => {
    const sql = 'CREATE TABLE tags(id INT);';
    render(<ExampleProject example={{
      library: 'migrate', path: 'examples/migrate/main.go', code: 'package main', readme: '',
      files: [{ name: 'migrations/create.up.sql', content: sql }],
    }} />);
    const link = screen.getByRole('link', { name: 'Download project' });
    expect(link).toHaveAttribute('href', '/example-projects/migrate.zip');
    expect(link).toHaveAttribute('download', 'migrate.zip');
    await userEvent.click(screen.getByRole('button', { name: 'migrations/create.up.sql' }));
    const input = await screen.findByLabelText(/Edit migrations\/create\.up\.sql/);
    const ace = await import('ace-builds');
    const editor = ace.edit(input.closest<HTMLElement>('.ace_editor')!);
    expect(editor.getValue()).toBe(sql);
  });

  it('does not offer a truncated source as a complete download', () => {
    render(<ExampleProject example={{ library:'express',path:'examples/express/main.go',code:'package main',codeTruncated:true,readme:'' }}/>);
    expect(screen.getByRole('button',{name:'Download'})).toBeDisabled();
    expect(screen.getByText(/preview is shortened/i)).toBeInTheDocument();
  });
});
