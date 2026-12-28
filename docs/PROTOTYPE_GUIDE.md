# Prototype scenarios and testing guide

## Getting started

Run `npm run dev -- --host 127.0.0.1` and open the printed address. Switch between two built-in studies with **Current study**. **Reset sample** restores the selected sample; export a backup first to keep edits.

All sample data is synthetic. `screen.mp4` illustrates a task interface; `room.mp4` is a context-camera illustration. Both are silent, program-generated recordings reused across participants and sessions. Sample transcripts and coding are manually constructed test fixtures, not inferences about real participant behavior.

The interface and built-in examples are in English. Your own imported content keeps its original language.

## Participant folder workflow

For folder imports, batch tags, audio-only participants, supporting materials, editable scripts, and source-scoped coding, start with the [participant workflow and acceptance checks](PARTICIPANT_WORKFLOW.md). Download the folder ZIP from the in-app guide.

## Scenario A: Comparing two sessions for the same person

Select **From first exploration to fluent use**. Research question: how do exploration and reflection change when a person uses a tool again?

- Three participants, each with two 96-second sessions: six observations.
- Two cameras per session; screen time is the reference, context-camera time is +2 seconds.
- One-row-per-participant background data with experience and confidence scores.
- Duration codes: **Exploration**, **Reflection & checking**. Point codes: **Request help**, **Retry**.

Review a segment, add an interpretation, and open the other session for contextual comparison. Filter to one participant and compare sessions/phases, or use SQL to group observations by experience.

External fixture: `public/samples/session-background.csv`. Initial project backup: `sessions-project.json`.

## Scenario B: Tasks, conditions, and unequal record counts

Select **Interface strategies & task performance**. Research question: how do help requests and strategies differ across basic interface A and assisted interface B, and how do these processes relate to performance?

| Observation | Participant | Session | Task | Condition | Session seconds | Score | Errors |
|---|---|---|---|---|---|---|---|
| O01 | P01 | P01-S1 | Route planning | A | 0–48 | 7 | 3 |
| O02 | P01 | P01-S1 | Route planning | B | 48–96 | 9 | 1 |
| O03 | P01 | P01-S2 | Information search | B | 0–48 | 8 | 1 |
| O04 | P02 | P02-S1 | Route planning | A | 0–48 | 5 | 4 |
| O05 | P02 | P02-S1 | Route planning | B | 48–96 | 8 | 2 |
| O06 | P02 | P02-S2 | Information search | A | 0–48 | 6 | 3 |
| O07 | P03 | P03-S1 | Route planning | A | 0–48 | 6 | 3 |
| O08 | P03 | P03-S2 | Information search | B | 0–48 | 8 | 1 |

P01/P02 each have three observations; P03 has two. Missing combinations are not filled with zeros. This illustrative dataset is not a fully crossed experiment and does not establish causal effects.

## Step-by-step checks

Reset the task sample before checking expected numerical results.

| Check | Action | Expected result |
|---|---|---|
| Synchronization | Play P01/O02 and seek to session second 60 | Screen time is about 60s; context time is about 62s. Both cameras play, pause, and seek together. O02 covers 48–96s. |
| Point event | Pause O01 at 10s, add a note, click Request help | Evidence count goes from 5 to 6, with a point mark. It survives refresh. |
| Duration segment | Select Exploration, set start 10/end 16, save; alternatively click the same code while playing to mark start/end | A segment appears. Invalid or out-of-observation times are rejected. |
| Multiple labels | Add Reflection & checking to evidence E1 | Both labels refer to one evidence item. Total coverage does not double-count it. |
| Revisions | Edit a code name, definition, or parent; enter a reason | Before/after states and versions are visible. Parent options exclude the code and its descendants. |
| Archiving | Archive Request help with a reason | Evidence remains. Default active-code statistics exclude those assignments. Explicitly selecting the archived code still retrieves them. |
| Valid import | Import task-performance.csv at observation level using observation_id | All 8 records match. The imported dataset becomes available for analysis. |
| Single participant | Import single-participant.csv at participant level, restrict scope to P01, select the no-ID binding option | The one row is linked to P01. Multiple rows cannot be silently assigned to one person. |
| Invalid IDs | Import invalid-duplicate.csv / invalid-unknown.csv | Duplicate O01 / unknown O99 are reported, and import is disabled. |
| Missing measurements | Import missing-performance.csv and select its score field | B has 3 valid observations, 1 missing value, and mean 8. Missing values are not zero. |
| Conditions | Select Request help and compare by condition, using equal observations | A=2 and B=1. Including Retry in all active point codes gives A=3 and B=2. |
| One person, one task | Filter P01 and Route planning, compare conditions | Only O01/O02 remain, covering A and B respectively. |
| External scores | Select Task performance and score, compare conditions | Equal-observation means A=6/B=8.25. Equal-participant means A=6.167/B=8.167. |
| Evidence navigation | Click a bar, select a source observation, open its evidence | The workspace opens the observation and the linked task recordings seek to the evidence time. |
| Incomplete versus zero | In Annotations, uncheck Complete under the selected codebook for this task | In Complete only, incomplete tasks are excluded. Completed tasks without the code count as zero. |
| Clip review | Change a code definition used by several clips, then check Complete in Annotations | Pending clips remain available for playback and selective updates in Evidence for this task and in Codebook across tasks. |
| DSL | Change mark.type from bar to point and apply | The real Vega-Lite chart redraws; invalid JSON/configurations show an error. |
| SQL | Run the default SELECT or a custom read-only query | Default results have mean_events A=3/B=2. Results export to CSV. |
| Saved views | Change filters/measure/DSL, save, reload | Configuration is restored and values are recalculated. Run custom SQL again. |
| Backup | Export JSON, edit a note, restore the JSON and confirm replacement | The backed-up note returns. Video binaries and API keys are excluded. |
| Personal materials | Create a project, edit task/condition/times, set session duration, relink videos | The project starts empty. Import participant folders; files stay local and survive refresh in this browser. JSON backups exclude media binaries. |

## SQL and visualization

`observations` contains filtered observation-level coding summaries and the selected external fields prefixed with `external_`.

`coding` has one row per evidence item in the selected scope, including times and notes. Multiple labels do not duplicate evidence rows.

`external_data` is the original selected external table. It is not automatically restricted by observation filters; join by ID when appropriate.

```sql
SELECT [condition], AVG(event_count) AS mean_events, COUNT(*) AS n
FROM observations
GROUP BY [condition]
```

Compare experience groups:

```sql
SELECT [group], AVG(duration_percent) AS mean_coverage
FROM observations
GROUP BY [group]
```

Chart datasets are `comparison` (built-in grouped summary), `observations`, and `query_result` (SQL output). To visualize SQL output, change the dataset name and field mappings:

```json
{
  "$schema": "https://vega.github.io/schema/vega-lite/v5.json",
  "data": {"name": "query_result"},
  "mark": "bar",
  "encoding": {
    "x": {"field": "condition", "type": "nominal"},
    "y": {"field": "mean_events", "type": "quantitative"}
  }
}
```

Default charts support evidence navigation using the `label` grouping. Arbitrary custom SQL charts do not automatically provide evidence drill-down; their linking semantics need to be defined.

## Testing the AI protocol

Run `npm run ai:mock`. In **AI & settings**, use `http://localhost:8787` and model `demo`. Test the connection, choose P01-S1, select `public/samples/screen.mp4`, and explicitly confirm sending it. The selected recording should gain a new AI transcript marked `[MOCK fixture, not AI transcription]`.

The mock returns fixed text. It does not call a model, recognize media, or save files. Real inference requires your own compatible adapter. Coding-suggestion generation and accept/reject interactions are not implemented yet.

## Data conventions

- Participant attributes: one row per person, linked by participant_id.
- Task measurements: one row per observation, linked by observation_id. Other column names can be selected in the import wizard.
- Blank means missing. A dataset join key must be unique. Aggregate repeated measures first, or link each to a distinct observation.
- Observations in one session must not overlap in this template. Coding intervals may overlap; coverage is their temporal union.
- Parent-code summaries include descendants. Active-code scope excludes direct assignments to archived codes.
- Revisions retain earlier definitions. Charts use current code relationships; historical codebook statistics and bulk split/merge operations are not implemented.
- Browser data does not automatically sync to GitHub, cloud storage, or other browsers.

## Verification

- Domain tests cover both templates, event/duration coding, hierarchy, deduplication, interval unions, archiving, filtering, weighting, CSV handling, backup validation, and unreviewed versus zero values.
- The English-language migration also checks that existing IDs, timings, assignments, custom projects, and user-authored notes are preserved.
- TypeScript and production builds pass. Large optional Vega/SQL/legacy chunks produce size notices.
- Browser checks covered synchronized playback, coding edits and refresh, revisions, valid/rejected CSV imports, aggregate results, SQL, backup restore, the mock adapter, and responsive layout.
- Real long recordings, large datasets, provider services, additional browsers, and user-study workflows require further validation.
