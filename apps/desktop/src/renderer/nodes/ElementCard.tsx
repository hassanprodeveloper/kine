// One card of the Elements node (DL-70): thumbnail = the first locked look's sheet image, else the newest ready sheet of any look (DL-84 (5)),
// else the placeholder; name with the kind glyph; badge Generating > Locked > Ready > No sheet. Reads primitives from
// the store by subject id (the memo pattern of SheetNode), so editing one subject re-renders only its card.
import { memo, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { IconButton } from '../ui';
import { Icon } from '../shell/icons';
import { DeleteElementDialog } from './AddElementDialog';
import { ElementCardView } from '../canvas/design/ElementsNodeView';
import type { BadgeSpec } from '../canvas/design/Badge';
import { imageUrl, selectCardView } from '../cards/GenerationCard';
import type { IconKey } from '../shell/icons';
import { lookIdsKey, selectLookView, sheetCardId, sheetStatus, type SheetStatus } from '../sheets/select';
import { select, useKine, type KineState } from '../store';

const BADGE: Record<SheetStatus, BadgeSpec> = {
  locked: { tone: 'success', icon: 'lock', label: 'Locked' },
  generating: { tone: 'brand', icon: 'loader', label: 'Generating' },
  ready: { tone: 'success', icon: 'check', label: 'Ready' },
  none: { tone: 'neutral', icon: 'loader', label: 'No sheet' },
};

// Kind glyph (DL-79): character = user, location = mappin, prop = package.
const GLYPH: Record<string, IconKey | null> = { character: 'user', location: 'mappin', prop: 'package' };

declare const __KINE_TEST_MODE__: boolean;

export interface ElementCardData {
  name: string;
  kind: string;
  status: SheetStatus;
  /** Asset id of the thumbnail; '' = placeholder. */
  assetId: string;
}

/** Badge precedence over the subject's looks: Generating > Locked > Ready > No sheet. */
export function elementStatus(statuses: readonly SheetStatus[]): SheetStatus {
  for (const s of ['generating', 'locked', 'ready'] as const) if (statuses.includes(s)) return s;
  return 'none';
}

/** Primitives only: shallow-equal while this subject's own rows are unchanged. */
export function selectElementCard(s: KineState, subjectId: string): ElementCardData {
  const sub = s.entities['subjects']?.[subjectId] as { name?: string; kind?: string } | undefined;
  const lookIds = lookIdsKey(s, subjectId) === '' ? [] : lookIdsKey(s, subjectId).split(',');
  const views = lookIds.map((id) => ({ id, v: selectLookView(s, id) }));
  const locked = views.find((x) => x.v.lockedAt !== null && x.v.lockedAssetId !== '');
  let assetId = locked?.v.lockedAssetId ?? '';
  // DL-84 (5): else the newest ready sheet of any look (ids are ULIDs, so the last one is the newest), not the first look's only.
  for (let i = views.length - 1; assetId === '' && i >= 0; i--) {
    const cardId = sheetCardId(s, views[i]!.id);
    const card = cardId === '' ? undefined : selectCardView(s, cardId);
    if (card?.state === 'ready') assetId = card.assetId;
  }
  return {
    name: sub?.name ?? '',
    kind: sub?.kind ?? '',
    status: elementStatus(lookIds.map((id) => sheetStatus(s, id))),
    assetId,
  };
}

/** The Delete button and, while `confirming`, its confirm dialog (a pure shell so the wiring is testable without a DOM). */
export function ElementDeleteControl({ subjectId, name, confirming, onAsk, onClose }: { subjectId: string; name: string; confirming: boolean; onAsk(): void; onClose(): void }) {
  return (
    <>
      <IconButton className="nodrag" label={`Delete ${name}`} icon={<Icon name="trash" size={14} />} data-testid="element-delete" onClick={onAsk} />
      {confirming && <DeleteElementDialog subjectId={subjectId} name={name} onClose={onClose} />}
    </>
  );
}

export const ElementCard = memo(function ElementCard({ subjectId }: { subjectId: string }) {
  const d = useKine(useShallow((s: KineState) => selectElementCard(s, subjectId)));
  const projectId = useKine((s) => s.ui.projectId);
  const pressed = useKine((s) => s.ui.selection?.kind === 'element' && s.ui.selection.id === subjectId);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    // Render counter for the re-render budget (13 §10); compiled out of release builds.
    if (typeof __KINE_TEST_MODE__ !== 'undefined' && __KINE_TEST_MODE__) {
      const w = globalThis as { __kineRenders?: Record<string, number> };
      const counts = (w.__kineRenders ??= {});
      counts[subjectId] = (counts[subjectId] ?? 0) + 1;
    }
  });
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <ElementCardView
          name={d.name}
          icon={GLYPH[d.kind] ?? null}
          badge={BADGE[d.status]}
          thumbSrc={d.assetId === '' || projectId === null ? '' : imageUrl(projectId, d.assetId)}
          pressed={pressed}
          onPress={() => select({ kind: 'element', id: subjectId })}
        />
      </div>
      <ElementDeleteControl subjectId={subjectId} name={d.name} confirming={confirming} onAsk={() => setConfirming(true)} onClose={() => setConfirming(false)} />
    </div>
  );
});
