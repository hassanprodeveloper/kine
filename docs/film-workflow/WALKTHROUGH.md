# Walkthrough manifest (V11-T02)

The headless run `packages/core/src/walkthrough/walkthrough.test.ts` dispatches exactly the commands below, in this order. Source: `packages/core/src/walkthrough/manifest.ts`; a test keeps this file, the manifest, the command list and the run in step. A card that adds a stage or command adds its entry in both places.

## project

- `project.create`
- `project.open`

## script

- `script.paste`
- `treatment.write`
- `script.approve`
- `script.review`

## scenes

- `scene.approve`

## scene

- `scene.writeBible`
- `scene.writePlan`
- `scene.confirmPlan`
- `scene.reopenPlan`

## shot

- `scene.generateVideos`
- `shot.setCuts`
- `scene.pack`
- `shot.writePrompts`
- `media.import`
- `take.runQc`
- `take.review`
- `take.writeEndState`
- `take.approve`

## sound plan

- `scene.writeSoundPlan`

## director review

- `director.review`

## Excluded

Each command here would spend, need a provider, open an OS dialog, destroy data outside the run, or is outside the script-to-shots pipeline (own unit test).

| Command | Reason |
|---|---|
| `card.generate` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `sheet.generate` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `shots.generateDrafts` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `scene.runFixRound` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `scene.recheckFixRound` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `studio.generate` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `take.revise` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `take.contentRewrite` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `card.createKeyframe` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `attempt.retry` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `attempt.confirmUnknown` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `export.takes` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `export.timeline` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `export.retryDelivery` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `take.finalize` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `shots.finalizeApproved` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `app.pickDirectory` | opens an OS dialog, the shell or the file manager; headless has none |
| `app.revealDataFolder` | opens an OS dialog, the shell or the file manager; headless has none |
| `media.reveal` | opens an OS dialog, the shell or the file manager; headless has none |
| `export.reveal` | opens an OS dialog, the shell or the file manager; headless has none |
| `export.chooseDestination` | opens an OS dialog, the shell or the file manager; headless has none |
| `shell.openUrl` | opens an OS dialog, the shell or the file manager; headless has none |
| `llm.openLogin` | opens an OS dialog, the shell or the file manager; headless has none |
| `llm.detect` | opens an OS dialog, the shell or the file manager; headless has none |
| `llm.setPath` | opens an OS dialog, the shell or the file manager; headless has none |
| `project.locate` | opens an OS dialog, the shell or the file manager; headless has none |
| `project.import` | opens an OS dialog, the shell or the file manager; headless has none |
| `project.exportFolder` | opens an OS dialog, the shell or the file manager; headless has none |
| `sheet.upload` | opens an OS dialog, the shell or the file manager; headless has none |
| `skill.import` | opens an OS dialog, the shell or the file manager; headless has none |
| `provider.saveKey` | needs a provider key or the real Claude CLI |
| `provider.testAndSave` | needs a provider key or the real Claude CLI |
| `provider.testKey` | needs a provider key or the real Claude CLI |
| `llm.test` | needs a provider key or the real Claude CLI |
| `sheet.inspect` | needs a provider key or the real Claude CLI |
| `provider.removeKey` | needs a provider key or the real Claude CLI |
| `provider.resume` | needs a provider key or the real Claude CLI |
| `provider.updateSettings` | needs a provider key or the real Claude CLI |
| `script.generate` | needs a provider key or the real Claude CLI |
| `idea.expand` | needs a provider key or the real Claude CLI |
| `style.derive` | needs a provider key or the real Claude CLI |
| `sheet.writePrompt` | needs a provider key or the real Claude CLI |
| `scene.editWithClaude` | needs a provider key or the real Claude CLI |
| `take.analyzeIssue` | needs a provider key or the real Claude CLI |
| `take.reportIssue` | needs a provider key or the real Claude CLI |
| `project.trash` | destroys or moves data outside the run |
| `project.close` | destroys or moves data outside the run |
| `scene.delete` | destroys or moves data outside the run |
| `subject.delete` | destroys or moves data outside the run |
| `look.delete` | destroys or moves data outside the run |
| `skill.delete` | destroys or moves data outside the run |
| `credits.delete` | destroys or moves data outside the run |
| `storage.deleteUnselectedTakes` | destroys or moves data outside the run |
| `storage.purgeProxies` | destroys or moves data outside the run |
| `export.cancel` | destroys or moves data outside the run |
| `undo` | destroys or moves data outside the run |
| `redo` | destroys or moves data outside the run |
| `scene.undoEdit` | destroys or moves data outside the run |
| `canvas.arrange` | not part of the script-to-shots pipeline; covered by its own unit test |
| `credits.upsert` | not part of the script-to-shots pipeline; covered by its own unit test |
| `credits.writeManifest` | not part of the script-to-shots pipeline; covered by its own unit test |
| `film.updateBrief` | not part of the script-to-shots pipeline; covered by its own unit test |
| `film.updateGuide` | not part of the script-to-shots pipeline; covered by its own unit test |
| `idea.skip` | not part of the script-to-shots pipeline; covered by its own unit test |
| `idea.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `issue.remember` | not part of the script-to-shots pipeline; covered by its own unit test |
| `lesson.approve` | not part of the script-to-shots pipeline; covered by its own unit test |
| `lesson.dismiss` | not part of the script-to-shots pipeline; covered by its own unit test |
| `lesson.promoteToApp` | not part of the script-to-shots pipeline; covered by its own unit test |
| `lesson.setEnabled` | not part of the script-to-shots pipeline; covered by its own unit test |
| `lesson.setUseAppLessons` | not part of the script-to-shots pipeline; covered by its own unit test |
| `lesson.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `look.create` | not part of the script-to-shots pipeline; covered by its own unit test |
| `look.lock` | not part of the script-to-shots pipeline; covered by its own unit test |
| `look.registerIdentity` | not part of the script-to-shots pipeline; covered by its own unit test |
| `look.setCrops` | not part of the script-to-shots pipeline; covered by its own unit test |
| `look.setVoiceRef` | not part of the script-to-shots pipeline; covered by its own unit test |
| `look.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `node.place` | not part of the script-to-shots pipeline; covered by its own unit test |
| `node.retry` | not part of the script-to-shots pipeline; covered by its own unit test |
| `node.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `onboarding.complete` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.rename` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.resume` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.setBenchmark` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.setCarryContinuity` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.setDraftDefault` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.setPreferences` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.setPromptSwitches` | not part of the script-to-shots pipeline; covered by its own unit test |
| `project.setVideoType` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.create` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.reopen` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.reorder` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.resume` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.setBible` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.setPlan` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.setSoundPlan` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.styleOverride` | not part of the script-to-shots pipeline; covered by its own unit test |
| `scene.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `script.duplicate` | not part of the script-to-shots pipeline; covered by its own unit test |
| `script.edit` | not part of the script-to-shots pipeline; covered by its own unit test |
| `sequence.merge` | not part of the script-to-shots pipeline; covered by its own unit test |
| `sequence.moveScene` | not part of the script-to-shots pipeline; covered by its own unit test |
| `sequence.split` | not part of the script-to-shots pipeline; covered by its own unit test |
| `sequence.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `settings.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `sheet.revise` | not part of the script-to-shots pipeline; covered by its own unit test |
| `shot.check` | not part of the script-to-shots pipeline; covered by its own unit test |
| `shot.create` | not part of the script-to-shots pipeline; covered by its own unit test |
| `shot.dismissStaleChain` | not part of the script-to-shots pipeline; covered by its own unit test |
| `shot.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `shot.updateMany` | not part of the script-to-shots pipeline; covered by its own unit test |
| `skill.duplicate` | not part of the script-to-shots pipeline; covered by its own unit test |
| `skill.save` | not part of the script-to-shots pipeline; covered by its own unit test |
| `skill.select` | not part of the script-to-shots pipeline; covered by its own unit test |
| `skill.setEnabled` | not part of the script-to-shots pipeline; covered by its own unit test |
| `studio.attach` | not part of the script-to-shots pipeline; covered by its own unit test |
| `studio.favorite` | not part of the script-to-shots pipeline; covered by its own unit test |
| `style.lock` | not part of the script-to-shots pipeline; covered by its own unit test |
| `style.setPolicy` | not part of the script-to-shots pipeline; covered by its own unit test |
| `style.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `subject.create` | not part of the script-to-shots pipeline; covered by its own unit test |
| `subject.update` | not part of the script-to-shots pipeline; covered by its own unit test |
| `take.select` | not part of the script-to-shots pipeline; covered by its own unit test |
| `take.setEndState` | not part of the script-to-shots pipeline; covered by its own unit test |
| `treatment.update` | not part of the script-to-shots pipeline; covered by its own unit test |
