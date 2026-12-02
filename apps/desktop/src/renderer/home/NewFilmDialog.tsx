// New film dialog (DL-97 (3), A-99): `Dialog` + k-field / k-input / k-sel / k-chip tiles. Labels are a renderer copy of the
// ids in `packages/core/src/film/presets.ts` (core is not imported into the renderer).
import { useState } from 'react';
import type { FilmBrief } from '@kine/schema';
import { Button, Input, TextArea } from '../ui';
import { Dialog } from '../sheets/Dialog';
import styles from './NewFilmDialog.module.css';

type FilmType = FilmBrief['type'];
type VisualStyle = FilmBrief['style'];
type Tone = FilmBrief['tone'][number];

export const TYPE_OPTIONS: ReadonlyArray<{ id: FilmType; label: string; tones: readonly Tone[] }> = [
  { id: 'drama', label: 'Drama', tones: ['warm'] },
  { id: 'romance', label: 'Romance', tones: ['warm', 'hopeful'] },
  { id: 'comedy', label: 'Comedy', tones: ['playful'] },
  { id: 'action_thriller', label: 'Action / Thriller', tones: ['tense'] },
  { id: 'horror', label: 'Horror', tones: ['dark', 'tense'] },
  { id: 'scifi_fantasy', label: 'Sci-fi / Fantasy', tones: ['epic'] },
  { id: 'mystery_crime', label: 'Mystery / Crime', tones: ['tense', 'dark'] },
  { id: 'documentary', label: 'Documentary', tones: ['calm'] },
  { id: 'commercial_ad', label: 'Commercial / Ad', tones: ['hopeful'] },
  { id: 'music_video', label: 'Music video', tones: ['quirky'] },
  { id: 'other', label: 'Other…', tones: [] },
];

export const STYLE_OPTIONS: ReadonlyArray<{ id: VisualStyle; label: string }> = [
  { id: 'cinematic_realism', label: 'Cinematic realism' },
  { id: 'documentary_natural', label: 'Documentary / natural' },
  { id: 'animation_3d', label: '3D animation' },
  { id: 'anime', label: 'Anime' },
  { id: 'cartoon_2d', label: '2D cartoon' },
  { id: 'stop_motion', label: 'Stop-motion / clay' },
  { id: 'illustrated', label: 'Illustrated / painterly' },
  { id: 'noir', label: 'Film noir' },
  { id: 'vintage_film', label: 'Vintage film' },
  { id: 'graphic_novel', label: 'Comic / graphic novel' },
  { id: 'custom', label: 'Custom…' },
];

const TONE_OPTIONS: readonly Tone[] = ['warm', 'tense', 'playful', 'dark', 'hopeful', 'epic', 'calm', 'quirky'];
const RATIOS: readonly FilmBrief['aspectRatio'][] = ['16:9', '9:16', '1:1', '2.39:1'];
const LENGTHS: ReadonlyArray<{ id: FilmBrief['length']; label: string }> = [
  { id: 'short', label: 'Short' },
  { id: 'medium', label: 'Medium' },
  { id: 'long', label: 'Long' },
];

export interface NewFilmValues {
  name: string;
  brief: FilmBrief;
  defaultVideoModel?: string;
}

export interface NewFilmDialogProps {
  videoModels: ReadonlyArray<{ id: string; name: string }>;
  onCreate?(values: NewFilmValues): void;
  onClose(): void;
  /** Edit mode (S17-T05): the form is prefilled from the stored brief (null = empty), has no name or video model, and saves the brief. */
  edit?: { brief: FilmBrief | null };
  onSave?(brief: FilmBrief): void;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function NewFilmDialog({ videoModels, onCreate, onClose, edit, onSave }: NewFilmDialogProps) {
  const init = edit?.brief ?? null;
  const [name, setName] = useState('');
  const [description, setDescription] = useState(init?.description ?? '');
  const [type, setType] = useState<FilmType | null>(init?.type ?? null);
  const [typeOther, setTypeOther] = useState(init?.typeOther ?? '');
  const [style, setStyle] = useState<VisualStyle | null>(init?.style ?? null);
  const [styleCustom, setStyleCustom] = useState(init?.styleCustom ?? '');
  const [more, setMore] = useState(false);
  const [ratio, setRatio] = useState<FilmBrief['aspectRatio']>(init?.aspectRatio ?? '16:9');
  const [tone, setTone] = useState<Tone[] | null>(init === null ? null : [...init.tone]);
  const [length, setLength] = useState<FilmBrief['length']>(init?.length ?? 'short');
  const [model, setModel] = useState('');

  const tones: readonly Tone[] = tone ?? TYPE_OPTIONS.find((t) => t.id === type)?.tones ?? [];
  const ready =
    (edit !== undefined || name.trim() !== '') &&
    type !== null &&
    style !== null &&
    (type !== 'other' || typeOther.trim() !== '') &&
    (style !== 'custom' || styleCustom.trim() !== '');

  const toggleTone = (t: Tone): void => {
    if (tones.includes(t)) setTone(tones.filter((x) => x !== t));
    else if (tones.length < 3) setTone([...tones, t]);
  };

  const submit = (): void => {
    if (!ready || type === null || style === null) return;
    const desc = description.trim();
    const brief: FilmBrief = {
      ...(desc !== '' ? { description: desc } : {}),
      type,
      ...(type === 'other' ? { typeOther: typeOther.trim() } : {}),
      style,
      ...(style === 'custom' ? { styleCustom: styleCustom.trim() } : {}),
      aspectRatio: ratio,
      tone: [...tones],
      length,
    };
    if (edit !== undefined) {
      onSave?.(brief);
      return;
    }
    onCreate?.({ name: name.trim(), brief, ...(model !== '' ? { defaultVideoModel: model } : {}) });
  };

  return (
    <Dialog title={edit === undefined ? 'New film' : 'Edit brief'} onClose={onClose} width={640}>
      <form
        className={styles['form']}
        data-testid="new-film-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {edit === undefined ? (
        <div className="k-field">
          <label className="k-field__label" htmlFor="new-film-name">
            Film name
          </label>
          <Input id="new-film-name" placeholder="Film name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        ) : null}
        <div className="k-field">
          <label className="k-field__label" htmlFor="new-film-description">
            Description (optional)
          </label>
          <TextArea
            id="new-film-description"
            placeholder="What is it about? Who is it for?"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="k-field" role="group" aria-label="Film type">
          <span className="k-field__label">Film type</span>
          <div className={styles['tiles']}>
            {TYPE_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={type === t.id ? `k-chip k-chip--selected ${styles['tile']}` : `k-chip ${styles['tile']}`}
                aria-pressed={type === t.id}
                data-type={t.id}
                onClick={() => {
                  setType(t.id);
                  setTone(null);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          {type === 'other' ? (
            <Input aria-label="Describe the film type" placeholder="Describe the film type" value={typeOther} onChange={(e) => setTypeOther(e.target.value)} />
          ) : null}
        </div>
        <div className="k-field" role="group" aria-label="Visual style">
          <span className="k-field__label">Visual style</span>
          <div className={styles['tiles']}>
            {STYLE_OPTIONS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                className={style === s.id ? `k-chip k-chip--selected ${styles['tile']}` : `k-chip ${styles['tile']}`}
                aria-pressed={style === s.id}
                data-style={s.id}
                onClick={() => setStyle(s.id)}
              >
                <span className={`${styles['swatch']} ${styles[`swatch${i}`] ?? ''}`} aria-hidden="true" />
                {s.label}
              </button>
            ))}
          </div>
          {style === 'custom' ? (
            <Input aria-label="Describe the visual style" placeholder="Describe the visual style" value={styleCustom} onChange={(e) => setStyleCustom(e.target.value)} />
          ) : null}
        </div>
        <div>
          <Button type="button" variant="ghost" aria-expanded={more} onClick={() => setMore(!more)}>
            More options
          </Button>
        </div>
        {more ? (
          <div className={styles['more']}>
            <div className="k-field" role="group" aria-label="Aspect ratio">
              <span className="k-field__label">Aspect ratio</span>
              <div className={styles['row']}>
                {RATIOS.map((r) => (
                  <button key={r} type="button" className={ratio === r ? 'k-chip k-chip--selected' : 'k-chip'} aria-pressed={ratio === r} onClick={() => setRatio(r)}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div className="k-field" role="group" aria-label="Tone">
              <span className="k-field__label">Tone</span>
              <div className={styles['row']}>
                {TONE_OPTIONS.map((t) => (
                  <button key={t} type="button" className={tones.includes(t) ? 'k-chip k-chip--selected' : 'k-chip'} aria-pressed={tones.includes(t)} onClick={() => toggleTone(t)}>
                    {cap(t)}
                  </button>
                ))}
              </div>
            </div>
            <div className="k-field" role="group" aria-label="Target length">
              <span className="k-field__label">Target length</span>
              <div className={styles['row']}>
                {LENGTHS.map((l) => (
                  <button key={l.id} type="button" className={length === l.id ? 'k-chip k-chip--selected' : 'k-chip'} aria-pressed={length === l.id} onClick={() => setLength(l.id)}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            {edit === undefined ? (
            <div className="k-field">
              <label className="k-field__label" htmlFor="new-film-video-model">
                Default video model
              </label>
              <select id="new-film-video-model" className="k-sel" value={model} onChange={(e) => setModel(e.target.value)}>
                <option value="">None</option>
                {videoModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            ) : null}
          </div>
        ) : null}
        <div className="k-dialog__actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!ready}>
            {edit === undefined ? 'Create film' : 'Save brief'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
