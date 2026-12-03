# Home: independent generation

Home generates one image or one video without a project. Two layouts, same behavior. Artboards: "Kine home" (A, hero composer above history), "Kine home A empty", "Kine home B" (generate panel beside history), "Kine home B empty", "Kine home spec".

## Composer

- **Type switch:** Image or Video. It decides which models can be chosen.
- **Model:** a dropdown of models from providers that have a saved key, grouped by provider and filtered to the selected type. Providers without a key are not listed. The menu ends with Manage providers.
- **Options:** chips (A) or a form (B) built from the selected model: aspect ratio, duration, resolution, audio, image count, size, seed. Changing the model replaces them; an unsupported value falls back to the default and shows a toast.
- **References:** a horizontal, scrollable strip above the prompt. Tiles for images, video (poster with play icon) and audio (waveform), each with a tag and a remove button, plus an Add tile. The counter shows the model's limits. The tag menu offers First frame, Last frame, Reference and Remove; first and last frame appear only when the model supports them and each is used once.
- **Refine with Claude:** optional. When on, the history card starts in Refining prompt.
- **Send:** creates the history card immediately, then submits.

## History

- Newest first. Header: title, count, type filter (All, Images, Videos) and a Favorites toggle that combines with the type filter.
- Card: poster with status badge, favorite star (ready cards only), duration or Image label, prompt (2 lines), model and options, relative time.
- States: Refining prompt, Submitting, Waiting, Generating (elapsed time), Downloading (percent), Ready, Failed (error and Retry), Paused (offline, not an error), Unknown (check status before retrying).
- Empty history: how it works (three steps) and a New project button. Home is not a project: results are saved in History on this computer.
