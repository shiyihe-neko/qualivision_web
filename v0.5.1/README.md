# QualiVision v0.5.1 archive

A local-first video research prototype. Development branch: `codex/qualivision-development`.

## Run locally

Start the dev server from the parent directory. Open [v0.5.1](http://127.0.0.1:5173/v0.5.1/) in the same browser, host and port as your original project. This entry uses the original project storage keys. [v0.6](http://127.0.0.1:5173/) uses a separate project library. The archive shares dependencies, sample media and the legacy workspace with its parent.

## Saving and recovery

- Wait for **Saved locally** after committing changes. The time indicates the last successful local write or load. **Unsaved draft** marks work in progress. Save before changing tasks or tabs within the app. The browser may prompt on refresh or close when a coding draft or unsaved write remains.
- The library normally uses localStorage. When a write exceeds its quota, QualiVision writes a snapshot to IndexedDB before switching the localStorage pointer. A failed write leaves the previous snapshot available. An outdated tab warns about conflicting changes. Export edits before refreshing a stale tab.
- Use **Analysis → Save view** for settings and queries. Reloading a view recalculates results using current coding. Export result tables separately for a fixed record.
- **Export JSON** downloads a dated copy of the current project, including text, notes, codes, revisions and saved views. Use **Restore project backup** to import it. Keep the original recordings and binary attachments separately. Browser storage and downloaded JSON can contain sensitive transcripts. This prototype does not encrypt them or back them up on a server.

## Workspace (v0.5.1)

- On an interview, choose **+ Interview outcome** to include the same text across the participant’s tasks and in Compare. Removing it from Outcomes keeps the text and annotations. In a batch, choose **Interview outcome** for the same effect.
- Open **Coding → New code** or **Edit code** to revise the shared codebook. To reassign only one excerpt, use the code selector on its Evidence card or under **Codes & notes**.

[Open the synthetic workspace](http://127.0.0.1:5173/?study=color&view=workspace) or [preview two sample recordings](docs/screenshots/workspace-multiple.png).

- Pick a participant and task. Use **+ Camera** for another view of the same session. Set its offset if the recordings started at different times. Keep independent attempts in separate sessions.
- Use **Add outcome** below the player to attach one submission to a recording, the task, or the participant across tasks. Scopes can coexist. The task submission holds clip links and supplies trial-level palette metrics.
- Select a phrase in a transcript or interview to code it or save a note. A timed script supports static reading and playback following. **+ Below** puts the same text above Coding. Text annotations stay separate from video duration measures.
- **General notes** follow the participant across tasks. **Time notes** use the selected recordings and the time when typing starts. Add an optional end, then save. Click a saved timestamp to return to that point or range.
- **Replace** shows a confirmation before clearing dependent records. Replacing the only recording also clears its task submission. With multiple cameras, shared clips and time notes retain their remaining sources. Participant submissions and general notes survive recording changes. Replacing a script clears its annotations. Adding a transcript creates another source. Originals on disk remain intact.

## Participant folders and assignment

[Open a non-saving 400-file rehearsal](http://127.0.0.1:5173/?demo=assignment). Set D03 to Contrast, Freestyle, Theme. The six waiting files become eligible. Compare **By task** and **By order** in Review. The demo repeats eight synthetic source sets across forty fictitious IDs and does not change the study.

### Run the same example with files

1. Extract [assignment-400.zip](../public/samples/assignment-400.zip). Create a new project. Choose **Participants → Import participant folders → Group / Participant**, then choose the extracted **Color Study** folder. Leave orders.tsv outside that folder.
2. Enter **Freestyle, Contrast, Theme** as the tasks. In D01, assign each take1–3 MP4 to Recording and each matching SRT to Transcript. Choose Order 1, 2, or 3 by take number for both. Set each task-named TXT to HEX palette and the corresponding task by name. Check that interview.txt is an Interview script.
3. **Apply matching paths** fills only unassigned slots that have identical relative paths. Check subsequent people individually when their paths differ. This example fills 351 slots in addition to the nine set by hand and 40 interview defaults.
4. **Task & order → Paste orders from a spreadsheet** accepts the contents of orders.tsv. Paste one line per ID without a header, using commas or tabs. After the ID, include the condition when one person has multiple conditions, then each task once in actual order. Unique initials also work. Unknown order stays empty. Position is local to the participant and condition in this batch.
5. **Review → Import batch** adds 40 people, 120 trials and 40 participant-level interviews. **Participants → Trial matrix** switches between task and execution order, exports a CSV, and accepts a missing recording, SRT/VTT or outcome. Use Replace in Workspace to change an existing recording and clear its dependent records. A new batch appends attempts and never replaces earlier ones.

### Other layouts and limits

- Select the parent directory directly above the displayed layout. Supported layouts are person, group/person, person/task, person/condition, person/condition/task and group/person/task. Keep administrative files outside the chosen folder. For a repeated ID, use **Edit ID** for group-local collisions or confirm that both records represent one person. A shared interview can sit directly in the person's folder.
- Use one task per distinct name within each person and condition in a batch. For a repeated attempt, import a second batch. Assign one primary Recording and any simultaneous views as Additional camera. A trial can also include a transcript, a submitted file and an optional HEX list. Assign shared work as Participant outcome.
- Unresolved sources stay in **Save draft**. There is one draft per project. Importing complete blocks keeps every file of each unresolved participant/condition together in the draft. The latest batch can be undone until another project edit or reload. Existing project backups do not include local file binaries.
- **Online files** accepts six tab-separated fields per line in this order: participant ID, condition, task, role, filename with extension, direct HTTPS URL. The condition and task may be blank. Supported roles are recording, camera, transcript, interview, interview-outcome, outcome, shared, palette, reference and pending. This route downloads local copies using anonymous browser requests. It requires file access and cross-origin permission. It does not connect cloud accounts, save URLs or stream remote videos. Keep copies of your originals. Text, JSON and CSV are read as text with a 2 MB limit per file.
- An outcome alone creates a static trial. It has no measured duration or coding timeline. Compare and Analysis retain execution position independently of attempt number. No order is inferred from filenames or directory sorting.

## Color Study

Open [Color Study](http://127.0.0.1:5173/?study=color) for the synthetic example. It has eight illustrative participants and 24 simulated, silent recordings, three tasks and four tool labels. The recordings use a generic editor, not a recreation of the four tools. They are not participant data or study results.

1. In **Compare**, select P01 and P04 under Freestyle, then **Compare (2)**. Each submission has a separate clock. Click 00:09 or 00:15 to review a linked decision. Toggle Following to read the transcript without scrolling.
2. **Workspace** opens that case at the current time. The chain icon links a coded clip to its submission. Use **Add code** to interpret the same clip in another stream. In **Codebook**, type a new stream name when creating a code.
3. In **Analysis**, choose a stream and a coding measure. Selecting a source observation opens its clips and submission. SQL table `coding` includes streams and submission links. The exported observation table contains the final palette, note and linked clip IDs.
4. **New project → Color study** creates an empty study with the four streams. Extract [the example](../public/samples/color-folders.zip) and use **Single session** to import Freestyle as a batch. Use one task and condition per batch. Reusing the participant ID adds a session. Each participant folder can contain screen.mp4, screen.srt, palette.txt (six-digit HEX separated by spaces or commas) and one final image or PDF named final.png or final.pdf. Other reference files remain available. Use the pencil in Compare to attach a different submission or enter colors, including for older projects.

In the original single-session importer the comparison unit is an observation within a recorded session. A reference-only folder creates no artificial timeline. The submission is static and can link to several clips in that observation. Time is observation duration. Contrast is the minimum sRGB luminance contrast ratio against white. RGB gap is the minimum Euclidean distance on 8-bit sRGB channels, not perceptual color difference. Use Fields & tags for additional imported numeric measures.

Run `python3 scripts/palette-demo.py` with FFmpeg and the configured font to regenerate the fixtures.

## Start exploring

1. In the task study, play P01/O01 and check both cameras. The context camera has a +2-second offset.
2. Click a point-event code, or select a duration code and save its start/end times.
3. Edit a definition in **Codebook**, add a reason, and inspect its history.
4. Compare conditions, tasks, or participants in **Analysis**, then trace a result back to video evidence.
5. In **Participants**, import participant folders or open **Show tables & metrics** to import `public/samples/task-performance.csv` and inspect ID matching.

For the new folder workflow, create a blank project, extract `public/samples/participant-folder-example.zip`, then use **Single session** to import `json-config` as a **Batch folder** with tags `json, config`. See the [participant import workflow](docs/PARTICIPANT_WORKFLOW.md) for source roles and interaction checks.

See the [prototype usage and testing guide](docs/PROTOTYPE_GUIDE.md), also available inside the interface under **Guide**.

## Implemented prototype features

- Participant/session and task/condition sample projects; new projects start empty, ready for participant folders.
- Batch or single participant folder imports, role review, individual/bulk tag add/remove/replace, unlimited AND tag selection shared across data/workspace/analysis, saved tag intersections, and tag comparisons, and persistent browser file storage.
- A configurable material board: add, remove, solo, reorder, and change layout for task videos, audio, images, PDFs, and downloadable references.
- Multiple task recordings, camera offsets, a shared timeline, and audio-only tasks. Interviews play on an independent clock. Recording cards own their transcripts. Interviews, designs, and notes share Supplementary materials; non-video references can open on either side.
- Named SRT/VTT sidecars automatically attach to their recording, with source-time offset conversion. Scripts can also be uploaded or AI-generated from a recording card; independent interview text stays static. Text edits and material annotations are shared between both areas.
- Coding scoped to all task views or a selected subset, with source links on each evidence item and source filtering.
- Point events and duration segments; evidence with multiple labels and notes; code definitions, hierarchy, archiving, and revisions.
- Interface controls for participants, sessions, duration, tasks, conditions, and observation ranges.
- CSV imports with explicit scope, granularity, join keys, duplicate/unknown-key checks, and missing values.
- Configurable comparisons, two weighting rules, evidence navigation, Vega-Lite DSL, read-only SQL, saved views, and SVG/CSV exports.
- JSON backup/restore; unreviewed coding is distinguished from observed zero events.
- Custom HTTP AI adapter configuration, connection testing, and transcription with explicit confirmation and response validation.

## AI scope

The custom adapter implements `GET /health` and `POST /transcribe`. Requests include recording_id and time_reference="recording"; response segments use original media seconds. Provider-specific APIs need an adapter that translates this protocol and processes the media audio. The API key is kept only in the current tab memory and is excluded from saved configuration.

```sh
npm run ai:mock
```

Use `http://localhost:8787` and model `demo`. The development mock returns fixed text for protocol testing; **it performs no AI inference**. Coding-suggestion settings save preferences only. Suggestion generation is not implemented yet.

## Development checks

```sh
npm test
npm run build
npm run samples:generate
```

The sample videos are included. To regenerate them, adapt the FFmpeg and font paths in `scripts/generate-demo-media.py` to your environment.

## Current boundaries

This is a single-user, local prototype. Cloud/spreadsheet sync, collaboration, arbitrary schema inference, group-interaction attribution, bulk reassignment after code splits/merges, and historical statistics are not implemented. Observations in the same session must not overlap; coding intervals may overlap.

Imported files are stored in IndexedDB and survive refresh in the same browser/origin. Clearing browser data removes that local copy. Project JSON backups include metadata, coding, and editable text, but exclude binary media and API keys. Keep original participant folders; another browser cannot resolve this browser's file references. Task recordings and unavailable reference files can be relinked. Portable binary project archives are not implemented yet.

## Interface language

The interface, built-in sample studies, sample transcripts, and guides use English. Previously saved built-in sample labels are migrated without changing IDs, time ranges, or assignments. Custom projects and user-authored content retain their original language.
