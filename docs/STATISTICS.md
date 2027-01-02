# Statistics uses the current project data

The start screen derives its catalogue from the selected codebook, linked numeric tables and current participant/task filters. Names such as score, confidence, Group A or any palette metric are project content, not assumed schema fields.

- Dataset names and variable labels come from the imported table. Each source contains its own measures. **Data → table → Columns & units** declares numeric/continuous/ordinal/count/duration/proportion or identifier/category/excluded roles and an optional unit. Common numeric IDs, trial and order fields are initially omitted. Role declarations never change raw values or automatically select a statistical method. Zero is a value, missing values are not converted to zero.
- Each table is joined using its own configured participant or observation key. Counts show matched participants or tasks. A table with no numeric matches in the current scope has an explicit empty state. Columns from the previously selected table are not reused.
- Cross-source selections retain the source name and stable dataset/measure binding, including when two tables share a column name. Participant-only analyses have one row per participant; task/mixed selections join actual task rows, then form participant means for tests. People without tasks are not invented missing tasks. Removed sources/columns require an explicit new selection.
- Task duration is offered only when the selection contains a known positive task duration. Merely having an observation or a text attachment does not supply time. Coding counts require eligible timeline coding; an uncoded task is missing coding data, not a zero-count completed task.
- Only active, compatible codes in the current code scope are used. Untimed text-only codes are not silently represented as timeline frequencies or seconds. This catalogue does not introduce a new untimed-text statistics engine; such source material remains available in the evidence/report workflows.
- Only actual conditions, tasks, participant groups and saved clusters with multiple levels are offered as comparison groupings. Numeric-only participant projects have no invented tasks or timeline controls.
- Summary requires one available measure. Group tests require one measure, two groups and a valid participant-level comparison. Correlations require paired values and variation across at least three participants. Clustering requires at least two complete participant profiles and a variable that varies. Unavailable actions explain the missing prerequisite.

Derived coding measures and imported measures remain distinct. Numeric-only tasks can be clustered without requiring coding completion. If selected coding variables are also requested, tasks without eligible coding remain missing for those variables.

Distribution/group dots and correlation scatterplots show actual values and link to contributing records or task/clip context where available. Large plots thin the displayed dots to at most 2,000 actual points while preserving extrema; all valid values still feed the numerical results. This display sampling is not a smaller statistical sample.

Add to report records the analysis recipe. Findings and draft report render current values; a frozen report stores fixed content. Safe deterministic Overall graphs can be redrawn with participant aliases before image export; arbitrary/custom/grouped legacy screenshots may still be withheld with an explanation. Saved clustering groups keep fixed membership and store the selected recipe/source baseline; changed data prompts review rather than silently changing groups.

The UI catalogue is implemented in `prototype/statisticsData.ts`. Domain checks cover empty and text-only projects, arbitrary names, numeric-only rosters, untimed tasks, zero/missing values, unmatched table keys, independent dataset joins and statistical prerequisites.


## Confirmed group design (local P0 increment, 2027-01-01)

New group comparisons show descriptives before a paired/independent confirmation.
Shared participants cannot be treated as independent, even if one side is missing
values. Complete-pair analysis averages valid repeated tasks within each group,
retains only people with values on both sides, and exposes the actual exclusions.
One pair or unusable variance gives descriptives without a t-test. A changed sample,
measure or missingness pattern requires confirmation again; a numeric edit alone
recalculates under the same design. Saved recipes carry the confirmation scope.
Report-number checks use that same design. Old recipes preserve legacy semantics
and are labeled as inferred from overlap.

Discovered-cluster comparisons default to descriptives, conservatively including
legacy clusters with unknown input recipes. An explicit exploratory opt-in is
available in folded details after confirming the design. Its title and saved
method remain exploratory; comparing cluster input variables does not independently
validate separation. No partially paired estimator or new test family is added.

See [P0 checks and independent reference](P0_REVIEWER_GAPS_QA_2027-01-01.md).

Saved two-plan comparisons can additionally capture their computational inputs at
Add to report → Advanced → Save comparison inputs. Findings → Advanced →
Comparison inputs separates saved/current values and contribution evidence.
The report chart stays live; use a frozen report edition to retain published
content. Old results without inputs cannot be reconstructed from today's data.
This currently covers built-in two-plan metrics, not arbitrary SQL or old engines.
