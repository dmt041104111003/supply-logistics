# Isolated INATrace API workflow QA

From the backend root, after the QA owner has confirmed seed and backend
readiness, set `INATRACE_QA_BASE=http://127.0.0.1:18080` and inject
`INATRACE_QA_DEMO_PASSWORD` using the approved private environment. Use Node
24; there are no dependencies to install.

```bash
node scripts/deep-qa/run.mjs --rbac-only

# Verified numeric IDs from this disposable database, not the original demo.
export INATRACE_QA_FIXTURE_IDS=local-data/deep-qa/seed-fixture-ids.json
node scripts/deep-qa/run.mjs --workflows
```

The runner rejects other origins before issuing a request, refuses login
cookies without the isolated QA prefix, and requires independently resolved
fixture IDs before making workflow writes. Both modes log in, which creates
temporary QA sessions. Workflow mode additionally creates synthetic records,
including a published label on the QA-only final product used by the linked
QR. Do not point the runner at long-lived data or try to clean up with a
wildcard. The disposable database owner handles teardown.

Cases cover the eight seeded personas, anonymous vs authenticated authorization,
product-connected vs unrelated-company access, farmer/collector and plot,
facility and value-chain state, purchasing, processing, transfer, quote approval
and rejection, payment and ledger, product order, dashboard CSV and GeoJSON,
and label publication. The linked case traverses a single purchase from its
created farmer and plot through A's processing into X's approved shipment and
packing. It verifies the private lineage and exact exported polygon as well
as the anonymous QR timeline and same-final-product label.

Stdout is NDJSON: a header, a row per scenario, and a summary. Request entries
carry method, route, expected and actual HTTP statuses, API status, and
correlation ID. Body text, headers, query parameters, coordinates, and opaque
QR and label keys are excluded. Failed cases exit nonzero; independent
scenarios continue and prerequisite failures are reported explicitly.

For an authorized browser capture only, set `INATRACE_QA_BROWSER_HANDOFF=1`
and use the private run-owned `TMPDIR`. The linked case writes
`<runId>-browser-pair.json` there after verifying the published label and
terminal stock. Do not copy that file or its route into retained QA evidence.
