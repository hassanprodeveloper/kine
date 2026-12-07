// New film dialog (DL-97 (3), A-99): kit Modal, Dialog, Form and ToggleButtonGroup tiles. Labels are a renderer copy of the
// ids in `packages/core/src/film/presets.ts` (core is not imported into the renderer).
import { useState, type ReactNode } from 'react';
import { filmLengthFor, type BrainSettings, type FilmBrief, type VideoType } from '@kine/schema';
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  Disclosure,
  DisclosureHeader,
  DisclosurePanel,
  Form,
  Heading,
  Modal,
  Select,
  SelectItem,
  TextArea,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '../ui/kit';
import { customFields, fieldsFor, fieldValue, PreferenceFields, touchedFields, type CustomRow } from './PreferenceFields';
import { BrainRow } from '../nodes/BrainDialog';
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
  /** DL-134: only when the user changed the Brain; unchanged films keep the default. */
  brain?: BrainSettings;
  /** Touched common and profile fields only (plus `aspectRatio` when touched); the rest are stored as defaults. */
  preferences: Record<string, unknown>;
  /** The user's added fields, saved with `project.setPreferences` after create. */
  custom: Array<{ key: string; label: string; value: string }>;
}

/** The aspect ratio shown and sent: the user's, or the profile's default until the user touches it. */
export function effectiveRatio(profile: DialogProfile | undefined, touched: FilmBrief['aspectRatio'] | null): FilmBrief['aspectRatio'] {
  return touched ?? profile?.defaultAspectRatio ?? '16:9';
}

/** The red asterisk after the label of a field that must be filled before Create film is enabled. */
function Required() {
  return (
    <span className={styles['required']} aria-hidden="true">
      {' *'}
    </span>
  );
}

/** A labelled single-choice tile group (kit ToggleButtonGroup); a press on the chosen tile keeps it chosen. */
function TileGroup({ label, required, className, value, onChange, children }: { label: string; required?: boolean; className: string; value: string | null; onChange(id: string): void; children: ReactNode }) {
  return (
    <div className={styles['field']}>
      <span className={styles['label']}>
        {label}
        {required === true ? <Required /> : null}
      </span>
      <ToggleButtonGroup
        aria-label={label}
        className={`${styles['group'] ?? ''} ${className}`}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={value === null ? [] : [value]}
        onSelectionChange={(keys) => {
          const id = [...keys][0];
          if (id !== undefined) onChange(String(id));
        }}
      >
        {children}
      </ToggleButtonGroup>
    </div>
  );
}

/** The Video type tile grid (DL-111 (1)): one tile per profile, the chosen one selected. */
export function VideoTypeGrid({ profiles, value, onChange }: { profiles: readonly DialogProfile[]; value: string; onChange(id: VideoType): void }) {
  return (
    <TileGroup label="Video type" className={styles['tiles'] ?? ''} value={value} onChange={(id) => onChange(id as VideoType)}>
      {profiles.map((p) => (
        <ToggleButton key={p.id} id={p.id} variant="secondary" data-video-type={p.id}>
          {p.label}
        </ToggleButton>
      ))}
    </TileGroup>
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

const NONE = '__none';
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function NewFilmDialog({ videoModels, profiles = [], onCreate, onClose, edit, onSave }: NewFilmDialogProps) {
  const init = edit?.brief ?? null;
  const [name, setName] = useState('');
  const [description, setDescription] = useState(init?.description ?? '');
  const [type, setType] = useState<FilmType | null>(init?.type ?? null);
  const [typeOther, setTypeOther] = useState(init?.typeOther ?? '');
  const [style, setStyle] = useState<VisualStyle | null>(init?.style ?? null);
  const [styleCustom, setStyleCustom] = useState(init?.styleCustom ?? '');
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
  // DL-134: `null` = the default; `brain` is sent only when the user changed it.
  const [brain, setBrain] = useState<BrainSettings | null>(null);

  const tones: readonly Tone[] = tone ?? TYPE_OPTIONS.find((t) => t.id === type)?.tones ?? [];
  const ready =
    (edit !== undefined || name.trim() !== '') &&
    type !== null &&
    style !== null &&
    (type !== 'other' || typeOther.trim() !== '') &&
    (style !== 'custom' || styleCustom.trim() !== '');

  // A fourth tone is ignored (max 3).
  const setTones = (next: readonly Tone[]): void => {
    if (next.length <= 3) setTone([...next]);
  };

  // DUX2 (A-U3-T05-1): dirty = any value differs from the opening state (Edit brief: the stored brief).
  const snapshot = JSON.stringify([name, description, type, typeOther, style, styleCustom, tones, shownRatio, model, videoType, touched, custom, brain]);
  const [opening] = useState(snapshot);
  const dirty = snapshot !== opening;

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
      ...(brain !== null ? { brain } : {}),
      preferences,
      custom: customFields(custom, [...inputs.map((i) => i.key), 'aspectRatio']),
    });
  };

  const title = edit === undefined ? 'New film' : 'Edit brief';
  return (
    <Modal isOpen isDirty={dirty} onOpenChange={(o) => { if (!o) onClose(); }} className={`react-aria-Modal ${styles['modal'] ?? ''}`}>
      <Dialog aria-label={title}>
        <Heading slot="title">{title}</Heading>
        <Form
          className={styles['form']}
          data-testid="new-film-dialog"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <DialogBody className={styles['body']}>
            {edit === undefined ? (
              <TextField
                id="new-film-name"
                label="Film name"
                isRequired
                autoFocus
                placeholder="Film name"
                value={name}
                onChange={setName}
              />
            ) : null}
            <TextArea
              id="new-film-description"
              label="Description (optional)"
              placeholder="What is it about? Who is it for?"
              maxLength={500}
              autoFocus={edit !== undefined}
              value={description}
              onChange={setDescription}
            />
            {edit === undefined && profiles.length > 0 ? <VideoTypeGrid profiles={profiles} value={videoType} onChange={setVideoType} /> : null}
            {edit === undefined && profile !== undefined ? <PreferenceFields inputs={inputs} touched={touched} onTouch={touch} custom={custom} onCustom={setCustom} /> : null}
            <TileGroup
              label="Film type"
              required
              className={styles['tiles'] ?? ''}
              value={type}
              onChange={(id) => {
                setType(id as FilmType);
                setTone(null);
              }}
            >
              {TYPE_OPTIONS.map((t) => (
                <ToggleButton key={t.id} id={t.id} variant="secondary" data-type={t.id}>
                  {t.label}
                </ToggleButton>
              ))}
            </TileGroup>
            {type === 'other' ? (
              <TextField aria-label="Describe the film type" placeholder="Describe the film type" value={typeOther} onChange={setTypeOther} />
            ) : null}
            <TileGroup label="Visual style" required className={styles['tiles'] ?? ''} value={style} onChange={(id) => setStyle(id as VisualStyle)}>
              {STYLE_OPTIONS.map((s, i) => (
                <ToggleButton key={s.id} id={s.id} variant="secondary" data-style={s.id}>
                  <span className={`${styles['swatch']} ${styles[`swatch${i}`] ?? ''}`} aria-hidden="true" />
                  {s.label}
                </ToggleButton>
              ))}
            </TileGroup>
            {style === 'custom' ? (
              <TextField aria-label="Describe the visual style" placeholder="Describe the visual style" value={styleCustom} onChange={setStyleCustom} />
            ) : null}
            <Disclosure className={`react-aria-Disclosure ${styles['disclosure'] ?? ''}`}>
              <DisclosureHeader>More options</DisclosureHeader>
              <DisclosurePanel>
                <div className={styles['more']}>
                  <TileGroup label="Aspect ratio" className={styles['row'] ?? ''} value={shownRatio} onChange={(id) => setRatio(id as FilmBrief['aspectRatio'])}>
                    {RATIOS.map((r) => (
                      <ToggleButton key={r} id={r} variant="secondary">
                        {r}
                      </ToggleButton>
                    ))}
                  </TileGroup>
                  <div className={styles['field']}>
                    <span className={styles['label']}>Tone</span>
                    <ToggleButtonGroup
                      aria-label="Tone"
                      className={`${styles['group'] ?? ''} ${styles['row'] ?? ''}`}
                      selectionMode="multiple"
                      selectedKeys={tones}
                      onSelectionChange={(keys) => setTones([...keys].map((k) => String(k) as Tone))}
                    >
                      {TONE_OPTIONS.map((t) => (
                        <ToggleButton key={t} id={t} variant="secondary">
                          {cap(t)}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </div>
                  {edit === undefined ? (
                    <Select
                      id="new-film-video-model"
                      label="Default video model"
                      selectedKey={model === '' ? NONE : model}
                      onSelectionChange={(k) => setModel(k === NONE ? '' : String(k))}
                    >
                      <SelectItem id={NONE}>None</SelectItem>
                      {videoModels.map((m) => (
                        <SelectItem key={m.id} id={m.id}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </Select>
                  ) : null}
                  {edit === undefined ? <BrainRow brain={brain} onChange={setBrain} /> : null}
                </div>
              </DisclosurePanel>
            </Disclosure>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onPress={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isDisabled={!ready}>
              {edit === undefined ? 'Create film' : 'Save brief'}
            </Button>
          </DialogFooter>
        </Form>
      </Dialog>
    </Modal>
  );
}
