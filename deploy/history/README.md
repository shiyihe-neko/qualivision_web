# Google history reader on Cloud Run

This is the first-party, read-only transport for authenticated Google historical
Sheets exports. The frontend still owns project parsing, preview and restore.
Deploying this service does not publish or modify the frontend.

## Minimal source package

From `qualivision_web`, use a new, empty staging path:

```sh
node scripts/package-history.mjs /tmp/qv-history-source
node --test tests/history-service.test.mjs
```

The package has only `Dockerfile`, `server/googleHistory.mjs` and
`scripts/google-history-server.mjs`. Never submit the application workspace as
the Cloud Build source. It can contain environment files, research data and QA
exports. This service requires no npm packages, API keys or service-account key.

## Service configuration

- Cloud Run region: `us-central1`; request-based CPU billing.
- 1 CPU, 512 MiB RAM; minimum 0 and maximum 1 instance; concurrency 2.
- Request timeout: 120 seconds; Google export deadline: 90 seconds.
- Runtime identity: dedicated `qv-history-reader` service account with no project
  roles and no user-data access. It uses each request's short-lived user token.
- `PORT` and `K_SERVICE` are supplied by Cloud Run. Local runs stay loopback-only.
- `QV_HISTORY_ORIGINS`: exact comma-separated web origins. No wildcard. Explicit
  HTTP loopback origins are supported for isolated local QA; hosted app origins
  must use HTTPS.
- `QV_HISTORY_FILE_IDS`: optional comma-separated file allowlist. During initial
  deployment, configure **only the independent synthetic QA spreadsheet**.
- `/health`: credential-free status only. `/google-revision`: POST requires a
  trusted Origin, Google bearer token and file/revision IDs. It never writes a
  spreadsheet, retains a file, or logs a token or signed export URL.
- Exports are bounded to 50 MiB and sent with chunked HTTP/1 output to accommodate
  Cloud Run's 32 MiB non-streaming response limit.

The HTTPS endpoint must be reachable by the web app. Cloud Run's own invoker IAM
check cannot accept the user's Drive-scoped OAuth bearer token; authorization of
the Google file still happens through Google on every export. Keep the test file
allowlist until release review approves production use. CORS alone is not an
authentication mechanism.

## Budget alerts

Use one **monthly USD 10 alerts-only budget**, scoped to `qualivision-519222`,
all services. Thresholds at 50% and 100% of actual spend correspond to USD 5 and
USD 10. Notify billing administrators/users and project owners. This includes
Run, Build and Artifact Registry costs for this project, not other projects or
the users' Drive storage purchases. Alerts and instance limits do not provide a
hard dollar cap, and billing notifications can be delayed.

## Verify before frontend release

1. Verify the deployed service is Ready and its service account, scaling, CPU
   billing and environment values match the configuration above.
2. Point **only the namespaced local QA build** at
   `VITE_GOOGLE_HISTORY_URL=https://SERVICE.run.app/google-revision`. Keep the
   production frontend and its storage unchanged.
3. In the synthetic project, connect the school Google account, preview a known
   old Google revision, inspect literal measure/coding values and restore locally.
   Confirm the safety checkpoint remains and the cloud Sheet stays unchanged.
4. Verify server request logs contain a successful POST without credentials or
   response payloads; test missing credentials, untrusted origin and an
   unapproved file using synthetic request values only.
5. Before a later production frontend release, explicitly review and change the
   file/origin allowlists. Leave the frontend unpublished until separately asked.

## Jan 2 production integration review

The Pages builder now uses `scripts/studio-services.mjs` to include the deployed
HTTPS reader by default. `VITE_GOOGLE_HISTORY_URL` can explicitly override it or
disable it with an empty value. Unsafe/non-HTTPS or credential-bearing production
URLs fail the build. No token or project content is embedded in this setting.

The isolated QA build's `--published-services` flag uses the **same** configuration
loader, without using production project storage. The school test Sheet's actual
revision-13 preview returned HTTP 200 with this configuration on Jan 2.

The following service changes are **proposed, not applied**. Automatic approval
review rejected this access expansion. A specific confirmation is pending; do
not activate it through another account, shell, or indirect route before approval.

| Setting | Deployed | Proposed after explicit approval |
| --- | --- | --- |
| `QV_HISTORY_ORIGINS` | `http://127.0.0.1:5187` | `http://127.0.0.1:5187,https://shiyihe-neko.github.io` |
| `QV_HISTORY_FILE_IDS` | One synthetic QA Sheet | Remove the environment variable; Google still verifies the caller's existing Drive-file access |
| Runtime IAM / Google OAuth scopes | Existing least-privilege setup | Unchanged |
| Scaling / billing / timeout | min 0, max 1, request billing, 120 seconds | Unchanged |

Removing the file-ID restriction is not equivalent to granting the runtime
account Drive access. Requests still need a valid user token, and Google still
checks the token's scope and file permissions. **Do not set the variable to an
empty string**: that creates an explicit empty allowlist and denies every file.
If rollback is needed, restore both deployed values from the table, or route
traffic back to the previously verified revision. Review health, exact-origin
preflight, missing/invalid credentials and a synthetic historical export after
activation. Keep real research files out of the acceptance run.

Production frontend publication is a separate release action. Local production
configuration success is not evidence that the currently published page has
changed. See [the finite QA record](../../docs/NON_AI_CLOSEOUT_QA_2027-01-02.md).

## References

- [Cloud Run container contract](https://docs.cloud.google.com/run/docs/container-contract)
- [Cloud Run response limits](https://docs.cloud.google.com/run/quotas)
- [Cloud Billing budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets)
