import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { diffSubject, SubjectFieldsForm, toFieldsDraft } from './SubjectFieldsForm';

const noop = () => Promise.resolve(true);
const form = (kind: string): string => renderToStaticMarkup(<SubjectFieldsForm kind={kind} name="A" fields={{}} busy={false} error={null} onSave={noop} />);
const labels = (html: string): string[] => [...html.matchAll(/<label[^>]*>([^<]+)<\/label>/g)].map((m) => m[1]!);

describe('SubjectFieldsForm design card (V4-T07)', () => {
  it('renders the kind\'s design fields: six, four, four', () => {
    const c = form('character');
    expect(c).toContain('Design card');
    expect(labels(c).slice(-6)).toEqual(['Face', 'Hair', 'Build', 'Costume', 'Palette', 'Marks']);
    expect(labels(form('prop')).slice(-4)).toEqual(['Shape', 'Material', 'Palette', 'Marks']);
    expect(labels(form('location')).slice(-4)).toEqual(['Layout', 'Era', 'Palette', 'Marks']);
  });

  it('editing Hair sends only { fields: { hair } }', () => {
    const stored = { name: 'A', fields: { hair: { value: 'short' }, face: { value: 'round' } } };
    const draft = { name: 'A', fields: { ...toFieldsDraft(stored.fields), hair: 'long' } };
    expect(diffSubject(stored, draft)).toEqual({ fields: { hair: 'long' } });
  });
});
