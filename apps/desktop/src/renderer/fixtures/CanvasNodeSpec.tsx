// Fixture `canvas-node-spec`: reference/canvas-node-spec.html (1480×2680): node table, sheet types and their add
// paths, node states, and every video card state. Nodes and cards are the canvas/design components; the
// specimen page around them (captions, the Generate / Upload panels, the add-variant menu) is copied markup.
import type { ReactNode } from 'react';
import { NodeFrame } from '../canvas/design/NodeFrame';
import { SheetNodeView } from '../canvas/design/SheetNodeView';
import { SheetPlaceholder } from '../canvas/design/SheetPlaceholder';
import { VideoCard } from '../canvas/design/VideoCard';
import { Icon } from '../shell/icons';
import { CARD_STATES, EMPTY_SHEETS, NODE_STATES, PANEL_REFS, SHEETS } from './canvas-data';

const SECTION = { padding: '32px 48px', borderBottom: '1px solid var(--border)' } as const;
const ROW = { display: 'flex', gap: 32, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 28 } as const;
const PANEL = {
  width: 320,
  background: 'var(--surface-card)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-lg)',
  boxShadow: 'var(--shadow-popover)',
} as const;
// D3 literals: these specimen-page fonts have no exact type class.
const CAPTION_TITLE = { font: '600 12px/16px var(--font-sans)' } as const; // kine-allow: ref canvas-node-spec.html
const CAPTION_TEXT = { font: '400 11px/15px var(--font-sans)', color: 'var(--text-muted)' } as const; // kine-allow: ref canvas-node-spec.html

function SectionHead({ title, text }: { title: string; text: string }) {
  return (
    <>
      <div className="title">{title}</div>
      <div className="body-sm" style={{ color: 'var(--text-muted)', margin: '4px 0 20px', maxWidth: 900 }}>
        {text}
      </div>
    </>
  );
}

function Caption({ width, title, text }: { width: number; title: string; text: string }) {
  return (
    <div style={{ width, marginTop: 8 }}>
      <div style={CAPTION_TITLE}>{title}</div>
      <div style={{ ...CAPTION_TEXT, marginTop: 2 }}>{text}</div>
    </div>
  );
}

function Specimen({ width, height, children, caption }: { width: number; height: number; children: ReactNode; caption: ReactNode }) {
  return (
    <div>
      <div style={{ position: 'relative', width, height, flex: 'none' }}>{children}</div>
      {caption}
    </div>
  );
}

const TABLE: ReadonlyArray<[string, string, string, string]> = [
  ['Idea', '300 px', 'Optional. Out port only.', 'Logline, structure, genre, tone, length, audience. Edit, Regenerate.'],
  ['Script', '340 px', 'In and out.', 'Mono preview, counts, lock note. Duplicate as new version, Open.'],
  ['Sheet', '280 px', 'In only.', 'One per character, prop, location. Character: 3 views + looks + verify + voice. Prop: 4 angles. Location: 1 wide image.'],
  ['Scenes', '360 px', 'In. One port per scene row.', 'List of every scene with status. Add, reorder, approve. Approved row shows Generate videos.'],
  ['Shots', '828 px', 'In and out.', 'One per scene. Strip of video cards in script order, 4.5 visible, scrolls sideways. Chain icon between chained shots.'],
  ['Film', '440 px', 'In (from every Shots node) and out.', 'Scenes in order, selected takes in shot order. Export clips, Export timeline (EDL / FCPXML).'],
  ['Video editor', '300 px', 'In only.', 'Later (v1.1). Dashed placeholder. Do not build in V1.'],
];

const RULES = [
  'Every port sits on the header centre line, 22px from the node top, so the pipeline reads as one straight line.',
  'Edges are cubic curves, 1.5px, border-strong. The edge into a node that is selected or running uses brand-mark.',
  'Edges: Idea → Script → Scenes. Script → every sheet. Scene row → its Shots node. Every Shots node → Film. Film → Video editor (dashed).',
  'Sheets are not wired to shots. Their references attach automatically and show as lettered avatars on each video card.',
  'A Shots node is created, saved and shown as Preparing before Claude splits the scene. A second Generate videos press focuses it.',
  'Below 40% zoom, nodes collapse to header only (title, badge). Video cards and sheet images are not rendered.',
];

const SHEET_CAPTIONS: Record<string, { height: number; title: string; text: string }> = {
  ali: { height: 310, title: 'Character sheet', text: 'Variant name: look (Jacket, Suit). One image with three views: front without head, back with head, face.' },
  ticket: { height: 262, title: 'Prop sheet', text: 'Variant name: Intact, Torn. One image with the object from several angles: front, side, back, detail.' },
  ferryDeck: { height: 300, title: 'Location sheet', text: 'Variant name: Dawn, Night, Storm. One wide establishing image per variant.' },
};

const GENERATE_PANELS = [
  {
    title: 'New look · Ali', nameLabel: 'Look name', name: 'Injured', descLabel: 'Describe the look',
    desc: 'Same face and build. Torn jacket, bandage on left forearm, mud on boots, tired eyes.', locked: 'Jacket',
    output: 'One image: front (no head), back, face', caption: 'Generate look (character)',
    text: 'Side panel. Name, description, any number of reference images, skills, model. Claude writes the prompt, the user edits it, then Generate sheet.',
  },
  {
    title: 'New variant · Ferry ticket', nameLabel: 'Variant name', name: 'Torn', descLabel: 'Describe the variant',
    desc: 'Same ticket, torn in half along the fold, water stain, creased corners.', locked: 'Intact',
    output: 'One image: front, side, back, detail', caption: 'Generate variant (prop)',
    text: 'Same panel. Output is one image with the object from several angles.',
  },
  {
    title: 'New variant · Ferry deck', nameLabel: 'Variant name', name: 'Night', descLabel: 'Describe the variant',
    desc: 'Same deck and railings at night. Wet planks, sodium lamps, thin fog, no people.', locked: 'Dawn',
    output: 'One wide establishing image, 16:9', caption: 'Generate variant (location)',
    text: 'Same panel. Output is one wide establishing image.',
  },
] as const;

function GeneratePanel(p: (typeof GENERATE_PANELS)[number]) {
  return (
    <div style={PANEL}>
      <div className="k-inspector__head" style={{ borderBottom: '1px solid var(--border)' }}>
        <span style={{ color: 'var(--text-secondary)' }}>
          <Icon name="sparkle" size={17} />
        </span>
        <span className="k-inspector__title">{p.title}</span>
      </div>
      <div className="k-section">
        <div className="k-field">
          <label className="k-field__label">{p.nameLabel}</label>
          <div className="k-input">
            <input defaultValue={p.name} aria-label={p.nameLabel} />
          </div>
        </div>
        <div className="k-field">
          <label className="k-field__label">{p.descLabel}</label>
          <div className="k-input k-input--area">
            <textarea rows={4} defaultValue={p.desc} aria-label={p.descLabel} />
          </div>
          <span className="k-field__help">Claude turns this into the sheet prompt. You can edit it before generating.</span>
        </div>
      </div>
      <div className="k-section">
        <div className="k-overline">Reference images</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {PANEL_REFS.map((c) => (
            <div key={c} style={{ width: 64, height: 64, borderRadius: 'var(--radius-sm)', background: c, position: 'relative', flex: 'none' }}>
              <span style={{ position: 'absolute', right: 4, top: 4, color: 'var(--on-brand)' }}>
                <Icon name="x" size={12} />
              </span>
            </div>
          ))}
          <div
            style={{
              width: 64, height: 64, border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-sm)', display: 'flex',
              flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, color: 'var(--text-muted)',
              font: '400 11px/14px var(--font-sans)', // kine-allow: ref canvas-node-spec.html (no exact type class)
            }}
          >
            <Icon name="plus" size={16} />
            Add
          </div>
        </div>
        <span className="k-field__help">Add as many as you need. The locked {p.locked} sheet is attached automatically.</span>
      </div>
      <div className="k-section">
        <div className="k-overline">Generation</div>
        <div className="k-prop">
          <span className="k-prop__label">Model</span>
          <span className="k-prop__value">Nano Banana</span>
        </div>
        <div className="k-prop">
          <span className="k-prop__label">Skills</span>
          <span style={{ display: 'flex', gap: 6 }}>
            <span className="k-mini k-mini--on">Sheet rules</span>
          </span>
        </div>
        <div className="k-prop">
          <span className="k-prop__label">Output</span>
          <span className="k-prop__value">{p.output}</span>
        </div>
      </div>
      <div style={{ padding: '14px 16px', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button">
          Cancel
        </button>
        <button className="k-btn k-btn--primary k-btn--sm" type="button">
          <Icon name="sparkle" size={15} />
          Generate sheet
        </button>
      </div>
    </div>
  );
}

function UploadPanel() {
  return (
    <div style={PANEL}>
      <div className="k-inspector__head" style={{ borderBottom: '1px solid var(--border)' }}>
        <span style={{ color: 'var(--text-secondary)' }}>
          <Icon name="upload" size={17} />
        </span>
        <span className="k-inspector__title">Upload sheet</span>
      </div>
      <div className="k-section">
        <div className="k-field">
          <label className="k-field__label">Name</label>
          <div className="k-input">
            <input defaultValue="Suit" aria-label="Name" />
          </div>
        </div>
        <div
          className="body-sm"
          style={{
            border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-md)', padding: 20, display: 'flex',
            flexDirection: 'column', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', textAlign: 'center',
          }}
        >
          <Icon name="upload" size={26} />
          <div>Choose a sheet from this computer</div>
          <div style={{ color: 'var(--text-muted)', fontSize: 12 /* kine-allow: ref canvas-node-spec.html (size only, no type class) */ }}>
            PNG or JPG. One image holding every view.
          </div>
          <button className="k-btn k-btn--secondary k-btn--sm" type="button">
            <Icon name="folder" size={15} />
            Choose file
          </button>
        </div>
      </div>
      <div className="k-section">
        <div className="k-overline">Selected file</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ width: 96, height: 48, borderRadius: 'var(--radius-xs)', overflow: 'hidden' }}>
            <SheetPlaceholder kind="character" size={{ width: 96, height: 48 }} />
          </div>
          <div>
            <div className="k-code">ali_suit_sheet.png</div>
            <div className="k-node__sub" style={{ marginTop: 4 }}>
              2048 × 1024 · copied into the project folder
            </div>
          </div>
        </div>
      </div>
      <div style={{ padding: '14px 16px', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button">
          Cancel
        </button>
        <button className="k-btn k-btn--primary k-btn--sm" type="button">
          <Icon name="check" size={15} />
          Add
        </button>
      </div>
    </div>
  );
}

export default function CanvasNodeSpec() {
  const sheets = ['ali', 'ticket', 'ferryDeck'].map((k) => SHEETS.find((s) => s.key === k)).filter((s) => s !== undefined);
  return (
    <div
      data-theme="dark"
      style={{ width: 1480, height: 2680, background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-sans)', overflow: 'hidden', position: 'relative' }}
    >
      <div style={{ paddingBottom: 40, overflow: 'hidden' }}>
        <section style={SECTION}>
          <SectionHead
            title="Kine canvas: node specification"
            text="Exact node set for the project canvas. Real content, sizes and states. The pipeline artboard shows how they connect; the app artboard shows the working view at 100%."
          />
          <table className="body-sm" style={{ borderCollapse: 'collapse', width: 1340 }}>
            <tbody>
              <tr style={{ color: 'var(--text-muted)', textAlign: 'left' }}>
                <th style={{ padding: '8px 12px 8px 0', width: 110 }}>Node</th>
                <th style={{ width: 70 }}>Width</th>
                <th style={{ width: 240 }}>Ports</th>
                <th>Content</th>
              </tr>
              {TABLE.map(([node, width, ports, content]) => (
                <tr key={node} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '10px 12px 10px 0', fontWeight: 600 }}>{node}</td>
                  <td className="k-code" style={{ display: 'table-cell' }}>
                    {width}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{ports}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{content}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul
            style={{
              margin: '20px 0 0', paddingLeft: 18, color: 'var(--text-secondary)', maxWidth: 1100,
              font: '400 13px/22px var(--font-sans)', // kine-allow: ref canvas-node-spec.html (no exact type class)
            }}
          >
            {RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
        <section style={SECTION}>
          <SectionHead
            title="Sheets: character, prop, location"
            text="Three sheet types, each with its own variants. Every variant is one image. Add a variant by generating it with AI or by uploading an existing image. Both paths end in the same sheet, which the user reviews and locks."
          />
          <div style={ROW}>
            {sheets.map(({ key, ...s }) => {
              const c = SHEET_CAPTIONS[key];
              if (c === undefined) return null;
              return (
                <Specimen key={key} width={280} height={c.height} caption={<Caption width={280} title={c.title} text={c.text} />}>
                  <SheetNodeView {...s} position={{ x: 0, y: 0, height: c.height }} />
                </Specimen>
              );
            })}
          </div>
          <div style={ROW}>
            {EMPTY_SHEETS.map(({ caption, text, ...s }) => (
              <Specimen key={s.name} width={280} height={266} caption={<Caption width={280} title={caption} text={text} />}>
                <SheetNodeView {...s} position={{ x: 0, y: 0, height: 266 }} />
              </Specimen>
            ))}
            <Specimen
              width={280}
              height={96}
              caption={<Caption width={280} title="+ Look / + Variant menu" text="Opens from the dashed chip on any sheet node. Same two choices for all three types." />}
            >
              <div style={{ ...PANEL, width: 280 }}>
                <div className="k-menu" role="menu" style={{ boxShadow: 'none', border: 0 }}>
                  <button className="k-menu__item" role="menuitem" type="button">
                    <Icon name="sparkle" size={15} />
                    <span>Generate with AI</span>
                  </button>
                  <button className="k-menu__item" role="menuitem" type="button">
                    <Icon name="upload" size={15} />
                    <span>Upload sheet from this computer</span>
                  </button>
                </div>
              </div>
            </Specimen>
          </div>
          <div style={ROW}>
            {GENERATE_PANELS.map((p) => (
              <Specimen key={p.title} width={320} height={560} caption={<Caption width={320} title={p.caption} text={p.text} />}>
                <GeneratePanel {...p} />
              </Specimen>
            ))}
            <Specimen
              width={320}
              height={520}
              caption={
                <Caption
                  width={320}
                  title="Upload sheet"
                  text="File picker on the computer. The file is copied into the project folder. Locking works the same as for generated sheets."
                />
              }
            >
              <UploadPanel />
            </Specimen>
          </div>
        </section>
        <section style={SECTION}>
          <SectionHead title="Node states" text="Shown in the header badge and the frame. Same for every node type." />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px 24px' }}>
            {NODE_STATES.map((n) => (
              <Specimen
                key={n.title}
                width={260}
                height={112}
                caption={<div style={{ ...CAPTION_TEXT, width: 260, marginTop: 8 }}>{n.text}</div>}
              >
                <NodeFrame
                  kind="sheet"
                  position={{ x: 0, y: 0 }}
                  ports={{ in: true, out: true }}
                  icon="film"
                  title={n.title}
                  badge={n.badge}
                  {...(n.frame === undefined ? {} : { frame: n.frame })}
                >
                  <div className="k-node__body">
                    <div className="k-node__line">Node body</div>
                  </div>
                </NodeFrame>
              </Specimen>
            ))}
          </div>
        </section>
        <section style={SECTION}>
          <SectionHead
            title="Video card: every state"
            text="Card is 160 × 193 px: poster 142 × 80 (16:9), shot id, two-line prompt, reference avatars, model quality."
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '28px 24px' }}>
            {CARD_STATES.map(({ card, caption, text }) => (
              <div key={caption}>
                <VideoCard {...card} />
                <div style={{ width: 172, marginTop: 8 }}>
                  <div style={{ ...CAPTION_TITLE, color: 'var(--text)' }}>{caption}</div>
                  <div style={{ ...CAPTION_TEXT, marginTop: 2 }}>{text}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
