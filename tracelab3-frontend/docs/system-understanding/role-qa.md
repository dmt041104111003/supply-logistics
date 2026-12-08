# Role-based QA

Use disposable fixtures, not the running development database. Backend integration tests start a disposable database via Testcontainers; PostgreSQL is selected with `INATRACE_TEST_DB=postgresql`. For manual end-to-end work, `src/main/resources/db/seed/postgres-deep-qa.sql` in the backend requires the isolated PostgreSQL instance on `127.0.0.1:55433`, the demo seed and explicit opt-in. Use `rehearsal=on` to roll back a dry run.

| Actor | Positive and denial cases |
|---|---|
| Anonymous / mobile guest | Public QR only if published; no protected API or guest synchronization. |
| USER + COMPANY_USER, MANAGER or ACCOUNTANT | Create farmer/plot, receive stock, process, pay and place orders where enrolled; deny equivalent foreign-company requests. |
| COMPANY_ADMIN | Update facilities and memberships for own company; deny changes in another company. |
| REGIONAL_ADMIN | Exercise account approval within scope; deny foreign administration and unsupported status changes. |
| SYSTEM_ADMIN | System settings, user administration and product publication; test stock endpoints both with and without company membership. |

For every mutation verify persistence, then reload the relevant Vietnamese screen and exercise one failure path. Check lists, empty states, dialogs and toasts separately. In this run no fixture was inserted: Docker was unavailable and the dedicated QA port was not listening.

Observed on the authenticated local stock route: `requestType=COUNT` returned HTTP 200 with count zero; `requestType=FETCH&limit=1` returned HTTP 500. A scoped Java Flight Recorder capture confirmed PostgreSQL looked for `stockorder."createdBy_id"` while the existing instance has `createdby_id`. The PostgreSQL repair migration renames legacy audit columns or copies their values into empty canonical columns when both exist. Tested twice on an isolated PostgreSQL fixture, including preservation of populated audit data. The running local database still needs the migration applied and the list request replayed.
