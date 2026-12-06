// One variant of a subject on the Sheets tab (DL-84 (2), (4)): heading = the look's name; the sheet preview (empty, generating,
// failed with Retry, or the image, which opens the viewer); then Upload, Generate with AI, Lock / Unlock, Register identity
// (characters, when locked) and Remove (DL-80 confirm). Reads its own fields with one shallow selector, so one `look.upserted`
// re-renders exactly that section (Q-1-106). Upload and Generate with AI open their dialogs for this `lookId`.
import { memo, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { VARIANT_KINDS } from '@kine/schema';
import { imageUrl, selectCardView, sendCardCommand } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { kineStore, openOverlay, useKine } from '../store';
import { REPORT_ON_OPEN_KEY } from '../overlay/report-key';
import { Badge } from '../ui';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, ProgressBar, Select, SelectItem, ToggleButton, ToggleButtonGroup, Tooltip, TooltipTrigger } from '../ui/kit';
import { GenerateSheetPanel } from './GenerateSheetPanel';
import { EditByPrompt } from './EditByPrompt';
import { IdentityBadge } from './IdentityBadge';
import { RevisePanel } from './RevisePanel';
import { CropEditor } from './CropEditor';
import { LockDialog, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { ReplaceSheetDialog, SheetCompare, versionLabel, versionTitle, type SheetVersion } from './SheetCompare';
import { SheetViewer } from './SheetViewer';
import { UploadSheetPanel } from './UploadSheetPanel';
import { VoiceRef } from './VoiceRef';
import { readyTakes, registrationAvailable, selectLookView, sheetCardId } from './select';
import css from './VariantSection.module.css';

/** The `look.lock` payload the Unlock button sends (03 §3). */
export const unlockPayload = (lookId: string) => ({ action: 'unlock' as const, lookId });

/** "+ Add variant": "Variant <n>", n = one more than the highest number used by a "Variant <n>" name (DL-84 (3)). */
export function nextVariantName(names: readonly string[]): string {
  let top = 0;
  for (const n of names) {
    const m = /^Variant (\d+)$/.exec(n);
    if (m !== null) top = Math.max(top, Number(m[1]));
  }
  return `Variant ${top + 1}`;
}

/** The `look.lock` payload that switches the look to a version (DL-98 (4)); `confirm` re-sends a refused replace. */
export const useVersionPayload = (lookId: string, takeId: string, confirm?: boolean) => ({ action: 'lock' as const, lookId, takeId, ...(confirm === true ? { confirm: true } : {}) });

/** The ready versions of a card (its takes with an image), oldest first. */
export function versionsOf(takes: Record<string, unknown> | undefined, cardId: string): SheetVersion[] {
  return readyTakes(takes, cardId).map((t) => {
    const model = (takes?.[t.id] as { model_id?: string | null } | undefined)?.model_id;
    return { id: t.id, number: t.number, assetId: t.assetId, model: model ?? '' };
  });
}

/** The newest ready draft take of a sheet card with no later final (DL-115): the one "Finalize" acts on, or ''. */
export function finalizableDraft(takes: Record<string, unknown> | undefined, cardId: string): string {
  const ready = readyTakes(takes, cardId);
  const last = ready[ready.length - 1];
  return last !== undefined && (takes?.[last.id] as { kind?: string } | undefined)?.kind === 'draft' ? last.id : '';
}

/** The `take.finalize` payload of the Finalize button. */
export const finalizePayload = (takeId: string) => ({ takeId });

/** The id of the look's companion sheet card (extend, DL-98 (3)), or ''. */
export function companionCardId(cards: Record<string, unknown> | undefined, lookId: string): string {
  for (const [id, c] of Object.entries(cards ?? {})) {
    const card = c as { kind?: string; look_id?: string };
    if (card.kind === 'sheet_companion' && card.look_id === lookId) return id;
  }
  return '';
}

/** Folder names of the shots that use a look (`shot_look` rows), in order. */
export function shotsUsingLook(entities: Record<string, Record<string, unknown> | undefined>, lookId: string): string[] {
  const names: string[] = [];
  for (const row of Object.values(entities['shotLooks'] ?? {})) {
    const r = row as { shot_id?: string; look_id?: string };
    if (r.look_id !== lookId) continue;
    const shot = entities['shots']?.[r.shot_id ?? ''] as { folder_name?: string } | undefined;
    names.push(shot?.folder_name ?? r.shot_id ?? '');
  }
  return [...new Set(names)].sort();
}

export interface VersionStripProps {
  label: string;
  versions: SheetVersion[];
  lockedAssetId: string;
  src(assetId: string): string;
  onPick(v: SheetVersion): void;
}

/** A strip of versions (`k-takes`/`k-take`, TakeStrip pattern): the locked one is marked; the title carries label and model. */
export function VersionStrip(p: VersionStripProps) {
  if (p.versions.length === 0) return null;
  const locked = p.versions.find((v) => v.assetId === p.lockedAssetId);
  return (
    <ToggleButtonGroup
      aria-label={p.label}
      selectionMode="single"
      selectedKeys={locked === undefined ? [] : [locked.id]}
      className={`react-aria-ToggleButtonGroup k-takes ${css['takes']}`}
      data-testid="version-strip"
    >
      {p.versions.map((v) => {
        const isLocked = v.assetId === p.lockedAssetId;
        return (
          <TooltipTrigger key={v.id}>
            <ToggleButton id={v.id} variant="quiet" aria-label={versionTitle(v)} data-version={versionLabel(v.number)} onPress={() => p.onPick(v)}>
              <span className={`${isLocked ? 'k-take k-take--selected' : 'k-take'} ${css['take']}`}>
                <span className="k-take__thumb" aria-hidden="true">
                  <img className={css['thumb']} src={p.src(v.assetId)} alt="" />
                </span>
                <span>{versionLabel(v.number)}</span>
                <span>{isLocked ? 'Locked' : 'Version'}</span>
              </span>
            </ToggleButton>
            <Tooltip>{versionTitle(v)}</Tooltip>
          </TooltipTrigger>
        );
      })}
    </ToggleButtonGroup>
  );
}

export type PreviewKind = 'empty' | 'generating' | 'failed' | 'image';

/** What the preview box shows for a sheet card state. Other states (waiting, paused, cancelled…) show the image when there is one, else empty. */
export function previewKind(state: string, assetId: string): PreviewKind {
  if (state === 'submitting' || state === 'generating' || state === 'downloading') return 'generating';
  if (state === 'failed') return 'failed';
  return assetId !== '' ? 'image' : 'empty';
}

export interface PreviewProps {
  kind: PreviewKind;
  src: string;
  name: string;
  errorMessage?: string;
  busy?: boolean;
  onOpen(): void;
  onRetry(): void;
}

/** The preview box (DL-84 (4)): no badge or take count on it. */
export function SheetPreview(p: PreviewProps) {
  if (p.kind === 'image') {
    return (
      <Button variant="quiet" className={css['preview']} aria-label={`Open ${p.name}`} data-testid="sheet-preview" onPress={p.onOpen}>
        <img className={css['image']} src={p.src} alt={p.name} />
      </Button>
    );
  }
  if (p.kind === 'generating') {
    return (
      <div className={css['preview']} data-testid="sheet-preview">
        <div className={css['stack']}>
          <span>Generating</span>
          <ProgressBar aria-label="Generating" showValue={false} isIndeterminate />
        </div>
      </div>
    );
  }
  if (p.kind === 'failed') {
    return (
      <div className={css['preview']} data-testid="sheet-preview">
        <div className={css['stack']}>
          <span>{p.errorMessage !== undefined && p.errorMessage !== '' ? p.errorMessage : 'Generation failed'}</span>
          <Button variant="secondary" size="sm" isDisabled={p.busy} onPress={p.onRetry}>
            <Icon name="refresh" size={15} />
            <span>Retry</span>
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={`${css['preview']} k-well--empty`} data-testid="sheet-preview">
      No sheet yet
    </div>
  );
}

export interface VariantSectionProps {
  projectId: string;
  subjectId: string;
  lookId: string;
  kind: string;
  subjectName: string;
  /** Names of the subject's locked variants (the Generate dialog lists them). */
  lockedNames: string[];
  /** Called after the variant was removed. */
  onRemoved?(): void;
}

export interface RemoveLookDialogProps {
  name: string;
  busy: boolean;
  onCancel(): void;
  onRemove(): void;
}

/** The remove confirm's body and footer (A-U7-4): inside the kit alertdialog; Cancel takes focus (G1). */
export function RemoveLookDialogView(p: RemoveLookDialogProps) {
  return (
    <>
      <DialogBody>
        <p>{`Remove ${p.name}? Its sheet images stay in the film folder.`}</p>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" autoFocus onPress={p.onCancel}>
          Cancel
        </Button>
        <Button variant="danger" isDisabled={p.busy} onPress={p.onRemove}>
          Remove
        </Button>
      </DialogFooter>
    </>
  );
}

const ALERT = 'alertdialog' as const;

/** Register identity: a locked character look not yet registered, and only with BytePlus access (otherwise the engine would answer with an error). */
export function showRegisterIdentity(kind: string, locked: boolean, identityStatus: string, accessAvailable: boolean): boolean {
  return accessAvailable && kind === 'character' && locked && identityStatus !== 'active' && identityStatus !== 'processing' && identityStatus !== 'pending';
}

/** The kind select's options; Base is no label (`variantKind: null`). */
export const VARIANT_KIND_OPTIONS: { value: string; label: string }[] = [{ value: '', label: 'Base' }, ...VARIANT_KINDS.map((k) => ({ value: k, label: k[0]!.toUpperCase() + k.slice(1) }))];
/** The `look.update` payload of a kind change: Base sends `null`. */
export const variantKindPayload = (lookId: string, value: string) => ({ lookId, variantKind: value === '' ? null : (value as (typeof VARIANT_KINDS)[number]) });

export const VariantSection = memo(function VariantSection({ projectId, subjectId, lookId, kind, subjectName, lockedNames, onRemoved }: VariantSectionProps) {
  const v = useKine(useShallow((s) => selectLookView(s, lookId)));
  const card = useKine(useShallow((s) => {
    const c = selectCardView(s, sheetCardId(s, lookId));
    return { state: c.state, assetId: c.assetId, attemptId: c.attemptId, errorMessage: c.errorMessage };
  }));
  const access = useKine(registrationAvailable);
  const variantKind = useKine((st) => ((st.entities['looks']?.[lookId] as { variant_kind?: string | null } | undefined)?.variant_kind) ?? '');
  const [dialog, setDialog] = useState<'lock' | 'upload' | 'generate' | 'view' | 'remove' | 'compare' | 'replace' | 'inspect' | 'revise' | 'crops' | null>(null);
  const [picked, setPicked] = useState<SheetVersion | null>(null);
  // Closing the remove confirm returns focus to the Remove button that opened it (G1).
  const sectionRef = useRef<HTMLElement>(null);
  const wasRemove = useRef(false);
  // The project screen's Escape handler only knows `role="dialog"`; while the alertdialog is open its Escape closes just the dialog (A-U7-T04-1).
  useEffect(() => {
    if (dialog !== 'remove') return;
    const own = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') e.preventDefault();
    };
    window.addEventListener('keydown', own, true);
    return () => window.removeEventListener('keydown', own, true);
  }, [dialog]);
  useEffect(() => {
    const restore = dialog === null && wasRemove.current;
    wasRemove.current = dialog === 'remove';
    // After the modal's own focus scope has let go (it restores on the next frame).
    const t = restore ? setTimeout(() => sectionRef.current?.querySelector<HTMLElement>('[data-action="remove"]')?.focus(), 50) : undefined;
    return () => clearTimeout(t);
  }, [dialog]);
  const takes = useKine((st) => st.entities['takes']);
  const cards = useKine((st) => st.entities['cards']);
  const [affected, setAffected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stream = `project:${projectId}` as const;
  const locked = v.lockedAt !== null;
  const canRegisterNow = showRegisterIdentity(kind, locked, v.identityStatus, access);
  const assetId = card.assetId !== '' ? card.assetId : v.lockedAssetId;
  const pk = previewKind(card.state, assetId);
  const src = assetId === '' ? '' : imageUrl(projectId, assetId);

  const versions = versionsOf(takes, v.cardId);
  const companion = versionsOf(takes, companionCardId(cards, lookId));
  const lockedVersion = versions.find((x) => x.assetId === v.lockedAssetId) ?? companion.find((x) => x.assetId === v.lockedAssetId) ?? null;
  // Inspect and Revise work on the locked version, else the newest ready one.
  const finalizable = finalizableDraft(takes, v.cardId);
  const reviseFrom = (lockedVersion ?? versions[versions.length - 1] ?? null)?.id ?? '';
  const pick = (x: SheetVersion): void => {
    setPicked(x);
    setError(null);
    setDialog('compare');
  };
  // "Use this version" / "Revert" (DL-98 (4)): a replace the engine refuses as locked lists the shots that use the look, then re-sends with `confirm`.
  const useVersion = (x: SheetVersion, confirm: boolean): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command('look.lock', useVersionPayload(lookId, x.id, confirm), stream)
      .then(() => setDialog(null))
      .catch((err: unknown) => {
        const code = (err as { code?: string } | null)?.code;
        if (!confirm && code === 'locked') {
          const shots = shotsUsingLook(kineStore.getState().entities as Record<string, Record<string, unknown> | undefined>, lookId);
          setAffected(shots);
          if (shots.length === 0) useVersion(x, true);
          else setDialog('replace');
        } else setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setBusy(false));
  };

  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const openLock = (): void => {
    setDialog('lock');
  };
  const remove = (): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command('look.delete', { lookId }, stream)
      .then(() => onRemoved?.())
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => {
        setBusy(false);
        setDialog(null);
      });
  };

  return (
    <section ref={sectionRef} className={css['stack']} data-testid="variant-section" data-look-id={lookId} data-locked={locked ? 'true' : 'false'} aria-label={v.name}>
      <h3 className="k-node__title">{v.name}</h3>
      <Select
        label="Kind"
        className={`react-aria-Select nodrag ${css['kind']}`}
        selectedKey={variantKind === '' ? 'base' : variantKind}
        isDisabled={busy}
        onSelectionChange={(k) => run(() => getKine().command('look.update', variantKindPayload(lookId, k === 'base' ? '' : String(k)), stream))}
      >
        {VARIANT_KIND_OPTIONS.map((o) => (
          <SelectItem key={o.value} id={o.value === '' ? 'base' : o.value} textValue={o.label}>
            {o.label}
          </SelectItem>
        ))}
      </Select>
      <SheetPreview
        kind={pk}
        src={src}
        name={v.name}
        errorMessage={card.errorMessage}
        busy={busy}
        onOpen={() => setDialog('view')}
        onRetry={() => run(() => sendCardCommand({ projectId, attemptId: card.attemptId }, v.cardId, 'retry'))}
      />
      <VersionStrip label="Versions" versions={versions} lockedAssetId={v.lockedAssetId} src={(a) => imageUrl(projectId, a)} onPick={pick} />
      <VersionStrip label="Companion sheet versions" versions={companion} lockedAssetId={v.lockedAssetId} src={(a) => imageUrl(projectId, a)} onPick={pick} />
      {pk === 'image' ? <EditByPrompt projectId={projectId} lookId={lookId} locked={locked} /> : null}
      <div className={`nodrag ${css['actions']}`}>
        <Button variant="secondary" size="sm" isDisabled={busy || locked} onPress={() => setDialog('upload')}>
          <Icon name="upload" size={15} />
          <span>Upload</span>
        </Button>
        <Button variant="secondary" size="sm" isDisabled={busy || locked} onPress={() => setDialog('generate')}>
          <Icon name="sparkle" size={15} />
          <span>Generate with AI</span>
        </Button>
        {pk === 'image' ? (
          locked ? (
            <Button variant="secondary" size="sm" isDisabled={busy} onPress={() => run(() => getKine().command('look.lock', unlockPayload(lookId), stream))}>
              Unlock
            </Button>
          ) : (
            <Button variant="secondary" size="sm" isDisabled={busy} onPress={openLock}>
              <Icon name="lock" size={15} />
              <span>Lock</span>
            </Button>
          )
        ) : null}
        {pk === 'image' && finalizable !== '' ? (
          <Button variant="primary" size="sm" isDisabled={busy} onPress={() => run(() => getKine().command('take.finalize', finalizePayload(finalizable), stream))}>
            Finalize
          </Button>
        ) : null}
        {pk === 'image' && reviseFrom !== '' ? (
          <>
            <Button variant="secondary" size="sm" isDisabled={busy} onPress={() => setDialog('inspect')}>
              Inspect
            </Button>
            <Button variant="secondary" size="sm" isDisabled={busy} onPress={() => setDialog('revise')}>
              Revise
            </Button>
            <Button
              variant="secondary"
              size="sm"
              isDisabled={busy}
              onPress={() => {
                (globalThis as Record<string, unknown>)[REPORT_ON_OPEN_KEY] = reviseFrom;
                openOverlay(reviseFrom);
              }}
            >
              Report issue
            </Button>
          </>
        ) : null}
        {locked ? (
          <Button variant="secondary" size="sm" isDisabled={busy} onPress={() => setDialog('crops')}>
            Crops
          </Button>
        ) : null}
        {canRegisterNow ? (
          <Button variant="secondary" size="sm" isDisabled={busy} onPress={() => run(() => getKine().command('look.registerIdentity', { lookId }, stream))}>
            Register identity
          </Button>
        ) : null}
        <Button data-action="remove" variant="secondary" size="sm" isDisabled={busy} onPress={() => setDialog('remove')}>
          <Icon name="trash" size={15} />
          <span>Remove</span>
        </Button>
      </div>
      <IdentityBadge status={v.identityStatus} error={v.identityError} />
      {kind === 'character' ? <VoiceRef projectId={projectId} lookId={lookId} assetId={v.voiceRefAssetId} /> : null}
      {canRegisterNow ? <div className="k-node__line">{REAL_PERSON_NOTICE}</div> : null}
      {error !== null ? (
        <div role="alert">
          <Badge tone="danger">{error}</Badge>
        </div>
      ) : null}
      {dialog === 'lock' ? (
        <LockDialog projectId={projectId} lookId={lookId} cardId={v.cardId} currentTakeId={v.currentTakeId} canRegister={showRegisterToggle(kind, access)} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'crops' ? <CropEditor projectId={projectId} lookId={lookId} assetId={v.lockedAssetId} initial={v.panelCrops} onClose={() => setDialog(null)} /> : null}
      {dialog === 'upload' ? <UploadSheetPanel projectId={projectId} lookId={lookId} onClose={() => setDialog(null)} /> : null}
      {dialog === 'generate' ? (
        <GenerateSheetPanel projectId={projectId} subjectId={subjectId} subjectName={subjectName} kind={kind} lookId={lookId} variantName={v.name} lockedNames={lockedNames} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'compare' && picked !== null ? (
        <SheetCompare
          {...{ title: `Compare ${versionLabel(picked.number)}` }}
          chosen={picked}
          locked={lockedVersion}
          src={(a) => imageUrl(projectId, a)}
          busy={busy}
          error={error}
          canUse={!companion.some((x) => x.id === picked.id)}
          onUse={() => useVersion(picked, false)}
          onKeep={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'replace' && picked !== null ? <ReplaceSheetDialog shots={affected} busy={busy} onCancel={() => setDialog(null)} onReplace={() => useVersion(picked, true)} /> : null}
      {dialog === 'inspect' || dialog === 'revise' ? (
        <RevisePanel projectId={projectId} lookId={lookId} fromTakeId={reviseFrom} variantName={v.name} autoInspect={dialog === 'inspect'} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'view' ? <SheetViewer {...{ title: v.name }} src={src} onClose={() => setDialog(null)} /> : null}
      {dialog === 'remove' ? (
        <Modal isOpen onOpenChange={(open) => { if (!open) setDialog(null); }} className={`react-aria-Modal ${css['dialog']}`}>
          <Dialog role={ALERT}>
            <Heading slot="title">Remove variant</Heading>
            <RemoveLookDialogView name={v.name} busy={busy} onCancel={() => setDialog(null)} onRemove={remove} />
          </Dialog>
        </Modal>
      ) : null}
    </section>
  );
});
