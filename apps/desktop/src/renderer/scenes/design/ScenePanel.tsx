// Scene review right panel, `k-detail` (canvas-nodes.md "Scene review panel and approval"; R2, R4, R6).
// Markup, classes and inline styles from reference/scene-review.html (before approval) and scene-approved.html (after).
// Presentational: every value and handler comes from props.
import { Fragment, type ReactNode } from 'react';
import { Icon, ICONS } from '../../shell/icons';
import { Button, GridList, GridListItem, IconButton, Tab, TabList, TabPanel, Tabs, TextArea } from '../../ui/kit';
import css from './ScenePanel.module.css';

/** One run of the scene text; bold runs render as `<b>` inside `k-doc` (sluglines, character cues). */
export interface SceneTextRun {
  text: string;
  bold?: boolean;
}

/** A character, location or prop the scene uses, with its locked sheet image. */
export interface SceneAsset {
  id: string;
  name: string;
  /** Muted line under the name: "Looks the scene uses", "Location", "Prop". */
  sub: string;
  /** The look or variant the scene uses (`k-mini--on`). */
  look: string;
  /** False when the look used has no locked sheet yet: no "Locked" badge. Default true (the drawn state). */
  locked?: boolean;
  /** The sheet image, drawn inside the 150px framed thumbnail. */
  image: ReactNode;
  /** DL-89: pressing the row opens the subject's Element panel; absent in the static reference (no press target). */
  onOpen?: () => void;
}

/** One Edit with Claude request and Claude's reply, with the changed fields as chips (R2). */
export interface SceneEditExchange {
  id: string;
  request: string;
  reply: string;
  changed: readonly string[];
  /** True once Undo ran for it: the Undo button is left out (A-34). */
  undone?: boolean;
}

export interface ScenePanelProps {
  /** "S05 · Night crossing". */
  heading: string;
  approved: boolean;
  slugline: string;
  /** Estimated duration, character count, location (`k-mini` row). */
  facts: readonly string[];
  summary: string;
  sceneText: readonly SceneTextRun[];
  characters: readonly SceneAsset[];
  locationAndProps: readonly SceneAsset[];
  filmLook: string;
  /** Edit with Claude, shown before approval only. */
  exchanges: readonly SceneEditExchange[];
  /** Draws the Edit with Claude section before approval (default true). The live panel draws it from S4-T06. */
  withEdit?: boolean;
  draft: string;
  onDraftChange(value: string): void;
  onSend(): void;
  onUndo(exchangeId: string): void;
  onApprove(): void;
  /** ST-09: Reopen on an approved scene (opens its confirmation). */
  onReopen?(): void;
  /** ST-09: the stage strip, above the Edit with Claude section. */
  stageStrip?: ReactNode;
  onGenerateVideos(): void;
  /** ST-10: why Generate videos is disabled (`project.next` blockedBy), shown as its tooltip. */
  generateBlockedReason?: string;
  /** ST-10: the quote label of Generate videos when it is enabled (V2-T06), shown as its tooltip. */
  generateQuote?: string;
  /** C-08: the refusal of the last Generate videos press, shown under the button. */
  generateError?: string;
  /** C-09 (A-V17-T17-1): manual editing of the Scene tab; `form` replaces the slugline, facts and summary while `editing`. */
  sceneEdit?: { editing: boolean; form: ReactNode; onEdit(): void };
  onClose(): void;
  /** Q21: the Shots skill picker beside Generate videos (approved scene). */
  shotsSkill?: ReactNode;
  /** Q21: the Skills picker in the Edit with Claude section, left of Send. */
  editSkill?: ReactNode;
  /** V6-T05 (A-V6-T05-1): Scene / Bible / Plan tabs under the header. Without it the panel renders as before. `body` fills the panel on Bible and Plan. */
  tabs?: {
    active: ScenePanelTab;
    onChange(tab: ScenePanelTab): void;
    body: ReactNode;
  };
}

export type ScenePanelTab = 'Scene' | 'Bible' | 'Plan' | 'Sound';
export const SCENE_PANEL_TABS: readonly ScenePanelTab[] = ['Scene', 'Bible', 'Plan', 'Sound'];

function AssetBody({ asset }: { asset: SceneAsset }) {
  return (
    <>
      <div style={{ flex: 'none' }}>
        <div
          style={{
            background: 'var(--surface-inset)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
            width: 150,
          }}
        >
          {asset.image}
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            font: '500 13px/18px var(--font-sans)',
            color: 'var(--text)',
          }} // kine-allow: ref scene-review.html (500 13px/18px, no exact type class)
        >
          {asset.name}
        </div>
        <div className="k-node__sub" style={{ margin: '2px 0 6px' }}>
          {asset.sub}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {asset.look !== '' && <span className="k-mini k-mini--on">{asset.look}</span>}
          {asset.locked !== false && (
            <span className="k-badge k-badge--success">
              <Icon name="lock" size={12} strokeWidth={2} />
              Locked
            </span>
          )}
        </div>
      </div>
    </>
  );
}

function AssetList({ assets, label }: { assets: readonly SceneAsset[]; label: string }) {
  // DL-89: with `onOpen` the rows are one kit GridList (arrows move, Enter opens); the static fixtures keep plain rows.
  if (assets.some((a) => a.onOpen !== undefined)) {
    return (
      <GridList aria-label={label} layout="stack" selectionMode="none" className={`react-aria-GridList ${css['list'] ?? ''}`}>
        {assets.map((a) => (
          <GridListItem key={a.id} id={a.id} textValue={a.name} className={`react-aria-GridListItem ${css['row'] ?? ''}`} data-testid="scene-asset-row" {...(a.onOpen !== undefined ? { onAction: a.onOpen } : {})}>
            <AssetBody asset={a} />
          </GridListItem>
        ))}
      </GridList>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {assets.map((a) => (
        <div key={a.id} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <AssetBody asset={a} />
        </div>
      ))}
    </div>
  );
}

function EditWithClaude(p: Pick<ScenePanelProps, 'exchanges' | 'draft' | 'onDraftChange' | 'onSend' | 'onUndo' | 'editSkill'>) {
  return (
    <div className="k-section" style={{ gap: 12 }} data-scene="edit">
      <div className="k-overline">Edit with Claude</div>
      {p.exchanges.map((x) => (
        <Fragment key={x.id}>
          <div
            className="body-sm"
            data-scene="request"
            style={{
              alignSelf: 'flex-end',
              maxWidth: '85%',
              background: 'var(--brand-subtle)',
              color: 'var(--brand-text)',
              borderRadius: 12, // kine-allow: ref scene-review.html (12px radius, no exact token)
              padding: '8px 12px',
            }}
          >
            {x.request}
          </div>
          <div
            data-scene="reply"
            style={{
              border: '1px solid var(--border)',
              borderRadius: 12, // kine-allow: ref scene-review.html (12px radius, no exact token)
              padding: '10px 12px',
              background: 'var(--surface-card)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }} // kine-allow: ref scene-review.html (12px radius, no exact token)
          >
            <div className="body-sm" style={{ color: 'var(--text-secondary)' }}>
              {x.reply}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {x.changed.map((c) => (
                <span key={c} className="k-mini">
                  {c}
                </span>
              ))}
            </div>
            {x.undone === true ? null : (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="secondary" size="sm" onPress={() => p.onUndo(x.id)}>
                  Undo
                </Button>
              </div>
            )}
          </div>
        </Fragment>
      ))}
      <TextArea className={css['draft']} aria-label="Ask Claude to change this scene" placeholder="Ask Claude to change this scene" value={p.draft} onChange={p.onDraftChange} />
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <span className="k-node__sub" style={{ whiteSpace: 'normal', flex: 1 }}>
          Claude can edit the text, characters, looks and location of this scene only.
        </span>
        {p.editSkill}
        <Button variant="primary" size="sm" {...(p.editSkill === undefined ? {} : { style: { marginLeft: 8 } })} onPress={p.onSend}>
          <Icon name="arrowup" size={15} />
          <span>Send</span>
        </Button>
      </div>
    </div>
  );
}

export function ScenePanel(p: ScenePanelProps) {
  return (
    <aside className="k-detail" aria-label="Scene details">
      <div className="k-inspector__head">
        <span style={{ color: 'var(--text-secondary)' }}>
          <Icon name="film" size={17} />
        </span>
        <span className="k-inspector__title">{p.heading}</span>
        {p.approved ? (
          <span className="k-badge k-badge--success">
            <Icon name="check" size={12} strokeWidth={2} />
            Approved
          </span>
        ) : (
          <span className="k-badge">
            <Icon name="clock" size={12} strokeWidth={2} />
            Not approved
          </span>
        )}
        <IconButton aria-label="Close" icon={ICONS.x} onPress={p.onClose} />
      </div>
      {p.tabs === undefined ? (
        <>
          <div className={css['body']}>
            {p.sceneEdit?.editing === true ? (
              p.sceneEdit.form
            ) : (
              <div className="k-section">
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <div className="k-overline" style={{ flex: 1 }}>
                    Scene
                  </div>
                  {p.sceneEdit !== undefined && !p.approved ? (
                    <Button variant="quiet" size="sm" onPress={p.sceneEdit.onEdit}>
                      Edit
                    </Button>
                  ) : null}
                </div>
                <div className="k-code" style={{ fontWeight: 500, color: 'var(--text)' }}>
                  {p.slugline}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {p.facts.map((f) => (
                    <span key={f} className="k-mini">
                      {f}
                    </span>
                  ))}
                </div>
                <div
                  style={{
                    font: '400 13px/19px var(--font-sans)',
                    color: 'var(--text-secondary)',
                  }} // kine-allow: ref scene-review.html (400 13px/19px, no exact type class)
                >
                  {p.summary}
                </div>
              </div>
            )}
            <div className="k-section">
              <div className="k-overline">Scene text</div>
              <div className="k-doc" style={{ whiteSpace: 'pre-wrap', maxHeight: 112 }}>
                {p.sceneText.map((r, i) => (r.bold === true ? <b key={i}>{r.text}</b> : r.text))}
              </div>
            </div>
            <div className="k-section">
              <div className="k-overline">Characters</div>
              <AssetList assets={p.characters} label="Characters" />
            </div>
            <div className="k-section">
              <div className="k-overline">Location and props</div>
              <AssetList assets={p.locationAndProps} label="Location and props" />
            </div>
            <div className="k-section">
              <div className="k-overline">Style</div>
              <div className="k-prop">
                <span className="k-prop__label">Film look</span>
                <span className="k-prop__value">{p.filmLook}</span>
              </div>
            </div>
            {p.stageStrip}
            {p.approved ? (
              <div className="k-section" data-scene="lock-note">
                <div className="k-overline">Edit with Claude</div>
                <div className="k-node__line">
                  <Icon name="lock" size={13} />
                  Scene approved. Text, characters and looks are locked and cannot be changed.
                </div>
              </div>
            ) : p.withEdit === false ? null : (
              <EditWithClaude exchanges={p.exchanges} draft={p.draft} onDraftChange={p.onDraftChange} onSend={p.onSend} onUndo={p.onUndo} editSkill={p.editSkill} />
            )}
          </div>
          <div
            style={{
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--spacing-2)',
              borderTop: '1px solid var(--border)',
            }}
          >
            {p.approved ? (
              <>
                <div className={css['footerRow']}>
                  {p.shotsSkill}
                  <Button variant="primary" className={css['grow']} onPress={p.onGenerateVideos} {...(p.generateQuote === undefined ? {} : { 'aria-describedby': 'scene-generate-quote' })}>
                    <Icon name="film" size={15} />
                    <span>Generate videos</span>
                  </Button>
                </div>
                {p.generateQuote === undefined ? null : (
                  <div id="scene-generate-quote" className="k-node__sub" style={{ whiteSpace: 'normal' }}>
                    {p.generateQuote}
                  </div>
                )}
                {p.generateError === undefined ? null : (
                  <div className="k-field--error">
                    <div className="k-field__help" role="alert">
                      {p.generateError}
                    </div>
                  </div>
                )}
                <div className="k-node__sub" style={{ textAlign: 'center', whiteSpace: 'normal' }}>
                  Opens this scene&apos;s Shots node. Nothing is generated until you press Generate on a video card.
                </div>
                {p.onReopen ? (
                  <Button variant="secondary" onPress={p.onReopen}>
                    <Icon name="lock" size={15} />
                    <span>Reopen scene</span>
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <div className={css['footerRow']}>
                  <Button variant="primary" className={css['grow']} onPress={p.onApprove}>
                    <Icon name="check" size={15} />
                    <span>Approve scene</span>
                  </Button>
                  <Button variant="secondary" className={css['grow']} isDisabled aria-describedby={p.generateBlockedReason === undefined ? 'scene-generate-locked' : 'scene-generate-locked scene-generate-reason'}>
                    <Icon name="film" size={15} />
                    <span>Generate videos</span>
                  </Button>
                </div>
                <div id="scene-generate-locked" className="k-node__sub" style={{ whiteSpace: 'normal' }}>
                  Generate videos unlocks after you approve this scene.
                </div>
                {p.generateBlockedReason === undefined ? null : (
                  <div id="scene-generate-reason" className="k-node__sub" style={{ whiteSpace: 'normal' }}>
                    {p.generateBlockedReason}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      ) : (
        <Tabs selectedKey={p.tabs.active} onSelectionChange={(k) => p.tabs?.onChange(k as ScenePanelTab)} className={`react-aria-Tabs ${css['tabs'] ?? ''}`}>
          <TabList aria-label="Scene tabs" className={`react-aria-TabList ${css['tabList'] ?? ''}`}>
            {SCENE_PANEL_TABS.map((t) => (
              <Tab key={t} id={t} className={`react-aria-Tab ${css['tab'] ?? ''}`}>
                {t}
              </Tab>
            ))}
          </TabList>
          {SCENE_PANEL_TABS.map((t) => (
            <TabPanel key={t} id={t} className={`react-aria-TabPanel ${css['panel'] ?? ''}`}>
              {t === 'Scene' ? (
                <>
                  <div className={css['body']}>
                    {p.sceneEdit?.editing === true ? (
                      p.sceneEdit.form
                    ) : (
                      <div className="k-section">
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <div className="k-overline" style={{ flex: 1 }}>
                            Scene
                          </div>
                          {p.sceneEdit !== undefined && !p.approved ? (
                            <Button variant="quiet" size="sm" onPress={p.sceneEdit.onEdit}>
                              Edit
                            </Button>
                          ) : null}
                        </div>
                        <div className="k-code" style={{ fontWeight: 500, color: 'var(--text)' }}>
                          {p.slugline}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {p.facts.map((f) => (
                            <span key={f} className="k-mini">
                              {f}
                            </span>
                          ))}
                        </div>
                        <div
                          style={{
                            font: '400 13px/19px var(--font-sans)',
                            color: 'var(--text-secondary)',
                          }} // kine-allow: ref scene-review.html (400 13px/19px, no exact type class)
                        >
                          {p.summary}
                        </div>
                      </div>
                    )}
                    <div className="k-section">
                      <div className="k-overline">Scene text</div>
                      <div className="k-doc" style={{ whiteSpace: 'pre-wrap', maxHeight: 112 }}>
                        {p.sceneText.map((r, i) => (r.bold === true ? <b key={i}>{r.text}</b> : r.text))}
                      </div>
                    </div>
                    <div className="k-section">
                      <div className="k-overline">Characters</div>
                      <AssetList assets={p.characters} label="Characters" />
                    </div>
                    <div className="k-section">
                      <div className="k-overline">Location and props</div>
                      <AssetList assets={p.locationAndProps} label="Location and props" />
                    </div>
                    <div className="k-section">
                      <div className="k-overline">Style</div>
                      <div className="k-prop">
                        <span className="k-prop__label">Film look</span>
                        <span className="k-prop__value">{p.filmLook}</span>
                      </div>
                    </div>
                    {p.stageStrip}
                    {p.approved ? (
                      <div className="k-section" data-scene="lock-note">
                        <div className="k-overline">Edit with Claude</div>
                        <div className="k-node__line">
                          <Icon name="lock" size={13} />
                          Scene approved. Text, characters and looks are locked and cannot be changed.
                        </div>
                      </div>
                    ) : p.withEdit === false ? null : (
                      <EditWithClaude exchanges={p.exchanges} draft={p.draft} onDraftChange={p.onDraftChange} onSend={p.onSend} onUndo={p.onUndo} editSkill={p.editSkill} />
                    )}
                  </div>
                  <div
                    style={{
                      padding: '14px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 'var(--spacing-2)',
                      borderTop: '1px solid var(--border)',
                    }}
                  >
                    {p.approved ? (
                      <>
                        <div className={css['footerRow']}>
                          {p.shotsSkill}
                          <Button variant="primary" className={css['grow']} onPress={p.onGenerateVideos} {...(p.generateQuote === undefined ? {} : { 'aria-describedby': 'scene-generate-quote' })}>
                            <Icon name="film" size={15} />
                            <span>Generate videos</span>
                          </Button>
                        </div>
                        {p.generateQuote === undefined ? null : (
                          <div id="scene-generate-quote" className="k-node__sub" style={{ whiteSpace: 'normal' }}>
                            {p.generateQuote}
                          </div>
                        )}
                        {p.generateError === undefined ? null : (
                          <div className="k-field--error">
                            <div className="k-field__help" role="alert">
                              {p.generateError}
                            </div>
                          </div>
                        )}
                        <div className="k-node__sub" style={{ textAlign: 'center', whiteSpace: 'normal' }}>
                          Opens this scene&apos;s Shots node. Nothing is generated until you press Generate on a video card.
                        </div>
                        {p.onReopen ? (
                          <Button variant="secondary" onPress={p.onReopen}>
                            <Icon name="lock" size={15} />
                            <span>Reopen scene</span>
                          </Button>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <div className={css['footerRow']}>
                          <Button variant="primary" className={css['grow']} onPress={p.onApprove}>
                            <Icon name="check" size={15} />
                            <span>Approve scene</span>
                          </Button>
                          <Button variant="secondary" className={css['grow']} isDisabled aria-describedby={p.generateBlockedReason === undefined ? 'scene-generate-locked' : 'scene-generate-locked scene-generate-reason'}>
                            <Icon name="film" size={15} />
                            <span>Generate videos</span>
                          </Button>
                        </div>
                        <div id="scene-generate-locked" className="k-node__sub" style={{ whiteSpace: 'normal' }}>
                          Generate videos unlocks after you approve this scene.
                        </div>
                        {p.generateBlockedReason === undefined ? null : (
                          <div id="scene-generate-reason" className="k-node__sub" style={{ whiteSpace: 'normal' }}>
                            {p.generateBlockedReason}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className={css['body']}>{p.tabs?.body}</div>
              )}
            </TabPanel>
          ))}
        </Tabs>
      )}
    </aside>
  );
}
