// E8-T01c, DECISIONS Q-E8-1 (2): @huggingface/transformers depends on sharp, whose libvips binaries are LGPL-3.0-or-later.
// Transcription loads no images, so the dependency is dropped here; scripts/ASR tests prove the pipeline loads without it.
module.exports = {
  hooks: {
    readPackage(pkg) {
      if (pkg.name === '@huggingface/transformers' && pkg.dependencies) delete pkg.dependencies.sharp;
      return pkg;
    },
  },
};
