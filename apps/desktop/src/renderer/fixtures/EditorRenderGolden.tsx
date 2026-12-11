import { useEffect, useRef } from 'react';
import { defaultTextStyle, emptyEditorProject, type EditorElement } from '@kine/schema';
import { drawFrame } from '../editor/render/draw';
import { buildRenderScene } from '../editor/render/scene';
import { measureTextElement } from '../editor/render/text/measure';

// DL-134 (1): a fixed project drawn by the shared renderer on a 640 x 360 stage, for pixel checks in Chromium (E6-T01c).
const STAGE = { width: 640, height: 360 };
const base = { trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const, startTime: 0, duration: 1000 };
const identity = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 };
const TEXT = { x: 0, y: 400 };

const elements: EditorElement[] = [
  { ...base, id: 'rect', name: 'rect', type: 'graphic', definitionId: 'rectangle', params: { fill: '#ff0000' }, transform: { ...identity, x: -600 } }, // kine-allow: canvas pixel fixture value
  { ...base, id: 'star', name: 'star', type: 'sticker', stickerId: 'shapes:star' },
  { ...base, id: 'img', name: 'img', type: 'image', assetId: 'solid', transform: { ...identity, x: 600, scaleX: 0.4, scaleY: 0.4, rotate: 45 }, opacity: 0.5 },
  { ...base, id: 'txt', name: 'txt', type: 'text', content: 'Kine', transform: { ...identity, ...TEXT } },
];

function solidBitmap(): Promise<ImageBitmap> {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#00ff00'; // kine-allow: canvas pixel fixture value
  g.fillRect(0, 0, 64, 64);
  return createImageBitmap(c);
}

export default function EditorRenderGolden() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const project = emptyEditorProject();
    project.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements }];
    let live = true;
    void (async () => {
      const bitmap = await solidBitmap();
      const layer = document.createElement('canvas');
      layer.width = STAGE.width;
      layer.height = STAGE.height;
      const lctx = layer.getContext('2d')!;
      await drawFrame(lctx, buildRenderScene(project), 0, STAGE, { frame: async () => null, image: async () => bitmap });
      if (!live) return;
      // The stage is black under the frame (export does the same, E4-T03c).
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#000000'; // kine-allow: canvas pixel fixture value
      ctx.fillRect(0, 0, STAGE.width, STAGE.height);
      ctx.drawImage(layer, 0, 0);
      const m = measureTextElement({ content: 'Kine', style: defaultTextStyle(), canvasHeight: STAGE.height, ctx });
      const k = STAGE.height / 1080;
      const cx = STAGE.width / 2 + k * TEXT.x;
      const cy = STAGE.height / 2 + k * TEXT.y;
      const r = m.visualRect;
      canvas.dataset.textBox = JSON.stringify({ x: cx + r.left, y: cy + r.top, width: r.width, height: r.height });
      canvas.dataset.ready = 'true';
    })();
    return () => {
      live = false;
    };
  }, []);
  return <canvas ref={ref} width={STAGE.width} height={STAGE.height} aria-label="Render golden" data-testid="render-golden" />;
}
