# Local research sessions

Research logging is optional, local, and separate from project content. It does
not start automatically, contact a telemetry service, or enter public reports.

## Run a controlled session

1. Open **Settings → AI & research → Advanced → Research mode**.
2. Expand **Experiment configuration**. Enter protocol, dataset-version and
   task-order codes, such as `pilot-v1`, `synthetic-v1`, `T01,T02,T03`.
3. Choose the permitted mechanisms and save. Start a normal session; practice
   examples remain separate. Select the current task code when changing tasks.
4. Stop the session, then use **View log** to export JSON, CSV or timing CSV.
   Export before clearing browser storage. Logs are not part of project backups.

The configuration persists for this project in this browser. Reloading or changing
projects ends logging; it does not silently start another session. A changed
source-build identifier requires reviewing and saving the configuration again.
Task order records the planned order; researchers can navigate freely. Actual
task-code changes are recorded, rather than enforced as a new task wizard.

## What the controls do

| Control | Behavior during a session |
| --- | --- |
| Allow AI requests | Off disables the effective assistance plan and rejects requests. On pins the configured service fingerprint, requested model, language and client protocol versions. Assistance levels cannot change mid-session. |
| Impact previews | Disables Codebook pre-save impact calculation, A/B difference-evidence shortcuts and proposal impact previews. Ordinary A/B results and manual source checks remain available. |
| Automatic finding review notices | Hides the automatic finding-status list labels and main notice. Manual checks and review actions remain available. It does not disable source/number validation or report-freezing protections. |

Stopping the session restores ordinary feature availability without changing the
user's saved assistance preferences. These are bounded mechanism controls, not
complete blinded experimental conditions. Source-build identity is a fingerprint
of application sources/configuration/dependency lock, not an attestation of
server model weights or an independently signed deployment artifact. Dataset
version is a researcher-supplied code; it does not freeze editable project data.

## Recorded observations and limits

- Source opens, returns to analysis, inspected differences, opened checks,
  confirmed designs, changed comparison purpose, committed human finding reviews,
  existing project-edit counts and AI request/draft/decision events.
- Object references are session-local numeric aliases. Actual project IDs,
  participant IDs, quotations, filenames, paths, reasons and typed edits are not
  added by these events. Use non-identifying condition/protocol/task codes.
- JSON contains the fixed configuration; CSV repeats its identifying codes and
  mechanism settings. Existing sessions without a configuration remain readable.
- `request_wait_ms` measures dispatch to receipt/failure/cancellation;
  `review_window_ms` measures draft availability/opening to a decision. Historical
  decided proposals do not create a new review window merely by being opened.
- Inactivity is observed after 60 seconds without pointer/key interaction, or
  while the page is hidden. Active/idle windows are interface observations, not
  measurements of thinking or cognitive effort. Request/review windows can overlap
  with activity and with each other; do not add them into a total workload score.
- Undo, redo, import and Sheet restoration of a previous review are not recorded
  as a new human finding-review decision. The project audit retains content changes.

This P0 work exercised manual sessions and controlled request sequences in tests.
It did not run a real model, establish provider-side prompt immutability, evaluate
AI accuracy, recruit users, or validate causal effects of these mechanisms.
