// Local transcription models (E8-T01b, DL-134 (8), Q-E8-1 ruling in docs/editor/DECISIONS.md: ENGINE-TRANSFORMERS, q4 files).
// Every repo, revision, path, byte count and sha256 below is copied from docs/editor/research/transcription.md
// § (3) Models ("File set per model" and the per-repo tables). Model IDs and sizes live only here (AGENTS.md Grounding).
// whisper-medium is dropped: its repo returns HTTP 401 (research (3) "onnx-community/whisper-medium", ruling item 3).
// A file without `sha256` is a small non-LFS file: the API gives only a git SHA-1 (research U3), so it is checked by byte size
// and fetched only from the pinned-commit URL (ruling item 4).
import type { TranscribeModelId } from '@kine/schema';

export interface ModelFile {
  path: string;
  bytes: number;
  /** Present on LFS files (the LFS oid is the file's sha256). */
  sha256?: string;
}

export interface ModelManifestEntry {
  id: string;
  name: string;
  description: string;
  repo: string;
  /** Hub commit sha the files are pinned to. */
  revision: string;
  files: ModelFile[];
  totalBytes: number;
}

export const DEFAULT_TRANSCRIBE_MODEL_ID: TranscribeModelId = 'whisper-small'; // research (3): upstream DEFAULT_TRANSCRIPTION_MODEL

/** Research "Download hosts": first request goes to huggingface.co; redirect hops may go to hf.co hosts (U4: exact targets UNVERIFIED, so the suffix rule). */
export const ALLOWED_MODEL_HOSTS = ['huggingface.co', 'hf.co'] as const;

export function isAllowedModelHost(host: string): boolean {
  const h = host.toLowerCase();
  return ALLOWED_MODEL_HOSTS.some((a) => h === a || h.endsWith('.' + a));
}

export const TRANSCRIBE_MODELS: readonly ModelManifestEntry[] = [
  {
    id: 'whisper-tiny',
    name: 'Tiny',
    description: 'Fastest, least accurate. Good for quick drafts. Base model openai/whisper-tiny (Apache-2.0).',
    repo: 'onnx-community/whisper-tiny',
    revision: 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7',
    files: [
      { path: 'config.json', bytes: 2243 },
      { path: 'generation_config.json', bytes: 3772 },
      { path: 'preprocessor_config.json', bytes: 339 },
      { path: 'tokenizer.json', bytes: 2480466 },
      { path: 'tokenizer_config.json', bytes: 282683 },
      { path: 'onnx/encoder_model_q4.onnx', bytes: 9020667, sha256: '45a55cedf1ff46606520f5938ed40c94bd4f6b38beb2a646eed8636225342488' },
      { path: 'onnx/decoder_model_merged_q4.onnx', bytes: 86713702, sha256: 'a7573efde84f7d018d59e50e7f860c03e26623d68e23eb6037b76135367e72eb' },
    ],
    totalBytes: 98503872,
  },
  {
    id: 'whisper-small',
    name: 'Small',
    description: 'Balanced speed and accuracy. Base model openai/whisper-small (Apache-2.0).',
    repo: 'onnx-community/whisper-small',
    revision: '36050c46d777d46dc4b5f43f6d90574fc38f8732',
    files: [
      { path: 'config.json', bytes: 2227 },
      { path: 'generation_config.json', bytes: 3893 },
      { path: 'preprocessor_config.json', bytes: 339 },
      { path: 'tokenizer.json', bytes: 2480466 },
      { path: 'tokenizer_config.json', bytes: 282683 },
      { path: 'onnx/encoder_model_q4.onnx', bytes: 66182104, sha256: '9f088ad0fe15ba2cf094c9fb22ac7fe1111fc9ef317c1e4d1f6a3bca38a931ba' },
      { path: 'onnx/decoder_model_merged_q4.onnx', bytes: 233149327, sha256: '795c61b344576719c2b249cc9911c78b4cc552c8c6a5407be21a3380a0791b13' },
    ],
    totalBytes: 302101039,
  },
  {
    id: 'whisper-large-v3-turbo',
    name: 'Large v3 Turbo',
    description: 'Most accurate, slowest, largest download. Base model openai/whisper-large-v3-turbo (MIT).',
    repo: 'onnx-community/whisper-large-v3-turbo',
    revision: '360ebcde2559d60bb474678be3c1de9ef347d01a',
    files: [
      { path: 'config.json', bytes: 1332 },
      { path: 'generation_config.json', bytes: 3897 },
      { path: 'preprocessor_config.json', bytes: 340 },
      { path: 'tokenizer.json', bytes: 2480617 },
      { path: 'tokenizer_config.json', bytes: 282843 },
      { path: 'onnx/encoder_model_q4.onnx', bytes: 424942775, sha256: '7e64b20dd7b556cb7a2c1c65d9fbf31af985323c006f993d2a9dd10083547d78' },
      { path: 'onnx/decoder_model_merged_q4.onnx', bytes: 334147222, sha256: '8b933ac24074a24a1635084d06a4ed37e387ef22d980f184a5fc27418e9ceeb8' },
    ],
    totalBytes: 761859026,
  },
];
