# QualiVision

A local-first video research prototype. Development branch: `codex/qualivision-development`.

## Run locally

Requires Node.js 20+.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open the printed address, normally `http://127.0.0.1:5173/`.

- [v0.7.77](http://127.0.0.1:5173/) starts with a project name. Add one participant or import folders, then create codes as needed. Tasks, conditions, and repeat visits can coexist. No template, CSV, or preset codebook is required.
- [v0.5.1](http://127.0.0.1:5173/v0.5.1/) retains the three project templates and the original project library. The archived implementation is under `v0.5.1/prototype/`. Both apps are built and served together. Older Color Study and assignment demo links open the archive.
- The two versions use different local project libraries and AI settings. The same origin still provides the original media by file ID. To work with an old project in v0.6, use **Export JSON** in v0.5.1 and **Restore project backup** in v0.6. Changes stay in that version. A v0.6 backup with an empty codebook or no template cannot be opened in v0.5.1.
- `/legacy`: the original workspace. Its saved data uses a separate storage key.
- Browser storage is scoped to the browser, host, and port. Data from the previous Netlify site is not automatically available locally.

## Saving and recovery

- Media stays on this device by default. After enabling Sheets autosave, choose **Upload originals → Upload to Drive** to copy available video, audio, images and PDFs into your Drive. Repeat after adding files. The **Originals** tab holds paths and Drive references. Sharing the sheet does not grant access to originals.
- On a new computer, choose **Restore from Google Sheets → Review** with the same account. Missing originals download for offline use unless you opt out. Later, **Version history → Google Sheets → Review → Get missing files only** retrieves linked files without reverting local work. For path-only projects, use **Version history → Locate folder**, check the matches and confirm.

- Wait for **Saved locally** after committing changes. The time indicates the last successful local write or load. **Unsaved draft** marks work in progress. Save before changing tasks or tabs within the app. The browser may prompt on refresh or close when a coding draft or unsaved write remains.
- Open **Version history** next to the save status. Name a milestone, download a previous JSON or review a restore. Restoring adds a new version and leaves the previous state available. The list keeps 30 recent saves, an anchor on each of seven recent UTC days with changes, the last ten named/import/restore versions and four upgrade records. Rapid changes can share one save. Drafts are excluded.
- **Google Sheets → Earlier versions → Preview** reads a selected historical project without replacing current work. Preview actual values, coding and text, then choose **Restore this version**. A changed cloud fingerprint blocks a stale restore. Local development includes the read-only history reader; static hosting needs a trusted HTTPS reader configured separately. See [history transport setup](docs/BACKUPS.md#historical-preview-transport).
- **Export history** downloads a ZIP with a history index and individual project JSON files. Extract it and import a chosen file from `versions/` using **Restore project backup**. Importing a single file restores that state only. Store a copy outside this browser. Histories may retain deleted data.
- Existing browser libraries are validated in place. QualiVision stages history and a new library in IndexedDB before switching the original localStorage pointer. A failed write leaves the prior pointer unchanged. A stale tab must export pending edits before reloading. See [upgrade and Drive runbook](docs/BACKUPS.md).
- Use **Analysis → Custom → Save view** for settings and queries. Reloading a view recalculates results using current coding. Export result tables separately for a fixed record.
- **Back up** downloads project JSON, or a ZIP with available originals when selected. Use **Restore project backup** to import it. Keep an independent copy outside browser storage. Backups can contain sensitive transcripts and are not encrypted by QualiVision. Optional Google Sheets storage requires a configured deployment, a connected account and per-project consent. See [Google Sheets setup](docs/BACKUPS.md#google-sheets).

## Workspace

**Participants** opens all tasks for one participant. Shared files appear once. Choose a task to see its shared and individual files or open that task in Workspace. **Add file** asks for a destination when several tasks are visible. **Import files** opens batch assignment.

Use **File options** in either view to rename, replace or delete a file. The file list retains original filenames. Check the impact preview before replacing or deleting. **Unlink outcome** keeps the file in the project. **Delete file** removes it from the project and leaves the source on disk.

- Drag a header or its six dots to the center of another panel to swap positions. Drop near an edge to insert above or below. Drag the divider between columns or a panel’s bottom handle to resize. Double-click a handle to reset its size. Click the six dots for keyboard controls and **Reset layout**. The browser remembers the layout per project.
- **Evidence** spans the full width below the four panels. Filter by source or code, preview a clip, open a passage or export the current selection as CSV.
- For a debrief across recordings, open **Transcript → ⋯ → Add interview** and keep **All tasks**. The **Interview** tab appears only for applicable files. Select a passage and open **Link tasks or clips**. Choose a task, then link the whole task or check clips with the selected code. Switch tasks in this picker to add more links, then save once. Interview times never drive the recording playhead.

- Use **Show as outcome** to include an interview in Analysis → Compare outcomes. Removing it from Outcomes keeps its text and annotations. Choose **Participant** for a single interview shared across tasks.
- Open **Coding → New code** or **Edit code** to revise the shared codebook. To reassign only one excerpt, use the code selector on its Evidence card or under **Codes & notes**.

[Open the synthetic workspace](http://127.0.0.1:5173/?study=color&view=workspace) or [preview two sample recordings](docs/screenshots/workspace-multiple.png).

- **Import files** opens the project import flow for local folders, individual files or online links. In **Recordings → Settings**, use **Add recording** for another angle or part of the current session. Choose **Synchronized** for simultaneous views or **In sequence** to play visible recordings from left to right. Use the left arrow to change the order. The browser remembers the playback mode and order per session. During sequential playback, codes and time notes use the current recording’s task time. A pending interval pauses at the end of a part. Use **Compare** to view different participants together.
- Click the speaker to mute or restore the last volume. In synchronized playback, the audio selector chooses the recording to hear. Playback speed (0.5×, 1×, 1.5× or 2×) applies to all task recordings. Timestamps always use the recording timeline.
- In **Add outcome**, choose a task, recording, condition or participant. Upload an image, PDF or text file (including CSV and JSON), select a project file, or write a response. Select **Color palette** to enter HEX colors. Text uploads are limited to 2 MB. The first task submission retains the clip links and task-level palette metrics.
- Outcomes appear side by side when space allows. Expand one card to inspect it, or use the header chevron to collapse and reopen the panel. This browser remembers the visibility setting for each project.
- Select a phrase in a transcript or interview to code it or save a note. A timed script supports static reading and playback following. **Sources → Pin below video** puts the script under playback. Drag the handle below the player to resize the video and the handle below the script to resize the text area. Double-click either handle to restore its default height. Select **Move back** to return the script to its panel. Text annotations stay separate from video duration measures.
- **Time offset (s)** aligns synchronized recordings. At task time 00:10, +5 plays 00:15 on a recording that started five seconds early. Use −3 to play 00:07 on one that started three seconds late. Hover over **?** for examples.
- **Code on** selects the recordings linked to a new clip. Use **Select all** or toggle individual recordings. A partial check indicates that some recordings are selected. Clearing every check pauses coding.
- **General notes** follow the participant across tasks. In **Notes**, start typing to capture a timestamp. Use the time menu to switch to **General** or update a draft to the current playhead. Open the note count to review both kinds of notes and click a time to return to the recording. Coding never consumes a note draft.
- **New code → Codebook** accepts a new or existing book name. Earlier codes belong to **Main**. Each book contains streams. When two active codes in one book have similar colors, the editor offers alternative swatches. OKLab distance provides a visual aid. Color accessibility still requires separate checks.
- **Annotations** follows the selected Workspace codebook. **By stream** stacks alternatives with their primary mark. Use the arrow on one stream to open its alternatives. **By code** shows each code separately and outlines alternatives with dashes.
- **Code summary → Frequency** counts each direct code on a clip once across cameras. Duration sums interval lengths per code. Custom uses the union of covered time for its coverage measure. Select a bar to see the source recordings.
- **Codebook and Stream** apply across Code summary, Code timeline, Transitions, Agreement, Statistics, Custom charts and reporting. Switch either to change the scope. A single option appears as a name. To compare two books explicitly, use Custom → Compare codebooks.
- Select **Coding progress** to inspect tasks. Add the summary to a report, or check **Include task table in report** to include participant details. When switching groups, Frequency defaults to a heatmap for five or more groups, or at least three groups with three or more codes. You can switch back to bars.
- In **Explore data**, select a frequency value, share, transition, or Chart Builder mark to compare outcomes alongside clips for the selected tasks. Grouped timelines offer **Compare outcomes** per group. Open an outcome preview or check multiple tasks in the matrix and choose **Compare**. Play a clip in place or open Workspace with the arrow. Measures unrelated to coding show clips for context.
- **Compare outcomes** shares participant, condition, task and tag filters with Explore data. It also includes static and uncoded tasks. Choose **Clip codes** to filter tasks and their evidence, including clips without outcome links. **Any code** accepts any selected code. **All in one task** allows different clips in the same task attempt. **All on one clip** requires every selected code on one clip. Use **Show all clips** in a comparison to see the rest of the task. Only visible selected tasks enter the comparison. Clearing a filter restores hidden selections. The clock shows the full task duration. Hover for precise seconds. **Task metrics** shows values with a separate scale for each field. The bars compare visible tasks, using the full project for a single task. Each task shows all its outcomes together, even when tasks have different files. Expand a JSON summary for the original text. Check tasks in the matrix to compare their outcomes and recordings side by side. Return to Explore data to resume the chart.
- Select one or more participants, conditions and tasks across charts, outcomes and reports. To compare two conditions, select both in **All conditions** and group by **Condition**. **Reset** clears just that menu. Counts in the pickers reflect the other filters. A combination with no matching tasks keeps your choices and offers to clear individual filters that would restore results. Choose one task and compare by Participant, or choose one person and compare by Task. **Compare by** keeps both options visible and disables them until two eligible groups are available. Choose a participant, task, condition or participant group. Session requires multiple sessions for the same participant. Execution order is available in Custom. Use **Tags** to require all selected participant tags. Frequency divides direct totals by the number of distinct people, tasks or recorded task minutes in each group. A completed task without marks is a valid zero. Unstarted tasks are excluded.
- **Transitions** uses successive starts within a task and stream. Pairs touching simultaneous starts of different codes are excluded. Probability pools outgoing counts before row normalization. Difference subtracts the second probability from the first in percentage points. Missing outgoing rows stay undefined. Select a cell or flow band to inspect both source marks.
- **Code summary → Share** defaults to a flat pie of direct marks. A mark counts once per code and clip. In Sunburst, inner rings include all descendants. Zoom into a parent or select a leaf to inspect evidence. Stacked compares totals on a shared scale or fills each bar to 100%. Overlapping marks contribute their individual durations.
- **Code timeline → Stacked** — Time order keeps clips in sequence and shows simultaneous codes in stripes. By code combines repeated intervals and counts overlaps once per code. Include uncoded adds gray gaps in sequence or as a single total. Seconds uses the longest displayed row as the shared scale across all groups. Proportion makes each row total 1. Select a color to review clips and outcomes.
- In Compare outcomes, select two or more tasks and choose Any (OR) or All (AND) in the task menu. Any includes participants with at least one selected task. All requires every selected task in the same condition. A task counts even without an outcome file.
- **Findings** organize the report. Write an interpretation, order the supporting figures and counterexamples, and choose which findings to include. Unassigned items remain in the project until attached or removed.
- **Agreement** uses independent reviewed coder tracks with marks on the same recording. Each full time bin records presence or absence of each code, including point events. The last incomplete bin is excluded. Shared absences contribute to agreement. Cohen’s κ is undefined if expected agreement equals one. Grouped agreement pools full-bin contingency counts before calculating κ.
- **Statistics** starts with descriptive statistics. Participant mode gives each person one mean per group. Task mode counts each valid task separately, including repeated attempts. Missing counts refer to tasks. Compare two levels of task, condition or participant group after averaging valid tasks per person. When IDs overlap, a two-sided paired t-test uses only complete pairs. Disjoint samples use Welch’s t-test. The interval is a 95% confidence interval for the first mean minus the second. Check the design and assumptions before interpretation. Pearson correlation uses paired valid tasks, averaged per person within each group, with a two-sided test of zero correlation. Tests are exploratory and unadjusted for multiple comparisons.
- **Code summary → Co-occurrence** counts distinct tasks containing each pair. Compare the same book or two books. Overlap uses intersecting intervals or simultaneous points. Within includes gaps up to the selected seconds.
- **Code timeline → Temporal patterns** divides the original task clock into 5, 10 or 20 phases. Cells show mean starts per task or the mean fraction of a phase covered by intervals. Uncoded time stays in the denominator.
- **Statistics → Correlation → Matrix** compares up to 32 measures. Each Pearson coefficient uses one mean per participant from tasks with both values. Open a cell to see the matched sample and scatter. **Two measures** retains the pairwise results.
- **Statistics → Clustering** uses average linkage on Euclidean distances between column-standardized profiles. It accepts 2–500 participants or codes. Participant profiles average complete tasks. Task presence clusters codes by binary occurrence across tasks. The tree shares its groups with the scatter and **Joint display**. Group means weight people equally. For mixed units the top behavior uses frequency. Choose individual codes and quantitative measures under **Use**. Clear the codes to group by numeric measures alone. Unchecked numeric columns in Joint display only describe the groups. **Use as groups** saves participant IDs and group labels with the project. Select the named set in **Compare by**, **Split by** or **Group by**. Filters narrow the visible rows without reassigning people. Participants outside the saved set appear as **Not clustered** and are excluded from pairwise group tests. Comparisons on variables used to create the groups are exploratory.
- **Custom charts** opens Chart Builder with live previews. Chart data downloads the source rows used for the preview. Choose a template or configure a bar, dot, line, scatter, histogram, box plot, heatmap or donut. Split by creates panels for dimensions not already encoded. Save view keeps the settings, while Add to report stores a fixed image with its scope. Advanced opens the generated Vega-Lite specification and a separate SQL editor. The chart dataset `code_runs` has one row per used code and eligible task, including zeros. Use `analysis_group` in the chart’s `observations` data for the selected comparison dimension. SQL reads filtered `observations`, eligible `coding` and the full linked `external_data` table. Visualize maps a label and numeric column from `query_result`. Saved views retain the analysis settings and editor text. Rerun queries after restoring a view.
- **Add to report** keeps the chosen filters and chart settings. Report preview recalculates these figures from the current data. Review written interpretations after changes. Advanced SQL and Vega-Lite offer **Add snapshot** for fixed results. Use the Evidence library to attach individual clips or text excerpts. Its CSV exports the filtered library separately.
- **New project** optionally accepts scores or times with participant_id. Include a task column for task-level rows, plus condition or trial as needed. Batch import reuses an empty slot only when the participant ID, task and condition identify a unique match.
- **Data** accepts a CSV of numeric measures such as scores or time. Match by participant or task ID and check duplicates or unknown IDs before linking. Templates include the whole project by default. Check Use current filters for a subset. Choose a linked measure to open Statistics → Codes vs. scores & time.
- **Evidence & reporting → Report preview** defaults to an offline Interactive HTML file. Open a finding or select a chart to inspect the linked clips, timestamps and chosen excerpts. Downloaded reports preserve the values and evidence available at export. Older saved snapshots stay fixed. Older clip references use current timestamps where available. Results without clip links say so. Word and PDF via print remain static.
- **Export options** defaults to participant aliases and no media. Check quotes, labels, figures and notes for identifying information. Raw filters and queries require both original IDs and analysis details. Selected clips only re-encodes chosen intervals locally on supported browsers. Points have no interval. Full recordings includes everything in each chosen file, including metadata. Both require explicit permission confirmation. Extract the ZIP and keep report.html next to media/. Share via a restricted channel. Offline copies have no sign-in or revocation and never connect to the project database.
- **Analysis → Timeline** starts with a row per code and remembers its layout independently of Workspace. It shows concurrent or separate time ranges for selected codes in one task and book, using the current clip choices.
- **New code** creates a code in a codebook. **Manage codes** lets you edit codes and choose their parents.
- In **Annotations** and **Evidence**, **Replace code** changes the selected mark. **Add another code** keeps the original and assigns another independent code to the same clip. Both menus also offer **New code**.
- **Add alternative** adds another interpretation in the same codebook. Analysis uses the primary mark by default. For existing overlaps, choose **Set as alternatives** and apply the change to entire clips or just the overlap. **Make both independent** keeps both marks and their timings.
- **Compare streams** shows two rows per task on a shared timeline. Choose a saved pair in **Source**, or compare the primary and alternate marks on the current timeline. Independent marks remain on both rows. Each alternative uses your pick if available, otherwise the first alternative. **Code summary**, **Transitions** and **Statistics** show the same paired tasks with differences calculated as second minus first. Zero marks count as zero, missing pairs are excluded and undefined percentages are shown as a dash. **Exit comparison** returns to single-stream analysis.
- **Coding choices** appears only when clips have alternatives. Choose for all visible participants, one participant, or individual clips. The arrows arrange participants in **Code timeline**. **Apply to analysis** leaves the original coding in Workspace unchanged. **Save view** in Custom charts keeps selections and order. Earlier work preserves access to existing named results. Duplicate codebook can copy active coding and relationships. Relationships and history distinguish archived definitions from removed marks.
- **Coding → ⋯ → Two coders** saves named tracks for one task and group. Take turns in this browser, saving after each turn. Compare exact time ranges, recording sets, codes and revisions. Choose **Include this task in Analysis** and save after review. In **Analysis → Source**, select the pair, then open **Coding tracks** to choose one track for each participant or reviewed task. A mixed selection uses one track per task. Agreement still compares both original tracks. Tasks without reviewed coder tracks stay out of coding statistics. Older snapshots remain accessible under **Saved versions**.
- **Compare books** pairs current definitions by recorded origin. **Compare results** opens the same pair in Analysis. Select two whole books or a related code pair. Totals include only timed tasks reviewed on both sides under the current participant, task, condition and tag filters. The task table opens each case in Workspace. Static text annotations remain in Related evidence.
- Select a timeline mark to pause playback and inspect its code, recording numbers and exact times. Hover over its name for the full path. Select Edit to change the code or timing. Adjust the seconds or move the playhead and choose **Start here** or **End here**. Point events have one time. A shared clip keeps one time range for all of its codes. **Remove this code** preserves the other labels. Removing the final label deletes the clip after confirmation.
- **Undo** restores up to 20 consecutive coding edits while you stay in the same task. Another project edit, leaving the workspace or reloading ends the undo history. The saved project retains the edits you kept.
- **#1 + #2** identifies one clip linked to both recordings. Separate rows identify different sets of recordings. Stacks within a row keep overlapping and closely spaced marks selectable. The editor lists other clips that actually overlap, separately from other labels on this clip.
- **Codebook → Revision history** shows the selected code’s versions. Choose a version and an earlier one to compare changed fields, or open **Whole codebook** to find decisions across codes. Counts refer to currently stored assignments that cite each version. Historical analysis results are not reconstructed.
- **Evidence** groups clips by code. Expand a group to review or edit clips, or choose **By time** for a chronological list. A multi-coded clip can appear under several codes but counts once in the total. **Link to outcome** adds a shortcut under the first task outcome shown on the button. **Unlink** removes just the shortcut.
- In **Annotations**, check **Complete** under each codebook when you finish coding the task. Pending clips stay in the review queue. Analysis includes a completed stream even if others are unfinished. **All streams** requires all active streams. Preview includes pending video tasks with matching marks. **Complete only** excludes unfinished tasks. A completed task with no matches counts as zero.
- When a code definition changes, open **Review** in **Evidence** for the current task or **Codebook** for all tasks. Play the affected clips and apply the change or keep the previous coding. Replacing a code on one clip affects only that clip. Use **Review similar clips** to select other clips with the original code and update them together. The project JSON records the code versions at review time.
- **×** hides a recording. **Show all recordings** restores hidden views. The **⋯** menu can rename, move, replace or remove a recording. Move transfers source-specific clips, time notes and attached materials. Shared clips and notes stay with their other recordings. Removing a recording keeps task outcomes. Removing the last one leaves a static task.
- **Participants → ⋯ → Re-upload file** handles missing and revised files. For matching filenames and recording durations, confirm the content is unchanged to keep coding. Choose **This is a revised file** for a new version with the same name and length. **Undo** is available for the most recent file operation until the next project edit or reload.
- **Replace file** shows a confirmation before clearing dependent records. Replacing the only recording also clears its task submission. With multiple cameras, shared clips and time notes retain their remaining sources. Participant submissions and general notes survive recording changes. Replacing a script clears its annotations. Adding a transcript creates another source. Originals on disk remain intact.

## Participant folders and assignment

**Participants** groups people and task files by condition. A person or session can appear in multiple conditions. Totals and selections count each person or session once. Shared files appear once under **All tasks**. Expand a participant name in **Project tables** to inspect source information. Filtering by condition carries across the three project tables. Collapsing a section only changes the view. CSV exports include all matching records, with one row per recording in Sessions and one row for each empty session.

**Coding progress** on the Participants page counts tasks with a time range that match the participant search and tags. A task is complete when all active primary codebooks are marked **Complete** in Workspace. Select one codebook to track it separately. Collapsed conditions retain their totals. Each task shows its codebook status beside **Open workspace**. The Tasks CSV retains completion fields.

**Participants → Project tables → Tasks** shows one task per row. **Order** records the position in the participant’s sequence. An empty order stays unknown. **Attempt** appears only when the same person repeats the same task under the same condition. QualiVision numbers these automatically and keeps the original task IDs. Different tools, multiple camera views and multiple outcomes do not count as repetitions.

For one person, choose **Add one participant → Participant folder** to use the folder name as the ID and immediate subfolders as tasks. Choose **One session** for synchronized views. **Individual files** accepts one or several files with an explicit ID, a default task and per-file overrides. [See the walkthrough](docs/PARTICIPANT_WORKFLOW.md).

For several people, choose **Import participant folders**. Select a folder layout, then name the level that varies. **Tool**, **Condition** and custom names describe each task. **Group** sets a participant attribute. If one ID appears in different participant groups, edit the ID or choose a task-level condition. Existing drafts retain previous assignments and can change the folder meaning before import.

Choose a source participant and task. Assign **Task → Submission** to each submitted file and check **Outcome** for the ones to compare. Use **Log** or **Reference** for supporting files. Multiple submissions can belong to the same task. Repeated local paths or repeated online links within that task are flagged. **Exclude this copy** removes just that row from the batch.

The matching bar above the file table opens **Preview matches**. Review the proposed assignments and custom submission names before applying them. **All participants** expands the search to all participant folders within the current task filter. By default the same task folder and relative path must match, allowing a separate participant ID in the path to change. Choose **Also match unique extensions** to include differently named files when the extension occurs only once in each corresponding folder. An exact path match still wins. Files with no clear match stay unchanged. Manual assignments are unchecked by default. Review the selection before applying, and use **Undo** before another edit if needed.

[Open a non-saving 400-file rehearsal](http://127.0.0.1:5173/?demo=assignment). Set D03 to Contrast, Freestyle, Theme. The six waiting files become eligible. Compare **By task** and **By order** in Review. The demo repeats eight synthetic source sets across forty fictitious IDs and does not change the study.

### Run the same example with files

1. Extract [assignment-400.zip](public/samples/assignment-400.zip). Create a new project. Choose **Participants → Import participant folders → Group / Participant → Tool**, then choose the extracted **Color Study** folder. Leave orders.tsv outside that folder.
2. Enter **Freestyle, Contrast, Theme** as the tasks. In D01, assign each take1–3 MP4 to Recording and each matching SRT to Transcript. Choose Order 1, 2, or 3 by take number for both. Set each task-named TXT to HEX palette and the corresponding task by name. Set interview.txt to **Participant** and **Interview**. Check **Outcome** to include it in comparisons.
3. Select **All participants → Preview matches** and review the proposed assignments. Click **Apply**. An assignment to Order 1 follows the first task each participant completed.
4. **Task & order → Paste orders from a spreadsheet** accepts the contents of orders.tsv. Paste one line per ID without a header, using commas or tabs. After the ID, include the condition when one person has multiple conditions, then each task once in actual order. Unique initials also work. Unknown order stays empty. Position is local to the participant and condition in this batch.
5. **Review → Import batch** adds 40 people, 120 task records and 40 participant-level interviews. **Participants → Project tables → Tasks** switches between task and execution order, exports a CSV, and accepts a missing recording, SRT/VTT or outcome. Use Re-upload file in Workspace to review a recording change. A new batch appends tasks and never replaces earlier ones.

### Other layouts and limits

- Select the parent directory directly above the displayed layout. Supported layouts are person, group/person, person/task, person/condition, person/condition/task and group/person/task. Keep administrative files outside the chosen folder. For a repeated ID, use **Edit ID** for group-local collisions or confirm that both records represent one person. A shared interview can sit directly in the person's folder.
- Use one task per distinct name within each person and condition in a batch. To repeat a task, import a second batch. Assign one primary Recording and other views or parts as Additional recording. A task can also include a transcript, multiple submitted files and an optional HEX list. For shared work, select Participant, Submission and Outcome.
- Unresolved sources stay in **Save draft**. There is one draft per project. Importing complete blocks keeps every file of each unresolved participant/condition together in the draft. The latest batch can be undone until another project edit or reload. Existing project backups do not include local file binaries.
- **Scope** chooses who or what a file belongs to. **Role** describes its content. Check **Outcome** to show a supported image, PDF or text file in comparisons. Participant files apply across tasks and conditions. Condition files apply only within the same participant and tool or condition. Task files belong to one task record. Recording files belong to a specific view of that task. Choosing Interview keeps the text independent of playback. Select Recording scope and Transcript role for synchronized SRT or VTT files.
- **Online files** takes tab-separated rows without a header. Use participant ID, condition, task, scope, role, outcome (yes/no), filename and direct HTTPS URL, in that order. For recording scope, append a ninth field with the recording filename when several views exist. Leave condition and task blank for participant-level interviews. The original six-column format still works. Use links allowing anonymous cross-origin downloads. The app stores local copies and does not synchronize subsequent changes. Text, JSON and CSV have a 2 MB limit per file.
- **Analysis → Compare outcomes** lists participant and condition outcomes once above the task matrix. Separate files retain separate identities even when their filenames match. Import a shared interview once. No task or recording is required to inspect it.
- A task outcome alone creates a static task. It has no measured duration or coding timeline. Outcome cards and charts keep the recorded task order. No order is inferred from filenames or directory sorting.

## Color Study (archived v0.5.1)

Open [Color Study](http://127.0.0.1:5173/?study=color) for the synthetic example. It has eight illustrative participants and 24 simulated, silent recordings, three tasks and four tool labels. The recordings use a generic editor, not a recreation of the four tools. They are not participant data or study results.

1. In **Analysis → Compare outcomes**, select P01 and P04 under Freestyle, then **Compare (2)**. Each submission has a separate clock. Click 00:09 or 00:15 to review a linked decision. Toggle Following to read the transcript without scrolling.
2. **Workspace** opens that case at the current time. In **Evidence**, use **Link outcome** to associate a clip with an outcome. Choose **Add another code** to apply an independent code to that clip.
3. In **Analysis**, choose a stream and a coding measure. Selecting a source observation opens its clips and submission. SQL table `coding` includes streams and submission links. The exported observation table contains the final palette, note and linked clip IDs.
4. **New project → Color study** creates an empty study with the four streams. Extract [the example](public/samples/color-folders.zip) and use **Single session** to import Freestyle as a batch. Use one task and condition per batch. Reusing the participant ID adds a session. Each participant folder can contain screen.mp4, screen.srt, palette.txt (six-digit HEX separated by spaces or commas) and one final image or PDF named final.png or final.pdf. Other reference files remain available. Use the pencil in Compare to attach a different submission or enter colors, including for older projects.

In the original single-session importer the comparison unit is an observation within a recorded session. A reference-only folder creates no artificial timeline. The submission is static and can link to several clips in that observation. Time is observation duration. Contrast is the minimum sRGB luminance contrast ratio against white. RGB gap is the minimum Euclidean distance on 8-bit sRGB channels, not perceptual color difference. Use Fields & tags for additional imported numeric measures.

Run `python3 scripts/palette-demo.py` with FFmpeg and the configured font to regenerate the fixtures.

## Exploring the archived sample projects

1. In the task study, play P01/O01 and check both cameras. The context camera has a +2-second offset.
2. Click a point-event code, or select a duration code and save its start/end times.
3. Edit a definition in **Codebook**, add a reason, and inspect its history.
4. Compare conditions, tasks, or participants in **Analysis**, then trace a result back to video evidence.
5. In **Participants**, import participant folders or open **Show tables & metrics** to import `public/samples/task-performance.csv` and inspect ID matching.

For the new folder workflow, create a blank project, extract `public/samples/participant-folder-example.zip`, then choose **Add one participant → Participant folder** and select the P04 folder inside the example. Enter tags `json, config`. See the [participant import workflow](docs/PARTICIPANT_WORKFLOW.md) for source roles and interaction checks.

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

## AI assistance and Research mode

AI and session recording start off. The master switch retains six independent project preferences in this browser. Only Data preparation can use a live service. In Workspace → Transcript, confirm the file transfer and review the resulting draft before accepting it. Manual transcript import remains available with AI off.

In Settings, start a session with AI off to record a manual baseline. For a simulation, enable at least one stage and select Practice with examples. On demand waits for a request, Proactive offers a dismissible prompt and Automatic displays a draft for review. Example decisions only change the log. Ordinary project edits still save normally.

Stop the session with the status shortcut in the top bar and Settings → Stop session. Switching projects or reloading ends recording. View log exports CSV or JSON and can delete stopped sessions. Browser-local logs are separate from project backups and reports. They include timestamps, setup, activity counts, stage visits, example or transcription actions and decision times. Use non-identifying condition labels and model names. Task numbers are assigned in order of first visit within each session. Events do not include participant IDs, recording contents, typed edits or credentials. The log measures interaction, not correctness.

### Transcription service

The custom adapter implements `GET /health` and `POST /transcribe`. Requests include recording_id and time_reference="recording"; response segments use original media seconds. Provider-specific APIs need an adapter that translates this protocol and processes the media audio. The API key is kept only in the current tab memory and is excluded from saved configuration.

```sh
npm run ai:mock
```

Use `http://localhost:8787` and model `mock`. The development mock returns fixed text for protocol testing; **it performs no AI inference**.

After importing recordings, the optional missing-transcript prompt supports selecting recordings, uploading existing SRT/VTT files, or generating editable drafts. AI Data preparation must be enabled, and the user confirms the destination and selected media before a request. Drafts only become transcript materials after review. Requests, receipts, failures, cancellations and review decisions persist in `aiReviews`, including model, recording, provider/language when available and quoted cost provenance. These records round trip through local backups and the Sheets `AI reviews` tab. Research-session interaction logs remain separate.

An adapter can optionally return a model-specific estimate in `GET /health`:

```json
{"status":"ok","transcriptionEstimate":{"model":"your-model","currency":"USD","costPerMinute":0.01,"secondsPerMinute":[3,10],"basis":"Your service rate date and measured processing conditions"}}
```

The numerical values above illustrate the protocol, not a provider quote. The UI multiplies the rate and measured processing range by selected recording minutes. Invalid estimates or a different model are rejected; unknown prices are shown explicitly and actual charges/queue times may differ. No media is sent for this estimate check. An Otter subscription is not an automatic API integration; supported transcript exports can be uploaded manually.

### Independent local backups

The header **Back up** downloads project records as JSON without Google. **Include original files** produces a ZIP containing the project, manifest and all cached originals, regardless of file type; total originals are limited to 500 MB for browser memory. Missing originals cause an explicit error rather than an incomplete full backup. **Restore project backup** accepts JSON or ZIP, validates records/manifest and checks file integrity before restoring. Links and local paths remain references; a data-only JSON does not embed media. Browser autosave journals can separately be exported through Version history → Export history.

## Development checks

```sh
npm test
npm run build
npm run samples:generate
```

The sample videos are included. To regenerate them, adapt the FFmpeg and font paths in `scripts/generate-demo-media.py` to your environment.

## Current boundaries

This is a single-writer, local-first prototype. Each connected project uses one native Google spreadsheet. The app writes changed tables in an atomic batch, then reads them back. Check sheet changes and review a three-way comparison before applying remote changes; independent changes combine and conflicts require a choice. Historical Sheets previews use the Drive revisions API and a first-party read-only transport. Simultaneous collaboration, arbitrary schema inference, group-interaction attribution, bulk reassignment after code splits/merges, and historical statistics are not implemented. Observations in the same session must not overlap; coding intervals may overlap.

Imported files are stored in IndexedDB and survive refresh in the same browser/origin. Clearing browser data removes that local copy. Project JSON backups include metadata, coding, and editable text, but exclude binary media and API keys. Keep original participant folders. Another browser needs either a selected local folder or access to the linked Drive files. Task recordings and unavailable reference files can be relinked. Portable binary project archives are not implemented yet.

### Open question for the spreadsheet backend

How can a second coder open a shared clip without first importing the sender’s local project?

Today, **Copy local link** bookmarks a project ID and clip ID. The browser looks them up locally and jumps to the clip’s current start time. The link carries no project data, recordings or access permissions.

Before enabling collaboration, revisit shared clip links. An authorized coder should be able to open the same task and time range in a fresh browser. Decide how to grant access to the recording separately from the spreadsheet, and distinguish missing media, missing permissions and deleted clips. Keep existing local bookmarks working.

## Interface language

The interface, built-in sample studies, sample transcripts, and guides use English. Previously saved built-in sample labels are migrated without changing IDs, time ranges, or assignments. Custom projects and user-authored content retain their original language.
