// Fixtures `scene-review`, `scene-approve-confirm`, `scene-approved`: the project-tab shell of reference/scene-*.html
// with the scene panel on the right. The canvas area stays empty (canvas nodes are built separately).
import { useState } from 'react';
import { ApproveSceneDialog } from '../scenes/design/ApproveSceneDialog';
import { ScenePanel, type SceneAsset } from '../scenes/design/ScenePanel';
import { AppShell } from '../shell/AppShell';
import { SCENE_APPROVED, SCENE_REVIEW, SCENE_STATUS, type PlaceholderImage, type SceneAssetData, type SceneData } from './scene-data';
import { REF_TABS } from './shell-data';

function Placeholder({ image }: { image: PlaceholderImage }) {
  return (
    <svg viewBox={image.viewBox} width={image.width} height={image.height} aria-hidden="true" style={{ display: 'block' }}>
      <g style={{ fill: 'var(--surface-hover)' }}>
        {image.shapes.map((s, i) =>
          s.kind === 'circle' ? <circle key={i} cx={s.x} cy={s.y} r={s.r} /> : <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} />,
        )}
      </g>
    </svg>
  );
}

const asset = (a: SceneAssetData): SceneAsset => ({ id: a.id, name: a.name, sub: a.sub, look: a.look, image: <Placeholder image={a.image} /> });

function SceneScreen({ data, approved: startApproved, confirming: startConfirming }: { data: SceneData; approved: boolean; confirming: boolean }) {
  const [active, setActive] = useState('last-ferry');
  const [approved, setApproved] = useState(startApproved);
  const [confirming, setConfirming] = useState(startConfirming);
  const [draft, setDraft] = useState(data.draft);
  return (
    <AppShell
      titleBar={{
        cellWidth: 240,
        tabs: REF_TABS,
        activeId: active,
        onSelect: setActive,
        onClose: () => undefined,
        right: (
          <button type="button" className="k-btn k-btn--secondary k-btn--sm">
            Share
          </button>
        ),
      }}
      status={SCENE_STATUS}
    >
      <div style={{ height: '100%', display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0 }} />
        <ScenePanel
          heading={data.heading}
          approved={approved}
          slugline={data.slugline}
          facts={data.facts}
          summary={data.summary}
          sceneText={data.sceneText}
          characters={data.characters.map(asset)}
          locationAndProps={data.locationAndProps.map(asset)}
          filmLook={data.filmLook}
          exchanges={data.exchanges}
          draft={draft}
          onDraftChange={setDraft}
          // Sending, Undo, Close and Generate videos need the engine (MIGRATION.md §6): no-ops here.
          onSend={() => undefined}
          onUndo={() => undefined}
          onApprove={() => setConfirming(true)}
          onGenerateVideos={() => undefined}
          onClose={() => undefined}
        />
      </div>
      {confirming ? (
        <ApproveSceneDialog
          heading={data.heading}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            setApproved(true);
          }}
        />
      ) : null}
    </AppShell>
  );
}

export function SceneReview() {
  return <SceneScreen data={SCENE_REVIEW} approved={false} confirming={false} />;
}

export function SceneApproveConfirm() {
  return <SceneScreen data={SCENE_REVIEW} approved={false} confirming />;
}

export function SceneApproved() {
  return <SceneScreen data={SCENE_APPROVED} approved confirming={false} />;
}
