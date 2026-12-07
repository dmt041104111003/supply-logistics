# Getting started

Running the INATrace backend on a development machine. Configuration is covered separately in [Configuration](configuration.md).

## Requirements
* Java `25`
* Maven `3.8.5`
* Docker with Compose, for MySQL `8.4.11` (or your own MySQL `8.4.11`)

## Optional
* Mailpit, to catch the e-mails the backend sends (the compose file below starts it)

## How to run
1. Clone the repository

2. Import as maven project to your preferred IDE

3. Prepare environment
   1. [Create database](#create-database)
   2. (*OPTIONAL*) [Email testing](#email-testing)
   3. [Spring configuration](configuration.md)

4. Run `INATraceBackendApplication.java`

### Create database

`compose-dev.yaml` in the project root starts the development infrastructure, MySQL and
[Mailpit](#email-testing):

```
docker compose -f compose-dev.yaml up -d
```

MySQL listens on `localhost:3306`, with database, user and password `inatrace`. Tables
will be created and prefilled with starter data on application startup. The data is kept
in a Docker volume between restarts:

```
docker compose -f compose-dev.yaml down       # stop, keeping the data
docker compose -f compose-dev.yaml down -v    # stop and erase the data
```

### Local PostgreSQL demo

This is an opt-in fresh installation, not a migration of existing MySQL data.
The Compose service publishes PostgreSQL only on loopback. Its separate volume
and project do not affect MySQL. The backend also binds to loopback. No Fabric
network, mail server, or external integration is needed.

From the backend root, in Bash with Java 25 and `psql` on `PATH`:

```bash
# Run once; do not replace the secrets while reusing the volume.
umask 077
test ! -e .env.postgres.local && (
  printf '%s\n' 'INATRACE_DATABASE_PORT=55432' 'SPRING_DATASOURCE_USERNAME=inatrace'
  printf 'SPRING_DATASOURCE_PASSWORD=%s\n' "$(openssl rand -hex 24)"
  printf 'INATRACE_POSTGRES_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)"
  printf 'INATRACE_AUTH_JWTSIGNINGKEY=%s\n' "$(openssl rand -hex 48)"
) > .env.postgres.local
set -a; . ./.env.postgres.local; set +a
docker compose -f compose-postgres-local.yaml up -d --wait
docker compose -f compose-postgres-local.yaml exec -T -e SPRING_DATASOURCE_PASSWORD \
  postgres psql -U postgres -d inatrace < src/main/resources/db/seed/postgres-local-bootstrap.sql

mvn -B -ntp -DskipTests package
java -Duser.timezone=UTC -jar target/app.jar --spring.profiles.active=postgres \
  '--spring.config.location=classpath:/application.properties.template[.properties],classpath:/application-postgres.properties' \
  --logging.file.name=local-data/backend.log
```

Use `5432` instead of `55432` in `.env.postgres.local` if the default port
is free. The explicit Spring locations load the baseline before the PostgreSQL
overrides. Hibernate builds the fresh schema; Flyway applies Java, common and
PostgreSQL-specific migrations, not the MySQL SQL directory. The bootstrap
creates the `inatrace` database owner (not a PostgreSQL superuser), `unaccent`
and `pgcrypto` in the dedicated demo database only.

After the backend logs that it has started, seed in a second shell. Use the
demo password only on an isolated development system:

```bash
set -a; . ./.env.postgres.local; set +a
read -rs -p 'Local demo account password: ' INATRACE_DEMO_PASSWORD; echo
export INATRACE_DEMO_PASSWORD
export PGPASSWORD="$SPRING_DATASOURCE_PASSWORD"
psql -X -h 127.0.0.1 -p "$INATRACE_DATABASE_PORT" -U inatrace -d inatrace \
  -f src/main/resources/db/seed/postgres-local-demo.sql
psql -X -h 127.0.0.1 -p "$INATRACE_DATABASE_PORT" -U inatrace -d inatrace \
  -f src/main/resources/db/seed/postgres-local-verify.sql
unset PGPASSWORD INATRACE_DEMO_PASSWORD
```

Rerunning the seed inserts missing records without overwriting existing demo
records or passwords. Sign in with, for example, `cooperative@inatrace.test`.
Cooperative, exporter and buyer are three company assignments of `COMPANY_USER`,
not additional role enums. The local frontend uses its Angular dev environment
and proxies `/api` to port `8080`; run it with
`npm run start -- --configuration=dev --host 127.0.0.1 --port 4200 --proxy-config proxy.INATrace-local.conf.json`.

Stop the foreground app processes with Ctrl+C. `docker compose --env-file
.env.postgres.local -f compose-postgres-local.yaml stop` preserves rows;
`up -d --wait` starts the database again. To erase **only this demo project**,
first stop the backend and back up anything you want to keep. Then run
`docker compose --env-file .env.postgres.local -f compose-postgres-local.yaml down -v`
and repeat the bootstrap, backend startup and seed steps. This command deletes
the entire demo PostgreSQL volume, not just seed rows.

### Email testing

[Mailpit](https://mailpit.axllent.org/) is an email testing tool for developers. It runs
an SMTP server on port `1025` which intercepts messages and displays them in a GUI. The
same `compose-dev.yaml` starts it.

The GUI is available at [`localhost:8025`](http://localhost:8025). Point the
[SMTP settings](configuration.md#smtp) at `localhost:1025` and set
`INATrace.mail.sendingEnabled = true`; any username and password are accepted.
