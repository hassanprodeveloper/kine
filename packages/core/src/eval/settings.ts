// V10-T01/T03: the settings a case is run under. `baseline` is every switch on; each other setting is one switch group away from it.
import { EvalSettingSchema, type EvalSetting } from './config';

export const HYPOTHESES = {
  H1: 'Style text placement (DL-104 (4))',
  H2: 'Ownership sentences (DL-113 (2))',
  H3: 'Scene constants block (DL-112, DL-113 (2))',
} as const;

const make = (id: string, label: string, hypothesis: EvalSetting['hypothesis'], over: { inAssetImages?: boolean; inVideoPrompts?: boolean; ownershipSentences?: boolean; constantsBlock?: boolean }): EvalSetting =>
  EvalSettingSchema.parse({
    id,
    label,
    hypothesis,
    stylePolicy: { inAssetImages: over.inAssetImages ?? true, inVideoPrompts: over.inVideoPrompts ?? true },
    promptSwitches: { ownershipSentences: over.ownershipSentences ?? true, constantsBlock: over.constantsBlock ?? true },
  });

export const EVAL_SETTINGS: readonly EvalSetting[] = [
  make('baseline', 'Baseline', null, {}),
  make('style_assets_only', 'Style in asset images only', 'H1', { inVideoPrompts: false }),
  make('style_video_only', 'Style in video prompts only', 'H1', { inAssetImages: false }),
  make('style_none', 'No style text', 'H1', { inAssetImages: false, inVideoPrompts: false }),
  make('ownership_off', 'No ownership sentences', 'H2', { ownershipSentences: false }),
  make('constants_off', 'No scene constants block', 'H3', { constantsBlock: false }),
];
