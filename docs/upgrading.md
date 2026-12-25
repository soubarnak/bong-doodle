# Upgrading

What a running installation has to know before it moves to a newer version. Anything not listed here
needs nothing from you: database migrations run by themselves when the server starts.

## The rename to Bong Doodle

The project had another name until December 2026. Saved designs, histories, comments, agent keys, settings and
browser sessions written under it keep working as they are:

- **Nothing in the database is converted.** The server reads the former names in saved designs and shows
  them under the new ones. A design takes the new names when somebody next edits it.
- **Settings** whose names start with the former name are still read. One given under both names counts
  under the new one.
- **Agents and editors** that are still set up with the former names, headers or tools keep working
  until v0.22. Set them up again from **Connect AI** before then.
- **Going back** to a version from before the rename works for every design nobody has edited since. An
  edited one shows, but the older version doesn't know the new names for its comments, prototype links and
  component instances.

### Podman (Quadlet units)

The units, volumes and secrets in `deploy/quadlets` kept their names. Follow
[deploy/quadlets/README.md](../deploy/quadlets/README.md), whose upgrade script builds the new version, restarts the app
and puts the old version back if the new one doesn't answer.

The steps for the first move to this version, with what to check afterwards, are in
[deploy-2026-12.md](deploy-2026-12.md).

### Docker Compose

The database, its user and both volumes in `docker-compose.yml` were renamed, so the new file on its own
starts an empty installation next to your data. Keep the old ones:

1. Stop the services with `docker compose down`. Leave out `-v`, which deletes the data.
2. Run `docker volume ls` and note the two volumes this installation used: one ends in `-pg`, the other in
   `-data`.
3. In `.env`, set `POSTGRES_USER` and `POSTGRES_DB` to what they were. If you never set them, both are the
   part between the project's folder name and `-pg` in the first volume's name.
4. Next to `docker-compose.yml`, make a `docker-compose.override.yml` with those two names:

   ```yaml
   volumes:
     doodle-pg:
       external: true
       name: <the volume ending in -pg>
     doodle-data:
       external: true
       name: <the volume ending in -data>
   ```

5. Run `docker compose up -d --build --remove-orphans`, then open Doodle and check that your canvases
   are there.

### Desktop app

The app has a new id, so it installs beside the former one. On its first start it takes over the former
app's folder with your sign-in and your choice of server. Remove the former app once the new one shows your
canvases.
