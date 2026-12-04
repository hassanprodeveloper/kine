// V10-T01: the settings a case is run under. V10-T03 adds the others; `baseline` is every switch on.
import { EvalSettingSchema, type EvalSetting } from './config';

export const EVAL_SETTINGS: readonly EvalSetting[] = [
  EvalSettingSchema.parse({
    id: 'baseline',
    label: 'Baseline',
    hypothesis: null,
    stylePolicy: { inAssetImages: true, inVideoPrompts: true },
    promptSwitches: { ownershipSentences: true, constantsBlock: true },
  }),
];
