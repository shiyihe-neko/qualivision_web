# Participant folders, materials, and coding

The UI is in English. This workflow is local: importing copies files into this browser's IndexedDB; nothing is sent to a cloud server.

For multiple participants, [see batch assignment](../README.md#participant-folders-and-assignment). This page covers **Add one participant**.

## Example input

Extract `public/samples/participant-folder-example.zip`, or use the existing `public/samples/participant-folders/json-config` directory:

```text
json-config/
  P04/
    video1.mp4
    video1.srt
    video2.mp4
    final-design.svg
    think-aloud.txt
    interview.wav
    interview.txt
  P05/
    audio-only.wav
    think-aloud.txt
```

All fixtures are synthetic. The videos illustrate a task interface and a context view. WAV files contain a 12-second tone, not speech. The text scripts are manually written fixtures.

## Import

1. Open **Participants → Add one participant**.
2. Choose **Participant folder** and select the folder named P04. Edit the proposed participant ID if needed. With task subfolders, choose **One task per folder** to group each task separately, or **One session** for multiple views of a single task. Use the folder filter to inspect individual tasks and the participant root.
3. Alternatively, choose **Individual files**, enter a participant ID and select one or more files. **Add more files** extends the current selection. Set a default task and override individual rows under **Assign to**.
4. Check the tool, tags, scope and role. For synchronized views use **Recording** for the main video and **Additional camera** for other views. An interview shared across tasks uses **Participant → Interview**. Mark **Outcome** to compare it. A single audio file defaults to a recording, so change it to a reference if it is supplementary.
5. Click **Import participant**. For an existing ID, **Add materials** appends the new tasks and merges tags. A participant-only interview creates no task. Importing the same task again creates a separate task record.
6. Hover over a question mark or focus it with the keyboard for details. Click to pin a tip and press Escape to close it.

TXT, MD, SRT, and VTT are editable plain text (up to 2 MB per file). SRT/VTT timing is parsed into editable segments. Task-linked text can follow the task clock; interview text stays static unless explicitly linked to a task. Plain text needs manual alignment to follow playback. Word documents remain downloadable references; export them as text for editing. Video playback depends on browser codec support. Unreadable primary duration requires a manual duration or a different role.

## Arrange and inspect

The right **Participant sources** has two purpose-based views:

- **Recordings** lists the task media. A separate **Recording transcript** panel opens the selected recording’s script automatically. Use **Source recording** to switch videos, and **Version** to choose among existing scripts. Upload and AI transcription actions belong to this panel. Scripts are not mixed into the supplementary list. Older custom project session transcripts with no source are retained as explicitly unassigned.
- **Supplementary materials**: interviews (audio and text), final designs, images, PDFs, other files, and reference notes stay together. Open them only when needed for interpretation or comparison. Opening one collapses the transcript panel to leave reading space; closing the last supplementary reference restores the transcript. You can expand the transcript manually to keep both open. Select **Annotations** to write/edit notes or quote selected text.

**+ Left** places a material in the analysis board. Videos and primary task audio use only the left area. Non-video references and attached transcripts can also use **+ Right**. Open several right-hand materials and switch tabs; closing a tab does not delete its source. A material can appear on both sides, sharing content and annotations. Collapse the source list for more reading space.

Only primary recordings on the left use shared task transport and offsets. Independent interviews keep native playback controls and pause task playback when started. A recording from another task session switches to that session rather than synchronizing unrelated sessions.

## Recording transcript input contract

Pair `video1.mp4` with `video1.srt`, `video1.vtt`, `video1.transcript.srt`, or `video1.transcript.vtt`. Matching uses a unique basename within the participant's imported task recordings, case-insensitively. A nested `transcripts/video1.srt` also works. Ambiguous names do not auto-bind; choose the source in import review. Interview filenames remain supplementary unless explicitly attached to a task recording. Invalid or out-of-source timestamps reject the linked import with an error.

SRT/VTT timestamps refer to the **original recording**, beginning at its own zero. With a +2s recording offset, source 4s appears at shared task 2s. Source timestamps stay unchanged when offsets change. A loose TXT/MD file is editable supplementary text; filenames alone cannot invent alignment.

For a script added later, select its source in **Recording transcript** and use **Upload SRT/VTT**; the filename can then be arbitrary because the user selected the source. Alternatively, choose an existing participant recording in the folder import review. A text-only import adds no fake recording session. Plain text may be explicitly linked via **Task clock link** in its viewer and manually aligned.

If no script exists, configure your HTTP adapter and model in **AI & settings**, then select the source recording in **Recording transcript** and click **AI transcribe**. Confirm the destination before sending the original media. The request includes `recording_id` and `time_reference: "recording"`; the adapter returns source-time segments. The result is a new editable **AI generated · review required** transcript; existing scripts and notes remain. Requests have cancel/timeout support and a 20 MB prototype limit. The API key remains in memory in this tab, outside project exports and persisted settings.

For protocol testing, run `npm run ai:mock`, configure `http://localhost:8787` with model `demo`, and transcribe a synthetic sample. The mock returns fixed `[MOCK fixture, not AI transcription]` text. It performs no speech recognition. Actual transcription needs a compatible real service capable of processing the recording's audio.

Text placement is independent of time behavior:

- **Follow task time** highlights the current aligned segment and follows it as playback advances. Clicking a timestamp seeks the task videos. Segments are scoped to the current observation.
- **Static reference** keeps the text still. Interviews default to static, even when they contain timestamps.
- **Task clock link** lets you explicitly link imported text to the correct session, including scripts imported after their videos. Linking plain text does not invent timestamps. Use **Align a text segment** to enter shared task times; stored timestamps are converted back to the source recording clock.
- Built-in and AI transcripts use the same material viewer, attached to their source recording. Existing custom session transcripts remain unassigned until a source is known.

Edit the text directly. To comment, select a phrase and open **Annotations**, or annotate the whole material. Annotation text is editable; a comment on the current timed segment retains its time range. Both left and right views show the same saved edits and annotations. **+** in the Reference area creates a static editable research note. Content and annotations survive refresh; currently, board placement and open tabs reset when leaving/reloading the workspace.

## Code and filter

Use **Apply coding to** for all task views currently on the board, or choose one/a subset of the session's task recordings. A point-code click creates one event. A duration-code click starts a segment; click again to finish during playback or enter start/end and save.

Evidence stores the selected recording IDs and their source times, including offsets at creation. Two selected views still create one event. Evidence cards show the source badges; **Evidence recording filter** filters both the timeline and evidence list. Coding outside a selected source's recorded duration is rejected. Supporting materials are context, not task-time coding targets in this iteration.

Edit participant tags in **Participants & data**. Use the checkboxes under **Participant tags · match ALL (AND)** to require any number of tags. One, two, three, four, or more selected tags form an intersection: a person must have every selected tag, and may have additional tags. The current expression, matching IDs, and count are displayed. This selection is shared by the data page, video workspace, and analysis page while switching pages. A zero-result intersection stays empty rather than falling back to other participants. Saved analysis views retain the full tag list. Check participants individually or **Select all matching**, then use **Assign tags** to add, remove, or replace tags. The dialog lists the exact affected IDs; selections outside the current filter are identified. The tag icon on a card reassigns only that participant. Import-time tags still apply to the full batch. In **Analysis panel**, filter by a participant tag or compare by participant tag. Tag categories can overlap: a participant tagged both `json` and `config` contributes to each category once, so do not add category totals as if they were disjoint groups.

## Manual acceptance checks

| Action | Expected |
|---|---|
| Import example batch with `json, config` | Two participants; P04 has seven materials and two primary views; P05 has two materials and an audio primary. |
| Open P04, play and seek | Task videos use the shared clock; edit offsets if the real recordings start at different times. |
| Open Supplementary materials, then final design left and right | The image appears in both places; video rows have no + Right action. |
| Open several right references | Tabs switch content; closing a tab retains the material. |
| Open interview.txt on both sides | Both are static; editing either updates the other. Add an annotation and verify it survives refresh. |
| Import video1.mp4 with video1.srt | Import review selects video1 as the source; the script appears under video1. |
| Open a timed task transcript | Clicking a timestamp seeks the cameras; the current segment highlights. Static mode stops following. |
| Transcribe video2 with the mock adapter | An AI transcript is added under video2 only, marked as a mock fixture; video1 script remains. |
| Choose only video1, create Request help | One event with only video1's source badge. |
| Select both, create another Request help | One additional event with two badges. Filtering to video2 shows only the latter. |
| View only interview | Task play/coding controls are disabled; interview controls still work. |
| Open P05 | Audio-only task UI supports shared transport and point/duration coding without a video frame. |
| Filter json AND config, select matching participants, assign tags | Only the listed people receive the add/remove/replace operation. Individual reassignment remains available. |
| Refresh | Imported media and project metadata remain available in this browser. |

## Persistence boundary

Storage is specific to this browser, protocol, hostname, and port. JSON exports preserve coding, tags, source metadata, and edited text; binary files remain in IndexedDB and are excluded from JSON. Keep the original folders. Restoring JSON in another browser requires relinking task files and unavailable reference files on their workspace tiles. Clearing browser storage removes the browser's copy. Cloud linking, collaboration, and portable binary archives remain future work.
