import type { Timeline } from './edl';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** FCPXML 1.10; scene markers sit inside each scene's first asset-clip (markers are not allowed in the spine). */
export function writeFcpxml(t: Timeline): string {
  const fd = (frames: number) => `${frames}/${t.fps}s`;
  const total = t.events.reduce((a, e) => a + e.durationFrames, 0);
  let off = 0;
  let prev: string | undefined;
  const assets = t.events.map((e, i) => `    <asset id="a${i + 1}" name="${esc(e.clipFile)}" start="0s" duration="${fd(e.durationFrames)}" hasVideo="1" format="r1">\n      <media-rep kind="original-media" src="./${esc(e.clipFile)}"/>\n    </asset>`);
  const clips = t.events.map((e, i) => {
    const head = `          <asset-clip name="${esc(e.clipFile)}" ref="a${i + 1}" offset="${fd(off)}" start="0s" duration="${fd(e.durationFrames)}"`;
    off += e.durationFrames;
    const marker = e.sceneLabel !== prev ? `\n            <marker start="0s" duration="${fd(1)}" value="${esc(e.sceneLabel)}"/>\n          </asset-clip>` : null;
    prev = e.sceneLabel;
    return marker ? `${head}>${marker}` : `${head}/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="Kine ${t.fps}p" frameDuration="1/${t.fps}s"/>
${assets.join('\n')}
  </resources>
  <event name="${esc(t.title)}">
    <project name="${esc(t.title)}">
      <sequence format="r1" duration="${fd(total)}" tcStart="3600s" tcFormat="NDF">
        <spine>
${clips.join('\n')}
        </spine>
      </sequence>
    </project>
  </event>
</fcpxml>
`;
}
