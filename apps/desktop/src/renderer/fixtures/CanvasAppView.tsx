// Fixture `canvas-app-view`: reference/canvas-app-view.html (1440×900), the project-tab shell.
// 240px Outline aside, the canvas at the reference offset with toolbar, zoom and minimap, the inspector.
// Test hooks: clicking an outline row selects it, selects that canvas node (C3) and records the pan
// request on the canvas as `data-pan-to` (C8). Minimap drags move the view and the canvas offset (C9).
import { useState } from 'react';
import { CanvasToolbar } from '../canvas/design/CanvasToolbar';
import { Inspector, InspectorProp, InspectorPrompt, InspectorSection, InspectorTakes } from '../canvas/design/Inspector';
import { Minimap } from '../canvas/design/Minimap';
import { OutlineTree } from '../canvas/design/OutlineTree';
import { ZoomControl } from '../canvas/design/ZoomControl';
import { Icon } from '../shell/icons';
import { AppShell } from '../shell/AppShell';
import {
  APP_VIEW_STATUS, INSPECTOR, MINIMAP_NODES, MINIMAP_SCALE, MINIMAP_VIEW, OUTLINE, OUTLINE_SELECTED, REF_OFFSET, TAKES, TOOLS,
} from './canvas-app-view-data';
import { POS, type NodeId } from './canvas-data';
import { PipelineNodes } from './CanvasFullPipeline';
import { REF_TABS } from './shell-data';

const isNode = (id: string): id is NodeId => Object.hasOwn(POS, id);

/** A k-seg as the reference draws it; only the first item is on. Neither switch has a specified behavior. */
function Seg({ items, stretch = false }: { items: readonly [string, string]; stretch?: boolean }) {
  return (
    <div className="k-seg" role="group" style={stretch ? { display: 'flex' } : undefined}>
      {items.map((label, i) => (
        <button
          key={label}
          type="button"
          className={i === 0 ? 'k-seg__item k-seg__item--on' : 'k-seg__item'}
          aria-pressed={i === 0}
          style={stretch ? { flex: 1 } : undefined}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default function CanvasAppView() {
  const [tabs, setTabs] = useState(REF_TABS);
  const [activeTab, setActiveTab] = useState('last-ferry');
  const [outline, setOutline] = useState<string | null>(OUTLINE_SELECTED);
  const [panTo, setPanTo] = useState<string | null>(null);
  const [node, setNode] = useState<NodeId | null>(null);
  const [tool, setTool] = useState('select');
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState(MINIMAP_VIEW);
  const [offset, setOffset] = useState(REF_OFFSET);

  /** C8: the canvas pans to the row's node. How the node is framed in the viewport is unspecified: the fixture records the request. */
  const pan = (id: string) => {
    setPanTo(id);
    setNode(isNode(id) ? id : null);
  };

  const aside = (
    <aside
      style={{
        width: 240, flex: 'none', background: 'var(--surface-sidebar)', borderRight: '1px solid var(--border)', display: 'flex',
        flexDirection: 'column', padding: 12, gap: 10, boxSizing: 'border-box',
      }}
    >
      <Seg items={['Outline', 'Assets']} stretch />
      <div className="k-overline" style={{ padding: '4px 8px 0' }}>
        Pipeline
      </div>
      <OutlineTree
        rows={OUTLINE}
        selectedId={outline}
        onSelect={(id) => {
          setOutline(id);
          pan(id);
        }}
      />
    </aside>
  );

  return (
    <AppShell
      titleBar={{
        cellWidth: 240,
        tabs,
        activeId: activeTab,
        onSelect: setActiveTab,
        onClose: (id) => {
          setTabs((t) => t.filter((x) => x.id !== id));
          if (id === activeTab) setActiveTab('home');
        },
      }}
      left={aside}
      status={APP_VIEW_STATUS}
    >
      <div style={{ height: '100%', display: 'flex' }}>
        <div className="k-canvas" style={{ flex: 1, minWidth: 0, position: 'relative' }} data-pan-to={panTo ?? undefined}>
          <div data-viewport="" style={{ position: 'absolute', left: offset.x, top: offset.y }}>
            <PipelineNodes selected={node} lod={false} />
          </div>
          <div
            style={{ position: 'absolute', left: 16, top: 16, padding: 3, background: 'var(--surface-card)', border: '1px solid var(--border-strong)', borderRadius: 11 }} // kine-allow: ref canvas-app-view.html (11px radius, no exact token)
          >
            <Seg items={['Canvas', 'List']} />
          </div>
          <Minimap
            nodes={MINIMAP_NODES}
            view={view}
            onPan={(dx, dy) => {
              setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
              setOffset((o) => ({ x: o.x - dx * MINIMAP_SCALE, y: o.y - dy * MINIMAP_SCALE }));
            }}
          />
          <CanvasToolbar
            items={TOOLS}
            activeId={tool}
            onPress={(id) => {
              if (TOOLS.some((t) => t !== 'sep' && t.id === id && t.mode === true)) setTool(id);
            }}
          />
          {/* Zoom step is unspecified: only the reset (C1) is wired. */}
          <ZoomControl level={zoom} onZoomOut={() => undefined} onZoomIn={() => undefined} onReset={() => setZoom(1)} />
        </div>
        <Inspector
          icon="play"
          title={INSPECTOR.title}
          badge={{ tone: 'neutral', icon: 'check', label: 'Ready' }}
          actions={
            <>
              <button type="button" className="k-btn k-btn--primary k-btn--sm">
                <Icon name="check" size={15} />
                Approve take
              </button>
              <button type="button" className="k-btn k-btn--secondary k-btn--sm">
                Finalize
              </button>
            </>
          }
        >
          <InspectorSection title="Takes">
            <InspectorTakes takes={TAKES} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="k-btn k-btn--secondary k-btn--sm">
                <Icon name="refresh" size={15} />
                Re-roll
              </button>
              <button type="button" className="k-btn k-btn--secondary k-btn--sm">
                Compare
              </button>
            </div>
          </InspectorSection>
          <InspectorSection title="Prompt">
            <InspectorPrompt>{INSPECTOR.prompt}</InspectorPrompt>
          </InspectorSection>
          <InspectorSection title="References">
            {INSPECTOR.references.map((r) => (
              <InspectorProp key={r.label} label={r.label}>
                {r.value}
              </InspectorProp>
            ))}
          </InspectorSection>
          <InspectorSection title="Generation">
            {INSPECTOR.generation.map((r) => (
              <InspectorProp key={r.label} label={r.label}>
                {r.value}
              </InspectorProp>
            ))}
            <InspectorProp label="Seed">
              <span className="k-code">{INSPECTOR.seed}</span>
            </InspectorProp>
          </InspectorSection>
        </Inspector>
      </div>
    </AppShell>
  );
}
