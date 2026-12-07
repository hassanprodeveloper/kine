// Q-V9-3: universal media-check thresholds (every video type, `custom` included). No per-type override in V9.
export interface QcThresholds {
  /** A black stretch at least this long is an error; `pixelBlack` is blackdetect's `pix_th`. */
  black: { minSec: number; pixelBlack: number };
  /** |probed length - shot length| above this is an error. */
  durationToleranceSec: number;
  /** Integrated loudness outside target +- tolerance is a warning. */
  loudness: { targetLufs: number; toleranceLu: number };
  /** A gap at least this long below `noiseDb` is a warning. */
  silence: { minSec: number; noiseDb: number };
}

export const QC_THRESHOLDS: QcThresholds = {
  black: { minSec: 0.5, pixelBlack: 0.1 },
  durationToleranceSec: 0.5,
  loudness: { targetLufs: -16, toleranceLu: 3 },
  silence: { minSec: 1.0, noiseDb: -50 },
};
