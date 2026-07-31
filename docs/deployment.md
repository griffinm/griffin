# Deployment

Production runs on a single self-hosted VM. There is no cloud environment — the
`env.prod.template` references to AWS Secrets Manager are left over from an old
k8s scheme (removed in `70357db`) and are no longer used.

## Production host

| | |
|---|---|
| Host | `server-vm` — `griffin@192.168.11.51` (SSH key auth) |
| Compose root | `~/docker/docker-compose.yml` (an `include:` of `~/docker/compose/*.yml`) |
| Notes services | `~/docker/compose/notes.yml` |
| Shared infra | `~/docker/compose/infra.yml` (Postgres, Redis, Typesense, cloudflared, Grafana/Prometheus) |
| Secrets | `~/docker/.env` on the host — **not** in this repo |
| Docker network | `prod` (bridge), shared by every app on the box |

> The `~/.ssh/config` alias `server-vm` may point at a stale `192.168.1.x`
> address. That subnet is unreachable from the dev VM (`dirt-vm`, on
> `192.168.11.0/23`); use `192.168.11.51` directly.

### Containers

| Container | Image | Host port |
|---|---|---|
| `notes-ui` | `nas.malfin.com:10100/notes-ui:<git-sha>` | 10100 → 80 |
| `notes-api` | `nas.malfin.com:10100/notes-api:<git-sha>` | 10101 → 3000 |
| `postgres` | `postgres17-pgvector:local` | 10600 → 5432 |
| `redis` | `redis:7-alpine` | 10601 → 6379 |
| `typesense` | `typesense/typesense:27.1` | 10602 → 8108 |

Postgres, Redis, and Typesense are **shared with the other apps on the box**
(budgeting2, photos, tapo, …). Never `docker compose down` the infra stack to fix
something notes-specific.

### Releasing

`./push-to-docker.sh` builds both images, tags them with the short git SHA, and
pushes to the registry at `nas.malfin.com:10100`. Deploying is then a manual step
on the host: bump `NOTES_API_IMAGE` / `NOTES_UI_IMAGE` in `~/docker/.env` and
`docker compose up -d notes-api notes-ui`.

### Maintenance scripts do not exist in production

`Dockerfile.api` deliberately copies only `dist/apps/api`, `node_modules` and
`apps/api/prisma` — the `COPY … src/scripts` line is commented out, and the root
`package.json` is not in the image either. So **no `npm run …` maintenance script
can be run in the container.** The entrypoint runs `prisma generate && prisma db push`
and nothing else.

Two consequences worth knowing before you plan a data change:

- **Schema** changes apply themselves on container start (`db push`).
- **Data** backfills have to be run against production from a dev machine. The prod
  Postgres publishes `0.0.0.0:10600 → 5432` on the host, so a direct connection works
  without a tunnel:

  ```bash
  # take a rollback dump FIRST, always
  ssh griffin@192.168.11.51 \
    'docker exec postgres pg_dump -U griffin -d notes_production -Fc --no-owner --no-acl' \
    > ~/notes_production-pre-<change>.dump

  PGPASS=$(ssh griffin@192.168.11.51 'docker exec postgres printenv POSTGRES_PASSWORD')
  DATABASE_URL="postgresql://griffin:$PGPASS@192.168.11.51:10600/notes_production" \
    npm run <script>            # dry run first — both backfills default to dry-run
  ```

  (That the prod database is reachable on the LAN at all is worth a second look sometime.)

- **The search index** is the exception: `GET /api/search/rebuild` is the only
  reindex path that exists in production. It is `AuthGuard`ed and reads the `jwt`
  cookie, so hitting it from a signed-in browser is the supported way to run it.
  It shares `indexDocuments.ts` with `npm run refresh-typesense`, so the two now
  produce identical indexes.

> ⚠️ **Order matters when the extraction logic changes.** Rebuilding the index against
> an API that is still running the old code re-indexes the whole corpus wrongly. Deploy
> first, then rebuild. As of the T1-2 change, production's DB has been backfilled and
> repaired but its Typesense index is still the old one — **hit `/api/search/rebuild`
> once after that release deploys.**

## Database

Production data lives in the `notes_production` database inside the shared
`postgres` container, owned by role `notes_user`. Local dev uses the `notes`
database in the `notes-db-1` container from this repo's `docker-compose.yml`.

### Refreshing local from production

Dump straight out of the prod container over SSH, then restore into the local
one. Both are Postgres 17, so the binary custom format transfers cleanly.

```bash
# 1. (optional) rollback snapshot of the current local DB
docker exec notes-db-1 pg_dump -U griffin -d notes -Fc --no-owner --no-acl > local-rollback.dump

# 2. dump production
ssh griffin@192.168.11.51 \
  'docker exec postgres pg_dump -U griffin -d notes_production -Fc --no-owner --no-acl' \
  > notes_production.dump

# 3. recreate the local database
docker exec notes-db-1 psql -U griffin -d postgres \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='notes' AND pid<>pg_backend_pid();" \
  -c "DROP DATABASE IF EXISTS notes;" \
  -c "CREATE DATABASE notes OWNER griffin;"

# 4. restore
docker cp notes_production.dump notes-db-1:/tmp/notes_production.dump
docker exec notes-db-1 pg_restore -U griffin -d notes --no-owner --no-acl /tmp/notes_production.dump

# 5. apply any schema changes that are ahead of production
npm run prisma:push

# 6. rebuild the local search index against the new data
npm run refresh-typesense
```

Notes on the steps above:

- `--no-owner --no-acl` is required: prod objects are owned by `notes_user`, which
  does not exist locally (local runs as `griffin`).
- The dump carries the `pg_trgm` extension, which stock `postgres:17` provides —
  the pgvector build is only needed by other apps sharing that container.
- Step 5 matters because schema changes reach the local DB via `prisma db push`,
  not migrations, so a working branch is often a column or two ahead of prod.
  `npx prisma migrate diff --from-url <local> --to-schema-datamodel prisma/schema.prisma --script`
  shows the gap before you push.
- Media (S3) and the Typesense index are **not** part of the dump. Attachment URLs
  will resolve against the shared `griffin-media` bucket; search will be empty
  until step 6.
