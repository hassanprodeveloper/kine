// New film dialog (DL-97 (3), A-99): `Dialog` + k-field / k-input / k-sel / k-chip tiles. Labels are a renderer copy of the
// ids in `packages/core/src/film/presets.ts` (core is not imported into the renderer).
import { useState } from 'react';
import { filmLengthFor, type FilmBrief, type VideoType } from '@kine/schema';
import { Button, Input, TextArea } from '../ui';
import { Dialog } from '../sheets/Dialog';
import { customFields, fieldsFor, fieldValue, PreferenceFields, touchedFields, type CustomRow } from './PreferenceFields';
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

/** The red asterisk after the label of a field that must be filled before Create film is enabled. */
function Required() {
  return (
    <span className={styles['required']} aria-hidden="true">
      {' *'}
    </span>
  );
}

/** One `director.profiles` entry: what the dialog needs of a video-type profile (V3-T07). */
export interface DialogProfile {
  id: string;
  label: string;
  inputs: Parameters<typeof fieldsFor>[0]['inputs'];
  defaultLengthSec: number | null;
  defaultAspectRatio: FilmBrief['aspectRatio'];
}

export interface NewFilmValues {
  name: string;
  brief: FilmBrief;
  defaultVideoModel?: string;
  videoType: VideoType;
  /** Touched common and profile fields only (plus `aspectRatio` when touched); the rest are stored as defaults. */
  preferences: Record<string, unknown>;
  /** The user's added fields, saved with `project.setPreferences` after create. */
  custom: Array<{ key: string; label: string; value: string }>;
}

/** The aspect ratio shown and sent: the user's, or the profile's default until the user touches it. */
export function effectiveRatio(profile: DialogProfile | undefined, touched: FilmBrief['aspectRatio'] | null): FilmBrief['aspectRatio'] {
  return touched ?? profile?.defaultAspectRatio ?? '16:9';
}

/** The Video type tile grid (DL-111 (1)): one tile per profile, the chosen one pressed. */
export function VideoTypeGrid({ profiles, value, onChange }: { profiles: readonly DialogProfile[]; value: string; onChange(id: VideoType): void }) {
  return (
    <div className="k-field" role="group" aria-label="Video type">
      <span className="k-field__label">Video type</span>
      <div className={styles['tiles']}>
        {profiles.map((p) => (
          <button
            key={p.id}
            type="button"
            className={value === p.id ? `k-chip k-chip--selected ${styles['tile']}` : `k-chip ${styles['tile']}`}
            aria-pressed={value === p.id}
            data-video-type={p.id}
            onClick={() => onChange(p.id as VideoType)}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface NewFilmDialogProps {
  videoModels: ReadonlyArray<{ id: string; name: string }>;
  /** `director.profiles` (V3-T07); the Video type section shows once they are loaded. Not used in edit mode. */
  profiles?: readonly DialogProfile[];
  onCreate?(values: NewFilmValues): void;
  onClose(): void;
  /** Edit mode (S17-T05): the form is prefilled from the stored brief (null = empty), has no name or video model, and saves the brief. */
  edit?: { brief: FilmBrief | null };
  onSave?(brief: FilmBrief): void;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function NewFilmDialog({ videoModels, profiles = [], onCreate, onClose, edit, onSave }: NewFilmDialogProps) {
  const init = edit?.brief ?? null;
  const [name, setName] = useState('');
  const [description, setDescription] = useState(init?.description ?? '');
  const [type, setType] = useState<FilmType | null>(init?.type ?? null);
  const [typeOther, setTypeOther] = useState(init?.typeOther ?? '');
  const [style, setStyle] = useState<VisualStyle | null>(init?.style ?? null);
  const [styleCustom, setStyleCustom] = useState(init?.styleCustom ?? '');
  const [more, setMore] = useState(false);
  const [videoType, setVideoType] = useState<VideoType>('custom');
  const [touched, setTouched] = useState<Record<string, unknown>>({});
  const [custom, setCustom] = useState<CustomRow[]>([]);
  const [ratioTouched, setRatioTouched] = useState<FilmBrief['aspectRatio'] | null>(null);
  const profile = profiles.find((p) => p.id === videoType);
  const ratio = edit !== undefined ? (init?.aspectRatio ?? '16:9') : effectiveRatio(profile, ratioTouched);
  const [editRatio, setEditRatio] = useState<FilmBrief['aspectRatio'] | null>(null);
  const shownRatio = editRatio ?? ratio;
  const setRatio = (r: FilmBrief['aspectRatio']): void => (edit !== undefined ? setEditRatio(r) : setRatioTouched(r));
  const inputs = profile === undefined ? [] : fieldsFor(profile);
  const lengthInput = inputs.find((i) => i.key === 'lengthSec');
  const lengthValue = lengthInput === undefined ? null : fieldValue(lengthInput, touched);
  const lengthSec = typeof lengthValue === 'number' ? lengthValue : null;
  const touch = (key: string, value: unknown): void =>
    setTouched((t) => {
      const next = { ...t };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });
  const [tone, setTone] = useState<Tone[] | null>(init === null ? null : [...init.tone]);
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
      aspectRatio: shownRatio,
      tone: [...tones],
      // The coarse length follows the exact one; an edit keeps the stored value (the exact length is not edited here).
      length: edit !== undefined && init !== null ? init.length : filmLengthFor(lengthSec),
    };
    if (edit !== undefined) {
      onSave?.(brief);
      return;
    }
    const preferences = { ...touchedFields(inputs, touched), ...(ratioTouched !== null ? { aspectRatio: ratioTouched } : {}) };
    onCreate?.({
      name: name.trim(),
      brief,
      ...(model !== '' ? { defaultVideoModel: model } : {}),
      videoType,
      preferences,
      custom: customFields(custom, [...inputs.map((i) => i.key), 'aspectRatio']),
    });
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
            <Required />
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
        {edit === undefined && profiles.length > 0 ? <VideoTypeGrid profiles={profiles} value={videoType} onChange={setVideoType} /> : null}
        {edit === undefined && profile !== undefined ? <PreferenceFields inputs={inputs} touched={touched} onTouch={touch} custom={custom} onCustom={setCustom} /> : null}
        <div className="k-field" role="group" aria-label="Film type">
          <span className="k-field__label">
            Film type
            <Required />
          </span>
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
          <span className="k-field__label">
            Visual style
            <Required />
          </span>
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
                  <button key={r} type="button" className={shownRatio === r ? 'k-chip k-chip--selected' : 'k-chip'} aria-pressed={shownRatio === r} onClick={() => setRatio(r)}>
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
