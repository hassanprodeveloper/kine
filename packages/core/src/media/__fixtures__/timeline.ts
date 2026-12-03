import type { Timeline } from '../edl';

export const fixture = (fps: 24 | 25 | 30 = 24): Timeline => ({
  title: 'Kine Demo',
  fps,
  events: [
    { clipFile: 'S01_SH01_T01.mp4', reel: 'S0120101', durationFrames: 120, sceneLabel: 'Scene 1' },
    { clipFile: 'S01_SH02_T02.mp4', reel: 'S0120202', durationFrames: 96, sceneLabel: 'Scene 1' },
    { clipFile: 'S02_SH03_T02.mp4', reel: 'S0220302', durationFrames: 48, sceneLabel: 'Scene 2' },
  ],
});
