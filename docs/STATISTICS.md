# Statistics uses the current project data

The start screen derives its catalogue from the selected codebook, linked numeric tables and current participant/task filters. Names such as score, confidence, Group A or any palette metric are project content, not assumed schema fields.

- Dataset names and numeric variable labels come from the imported table. Only finite numeric columns are offered; zero is a value, missing values are not converted to zero.
- Each table is joined using its own configured participant or observation key. Counts show matched participants or tasks. A table with no numeric matches in the current scope has an explicit empty state. Columns from the previously selected table are not reused.
- Task duration is offered only when the selection contains a known positive task duration. Merely having an observation or a text attachment does not supply time. Coding counts require eligible timeline coding; an uncoded task is missing coding data, not a zero-count completed task.
- Only active, compatible codes in the current code scope are used. Untimed text-only codes are not silently represented as timeline frequencies or seconds. This catalogue does not introduce a new untimed-text statistics engine; such source material remains available in the evidence/report workflows.
- Only actual conditions, tasks, participant groups and saved clusters with multiple levels are offered as comparison groupings. Numeric-only participant projects have no invented tasks or timeline controls.
- Summary requires one available measure. Group tests require one measure, two groups and a valid participant-level comparison. Correlations require paired values and variation across at least three participants. Clustering requires at least two complete participant profiles and a variable that varies. Unavailable actions explain the missing prerequisite.

Derived coding measures and imported measures remain distinct. Numeric-only tasks can be clustered without requiring coding completion. If selected coding variables are also requested, tasks without eligible coding remain missing for those variables.

The UI catalogue is implemented in `prototype/statisticsData.ts`. Domain checks cover empty and text-only projects, arbitrary names, numeric-only rosters, untimed tasks, zero/missing values, unmatched table keys, independent dataset joins and statistical prerequisites.
