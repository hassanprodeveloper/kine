// @vitest-environment jsdom
// U1-T02: the sidebar on the kit, selected by role and accessible name.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilmRowMenu, RenameField, Sidebar, TrashConfirm } from './Sidebar';

afterEach(cleanup);
const noop = (): void => undefined;
const night = { id: 'a', name: 'Night', meta: null, pausedReason: 'quota' };

describe('film row menu (PL-58)', () => {
  it('shows Rename film, Export film folder… and Move film to trash, not Locate on a film that is present', () => {
    render(<FilmRowMenu name="A" onRename={noop} onExportFolder={noop} onTrash={noop} />);
    const menu = screen.getByRole('menu', { name: 'A actions' });
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Rename film', 'Export film folder…', 'Move film to trash']);
  });
  it('hides an action that has no handler, and renders nothing with none', () => {
    const { container } = render(<FilmRowMenu name="A" />);
    expect(container.innerHTML).toBe('');
    cleanup();
    render(<FilmRowMenu name="A" onRename={noop} />);
    expect(screen.queryByRole('menuitem', { name: 'Move film to trash' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Export film folder/ })).toBeNull();
  });
  it('offers Locate… and Resume only with their handlers', () => {
    render(<FilmRowMenu name="A" onLocate={noop} onResume={noop} />);
    expect(screen.getByRole('menuitem', { name: 'Locate…' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Resume' })).toBeTruthy();
  });
});

describe('rename and trash confirm', () => {
  it('rename is a field named Film name holding the old name; Enter saves the trimmed value, Escape cancels', async () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(<RenameField name="Old" onSave={onSave} onCancel={onCancel} />);
    const field = screen.getByRole('textbox', { name: 'Film name' });
    expect((field as HTMLInputElement).value).toBe('Old');
    await user.clear(field);
    await user.type(field, '  New  {Enter}');
    expect(onSave).toHaveBeenCalledWith('New');
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it('trash confirm is an alertdialog with Cancel and Move to trash', async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(<TrashConfirm name="Old" onConfirm={onConfirm} onCancel={onCancel} />);
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText('Move “Old” to the trash?')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.click(within(dialog).getByRole('button', { name: 'Move to trash' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('row actions button', () => {
  it('a visible actions button opens the menu with Move film to trash', async () => {
    const user = userEvent.setup();
    render(<Sidebar active="home" projects={[{ id: 'a', name: 'Night', meta: null }]} onOpenProject={noop} onTrashProject={noop} />);
    await user.click(screen.getByRole('button', { name: 'Actions for Night' }));
    expect(screen.getByRole('menuitem', { name: 'Move film to trash' })).toBeTruthy();
  });
});

describe('import, locate and +', () => {
  it('Import film is not shown; a missing film shows its badge instead of its meta', () => {
    render(
      <Sidebar active="home" projects={[{ id: 'a', name: 'Gone', meta: '10%', missing: true }, { id: 'b', name: 'Here', meta: '20%' }]} onOpenProject={noop} onImportProject={noop} />,
    );
    expect(screen.queryByRole('button', { name: 'Import film' })).toBeNull();
    expect((screen.getByRole('button', { name: 'New film' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Missing')).toBeTruthy();
    expect(screen.queryByText('10%')).toBeNull();
    expect(screen.getByText('20%')).toBeTruthy();
  });
  it('the + beside Films calls onNewProject', async () => {
    const onNew = vi.fn();
    render(<Sidebar active="providers" projects={[]} onOpenProject={noop} onNewProject={onNew} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'New film' }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});

describe('destinations', () => {
  it('marks the active one selected and calls onDestination on a click', async () => {
    const onDestination = vi.fn();
    render(<Sidebar active="home" projects={[]} onOpenProject={noop} onDestination={onDestination} />);
    const list = screen.getByRole('listbox', { name: 'Destinations' });
    expect(within(list).getByRole('option', { name: 'Home' }).getAttribute('aria-selected')).toBe('true');
    await userEvent.setup().click(within(list).getByRole('option', { name: 'Skills' }));
    expect(onDestination).toHaveBeenCalledWith('skills');
  });
  it('arrow keys and type-ahead move focus, Enter opens the focused destination', async () => {
    const onDestination = vi.fn();
    const user = userEvent.setup();
    render(<Sidebar active="home" projects={[]} onOpenProject={noop} onDestination={onDestination} />);
    screen.getByRole('option', { name: 'Home' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('option', { name: 'Skills' }));
    await user.keyboard('p');
    expect(document.activeElement).toBe(screen.getByRole('option', { name: 'Providers' }));
    await user.keyboard('{Enter}');
    expect(onDestination).toHaveBeenCalledWith('providers');
  });
});

describe('paused films and Resume (V17-T15)', () => {
  it('a paused row shows "Paused: <reason>"; a running one does not', () => {
    render(<Sidebar active="home" projects={[night, { id: 'b', name: 'Day', meta: null, pausedReason: null }]} onOpenProject={noop} onResumeProject={noop} />);
    expect(screen.getAllByText(/Paused:/)).toHaveLength(1);
    expect(screen.getByText('Paused: quota')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resume Night' })).toBeTruthy();
  });
  it('the row Resume button calls onResumeProject once with the film id and does not open the film', async () => {
    const onResume = vi.fn();
    const onOpen = vi.fn();
    render(<Sidebar active="home" projects={[night]} onOpenProject={onOpen} onResumeProject={onResume} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Resume Night' }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(onResume).toHaveBeenCalledWith('a');
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('row actions (A-O1)', () => {
  it('a click on a film row opens it', async () => {
    const onOpen = vi.fn();
    render(<Sidebar active="home" projects={[{ id: 'a', name: 'Night', meta: null }]} onOpenProject={onOpen} />);
    await userEvent.setup().click(screen.getByRole('row', { name: /Night/ }));
    expect(onOpen).toHaveBeenCalledWith('a');
  });
  it('right-click opens the row menu; Rename saves the trimmed name through onRenameProject', async () => {
    const onRename = vi.fn();
    const user = userEvent.setup();
    render(<Sidebar active="home" projects={[{ id: 'a', name: 'Night', meta: null }]} onOpenProject={noop} onRenameProject={onRename} />);
    await user.pointer({ keys: '[MouseRight]', target: screen.getByRole('row', { name: /Night/ }) });
    await user.click(await screen.findByRole('menuitem', { name: 'Rename film' }));
    const field = await screen.findByRole('textbox', { name: 'Film name' });
    await user.type(field, ' x{Enter}');
    expect(onRename).toHaveBeenCalledWith('a', 'Night x');
  });
  it('Move to trash calls onTrashProject only after the confirm', async () => {
    const onTrash = vi.fn();
    const user = userEvent.setup();
    render(<Sidebar active="home" projects={[{ id: 'a', name: 'Night', meta: null }]} onOpenProject={noop} onTrashProject={onTrash} />);
    await user.pointer({ keys: '[MouseRight]', target: screen.getByRole('row', { name: /Night/ }) });
    await user.click(await screen.findByRole('menuitem', { name: 'Move film to trash' }));
    expect(onTrash).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Move to trash' }));
    expect(onTrash).toHaveBeenCalledWith('a');
  });
  it('Shift+F10 on a focused row opens its menu', async () => {
    const user = userEvent.setup();
    render(<Sidebar active="home" projects={[{ id: 'a', name: 'Night', meta: null }]} onOpenProject={noop} onTrashProject={noop} />);
    screen.getByRole('row', { name: /Night/ }).focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    expect(await screen.findByRole('menu', { name: 'Night actions' })).toBeTruthy();
  });
});
