# Reviewable AI proposal contract v1

Local implementation, 2026-12-31. This describes the new client and domain review path. No real provider adapter or inference was verified in this batch. Existing transcription endpoints remain separate and compatible.

## Connection and request

Use the existing **Settings → AI & research → AI service** endpoint/model settings. The endpoint base receives `POST /propose`, with JSON `{model, input}`. An optional in-memory key is sent as `Authorization: Bearer …`; it is not added to the project or proposal journal. Remote endpoints require HTTPS; loopback development may use HTTP. Redirects are rejected. The service must permit the intended app origin through CORS and implement its own authentication, authorization, quotas and provider secret handling.

`input` is an `AIInput` from `prototype/aiProposals.ts`:

```ts
{
  version: 1,
  project: string,
  stage: 'preparation' | 'codebook' | 'coding' |
         'comparison' | 'analysis' | 'reporting',
  taskId?: string,
  book: string,
  includeText: boolean,
  prompt: string,
  context: {
    codes: CodeContext[],
    clips: ClipContext[],
    texts: TextContext[]
  },
  fingerprint: string
}
```

- Code context includes stable code ID, label, definition, version and interval/point/text kind.
- Clip context includes existing assignment/clip/code/task IDs, bounds, memo, source anchors and recording revision/offset/duration references. These are references, not uploaded video or audio. The client never claims the model viewed those originals.
- Optional text context includes material ID, revision and existing text. It is opt-in for each request.
- A codebook request with no task sends definitions only; coding requests require a chosen task on the original timeline. Current coding proposals only relabel existing assignments within the same time span and kind.
- Up to 50 selected clips, 60,000 serialized context characters and a 4,000-character question. Oversized input is rejected before sending. The current path does not include arbitrary table rows, chart state or statistics; analytical operations are still future work.
- The user can inspect the exact payload and confirm before sending. Off blocks transport; Practice retains explicitly scripted examples. Proactive/Automatic do not silently transmit or accept changes in this implementation.
- Client timeout is 120 seconds with an AbortSignal and Cancel request. Aborting the browser request cannot guarantee that a remote provider stops processing or billing; a future job adapter must expose cancellation/cost semantics.

## Response

Return JSON with an `artifact` member, one of:

```ts
// stage: codebook
{ kind: 'codebook', codes: [
  { label: string, definition: string, kind: 'interval' | 'point' | 'text' }
] }

// stage: coding
{ kind: 'coding', suggestions: [
  { assignmentId: string, codeId: string, reason: string }
] }

// other stages: a reviewable note, not an executable analysis/report
{ kind: 'critique', text: string, citations: string[] }
```

Validation is in `validateArtifact`:

- Codebook: 1–20 distinct labels, label ≤100 and definition ≤3,000 characters; kind must be recognized. Duplicates against current codebook are also blocked when accepting.
- Coding: 1–50 unique existing assignment IDs; code IDs must belong to the supplied context and match interval/point kind. No new time bounds, arbitrary operations or network instructions are accepted.
- Critique: text ≤12,000 characters; up to 50 citations, each a supplied clip or text material ID. A valid ID does not prove that the text supports the interpretation.
- Response text over 150,000 characters, invalid JSON, non-2xx status, unknown artifacts or invented references fail without changing project content. Errors/cancellation are retained as events.

The adapter must treat user material as data and return structured drafts only. Client validation is a second boundary, not a substitute for provider security or factual review. This endpoint has no arbitrary SQL, JavaScript, Python or shell executor.

## Review and persistence

`Study.aiProposals` is an optional append-only event journal. Events include ID, run, timestamp, stage input/snapshot, model/endpoint, original or human-edited artifact, outcome and output IDs. Event types are requested/received/draft-saved/accepted/edited/rejected/failed/canceled. Existing transcription `aiReviews` is retained separately.

- Save draft retains manual edits across reload; received model artifact stays unchanged.
- Before acceptance, recalculate the input fingerprint. Changed definitions, assignment context, source revision or unreviewed source anchors block acceptance; rejection is still allowed.
- Codebook acceptance adds reviewed codes. Coding acceptance creates a separate **AI reading N** plan and keeps original assignments/current plan intact.
- Preview coding impact uses a transient copy, the exact task IDs and existing `comparePlans`/StreamComparison. Cancel preview writes nothing. Difference selection reuses source playback.
- Domain command records `originRunId`. Guarded Undo reverses outputs without erasing the recorded decision; if output was undone/removed, its history states this and hides the unavailable comparison shortcut.
- Critique acceptance keeps a reviewed note in this journal; it does not silently publish a finding or a report.
- Project JSON, ZIP and the **AI proposals** Sheets tab retain the journal. Dec 31 independent live Sheets QA saved four synthetic events and recovered them unchanged into fresh test storage; real provider inference is still not implied. See [live-field QA](LIVE_NEW_FIELDS_QA_2026-12-31.md).

Inputs and rejected drafts may contain sensitive study text and grow storage. No automatic cleanup or archival policy is implemented. This is editable project provenance, not authenticated or tamper-proof institutional audit storage.

Jan 1 update: internal proposal and transcription records are inspectable under
**Advanced → AI activity**, including failures without a received draft. Reports
omit this process history by default; exports can attach an optional short
project-level AI use statement. Frozen editions retain a versioned usage summary
from their freeze time. See [provenance and report QA](AI_PROVENANCE_REPORT_QA_2027-01-01.md).

## Local verification and remaining work

The primary Settings view has an AI master switch, the draft/acceptance/publication policy and proposal history. Six stage levels, connection and research-session settings are inside collapsed **Advanced**. A first enable with all stages Off initializes On demand; ordinary master off/on retains existing stage choices. Sending needs explicit confirmation; acceptance still uses the existing review path, and publishing a report remains a user action. The live test finished with AI Off and made no model calls.

`tests/aiProposals.test.ts` covers Off/no fetch, bounded structured transport, malformed/unknown/duplicate artifacts, stale source rejection, separate plan creation, human edits, guarded Undo, output availability, stable display rename, exact task impact scope, and Sheets codec/disjoint-event merge. Synthetic UI drafts exercise preview→source→accept/Undo and codebook Save draft→reload→Reject.

Real inference, model quality, billing/cancellation, media jobs/chunk offsets, persisted run recovery, bulk review, new coding boundaries, semantic search, analytical transformations, sourced memory and AI-led orchestration remain unimplemented or unverified. Select a provider/budget and test with authorized independent data before enabling them.
