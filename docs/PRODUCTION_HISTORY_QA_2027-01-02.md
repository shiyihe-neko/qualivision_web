# Google history production activation · 2027-01-02

**P01 backend activation: Closed PASS.** User explicitly authorized adding the
production web origin and removing the single-test-Sheet restriction. The earlier
automatic approval block is resolved by that specific authorization. No frontend
publication or repository push occurred; no real research data was accessed.

## Deployed change

| Item | Verified state |
| --- | --- |
| Project / service | `qualivision-519222` / `qualivision-history-reader`, `us-central1` |
| Revision | `qualivision-history-reader-00002-fks`; healthy, 100% traffic; deployed Jan 2 at 06:31:04 MST |
| Origins | `http://127.0.0.1:5187,https://shiyihe-neko.github.io` — exact origins, no wildcard |
| File allowlist | `QV_HISTORY_FILE_IDS` removed, not set to an empty string |
| Image | Same digest `85c50afe598e44314714cc47b843584f4248c82e4c8e6f0c76434c8565e83601`; no new build |
| Billing / scale | Request-based; min 0, max 1; CPU 1, memory 512 MiB, concurrency 2, timeout 120 s, CPU boost disabled |
| Identity / permissions | Existing dedicated history-reader service identity; no IAM or OAuth scope changes, no keys created |
| Frontend | Existing v0.7.77 release unchanged; local Pages/QA builder already supplies the reader endpoint |

The Console deployment diff contained only the origin change and deletion of the
file-ID environment variable. No Cloud Shell credential access was needed.
Google still checks the caller's short-lived token and app-authorized file access
(`drive.file`) on every read. Removing the test-file restriction does not grant
the runtime service account access to Drive. Existing public Cloud Run invocation
settings are unchanged; application-level Google authorization remains required.

## Acceptance

| Check | Observed result |
| --- | --- |
| `/health` | HTTP 200, `readOnly: true`, `no-store` |
| Production and local preflights | HTTP 204, exact matching allow-origin |
| Lookalike production hostname | HTTP 403, no allow-origin header |
| Trusted origin without token | HTTP 401 |
| Invented file ID plus explicitly invalid synthetic token | HTTP 401 from Google authorization path; no old test-file gate response |
| School account, original test Sheet | Actual browser preflight 204 / POST 200 XLSX; revision 13 preview has 3 participants, 8 tasks, 37 marks; task scores 505 and 0, errors 17 and Missing |
| School account, second test Sheet outside former allowlist | Actual POST 200 XLSX; complete Jan 1 17:02:53 MST version previews 6 participants, 9 tasks, 21 marks; all nine task scores shown |
| Incomplete early revision of second Sheet | Transport 200 XLSX, application refuses incomplete/invalid-column project; never restores partial data |
| Existing service/config tests | 6/6 pass; no source or dependency changes |

Only independent synthetic projects were opened:

- `sample-live-sheets-qa-20261230-01`, Sheet `1fzOwB16yBR4oqK7ZceogV-KchJffGTxRqxlF5z3f-M4`, isolated namespace `live-sync-20261230`.
- `synthetic-f02-live-20270101-01`, Sheet `1TvmwSU47mCbTlSbEC76eZP-v5GG311F0vg7J2LUmhGQ`, isolated namespace `f02-cloud-20270101`.

Both normal Google connections used the existing school account. Autosave stayed
off. Only Preview and Back were used; no Restore or writeback was performed.
Displayed Sheet modification times stayed Dec 31 22:48:38 and Jan 1 17:02:53 MST,
respectively. Both QA connections were disconnected after testing. No valid
token, request authorization header or signed download URL was inspected,
printed or saved. The network evidence retains response URL/status/MIME only.

The two-Sheet check establishes that the deployed reader accepts another
app-authorized file. It does not claim all revisions are valid projects: the
incomplete early revision was explicitly rejected. Existing restore, conflict,
backup and bidirectional-sync baselines were not repeated or reclassified.

## Release boundary and rollback

The backend is ready for the approved production origin. Production CORS was
tested directly; actual Google reads used the local isolated build with the same
production service configuration. **The unpublished new frontend has not been
tested at the production web URL.** That final UI check belongs to a later
explicitly authorized frontend release. It is not a remaining backend permission
request, and no additional user authorization is needed for this completed gate.

Rollback: route traffic to `qualivision-history-reader-00001-f8g`, or redeploy the
same image with origins `http://127.0.0.1:5187` and file IDs
`1fzOwB16yBR4oqK7ZceogV-KchJffGTxRqxlF5z3f-M4`. Keep the same resource limits
and runtime identity. No rollback was necessary.

## Evidence

All evidence is local at [outputs/cloud-history-production-20270102](../outputs/cloud-history-production-20270102):

- [Deployed revision screenshot](../outputs/cloud-history-production-20270102/evidence/cloud-revision.jpg) and [revision/environment DOM](../outputs/cloud-history-production-20270102/evidence/revision.txt).
- [Scaling](../outputs/cloud-history-production-20270102/evidence/scaling.txt), [runtime security settings](../outputs/cloud-history-production-20270102/evidence/security.txt).
- [HTTP acceptance checks](../outputs/cloud-history-production-20270102/evidence/http-checks.json).
- [First Sheet read](../outputs/cloud-history-production-20270102/evidence/school-history-read.json) and [preview](../outputs/cloud-history-production-20270102/evidence/school-history-preview.jpg).
- [Second Sheet read](../outputs/cloud-history-production-20270102/evidence/second-sheet-read.json), [complete preview](../outputs/cloud-history-production-20270102/evidence/second-sheet-preview.jpg), [incomplete-version refusal](../outputs/cloud-history-production-20270102/evidence/second-sheet-old-preview.txt).
- [Service/config tests](../outputs/cloud-history-production-20270102/evidence/service-tests.txt) and [isolated build](../outputs/cloud-history-production-20270102/evidence/qa-build.txt).

The evidence-path links above are relative to `docs/`; the directory itself is
outside the production build and is not published.
