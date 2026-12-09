// Contract test: mediabunny 1.66.5 probes an mp4 (demux/metadata path, node, no WebCodecs).
// API read from apps/desktop/node_modules/mediabunny/dist/modules/src/{input,source,input-format,input-track}.d.ts
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny'
import { expect, it } from 'vitest'
// Vite inlines the fixture as a data URL (the renderer lint bans node:fs).
import clipUrl from '../../../../../../tooling/fake-provider/media/clip.mp4?inline'

it('probes clip.mp4', async () => {
  const buf = await (await fetch(clipUrl)).arrayBuffer()
  const input = new Input({ source: new BufferSource(buf), formats: ALL_FORMATS })
  const format = await input.getFormat()
  const duration = await input.computeDuration()
  const v = await input.getPrimaryVideoTrack()
  expect(format.mimeType).toContain('mp4')
  expect(duration).toBeGreaterThan(0)
  expect(v).not.toBeNull()
  expect(v!.displayWidth).toBeGreaterThan(0)
  expect(v!.displayHeight).toBeGreaterThan(0)
  expect(typeof v!.codec).toBe('string')
  // measured values
  expect(format.name).toBe('MP4')
  expect(duration.toFixed(3)).toBe('2.000')
  expect(v!.displayWidth).toBe(640)
  expect(v!.displayHeight).toBe(360)
  expect(v!.codec).toBe('avc')
  expect(await v!.getCodecParameterString()).toBe('avc1.64001e')
})
