import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilmRowMenu, RenameField, Sidebar, TrashConfirm } from './Sidebar';

describe('film row menu (PL-58)', () => {
  it('shows Rename film, Export film folder… and Move film to trash, not Locate on a film that is present', () => {
    const html = renderToStaticMarkup(<FilmRowMenu name="A" onRename={() => undefined} onExportFolder={() => undefined} onTrash={() => undefined} />);
    expect(html).toContain('Rename film');
    expect(html).toContain('Export film folder…');
    expect(html).toContain('Move film to trash');
    expect(html).not.toContain('Locate');
  });
  it('hides an action that has no handler', () => {
    const html = renderToStaticMarkup(<FilmRowMenu name="A" onRename={() => undefined} />);
    expect(html).not.toContain('Move film to trash');
    expect(renderToStaticMarkup(<FilmRowMenu name="A" onRename={() => undefined} />)).not.toContain('Export film folder');
    expect(renderToStaticMarkup(<FilmRowMenu name="A" />)).toBe('');
  });
  it('rename is an inline field and trash asks for confirmation', () => {
    expect(renderToStaticMarkup(<RenameField name="Old" onSave={() => undefined} onCancel={() => undefined} />)).toContain('value="Old"');
    const confirm = renderToStaticMarkup(<TrashConfirm name="Old" onConfirm={() => undefined} onCancel={() => undefined} />);
    expect(confirm).toContain('Move to trash');
    expect(confirm).toContain('Cancel');
  });
});

describe('import and locate (DL-96)', () => {
  it('the menu offers Locate… when a handler is given', () => {
    expect(renderToStaticMarkup(<FilmRowMenu name="A" onLocate={() => undefined} />)).toContain('Locate…');
  });
  it('Import film is enabled with a handler; a missing film shows its badge', () => {
    const html = renderToStaticMarkup(
      <Sidebar active="home" projects={[{ id: 'a', name: 'Gone', meta: '10%', missing: true }, { id: 'b', name: 'Here', meta: '20%' }]} onOpenProject={() => undefined} onImportProject={() => undefined} />,
    );
    expect(html).toMatch(/aria-label="Import film"(?![^>]*disabled)/);
    expect(html).toContain('Missing');
    expect(html).not.toContain('10%');
    expect(html).toContain('20%');
  });
});

describe('sidebar +', () => {
  it('New film is enabled when a handler is given', () => {
    const on = renderToStaticMarkup(<Sidebar active="providers" projects={[]} onOpenProject={() => undefined} onNewProject={() => undefined} />);
    expect(on).toMatch(/aria-label="New film"(?![^>]*disabled)/);
  });
});
