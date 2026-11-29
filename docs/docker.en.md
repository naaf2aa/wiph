# Install with Docker (experimental)

[한국어](docker.md)

> This guide was translated from Korean with AI (Claude).

Run WIPH on your own server (VPS, home server, NAS, Proxmox LXC, …) without AWS. This is an **experimental** release, so please read "How the experimental release differs" first.

## What runs

`docker/compose.yml` starts five containers.

| Name | What it does |
|---|---|
| `app` | WIPH (site and admin) plus a worker (photo conversion, AI jobs, scheduled jobs) |
| `extenddb` + `postgres` | Database for posts and members. [ExtendDB](https://github.com/ExtendDB/extenddb) (Apache 2.0) serves the AWS DynamoDB API on top of PostgreSQL, so the same code as the AWS version runs unchanged |
| `garage` | Photo and file storage. [Garage](https://garagehq.deuxfleurs.fr/) (AGPL-3.0, run unmodified as a separate service) |
| `caddy` | Automatic HTTPS certificates and routing |

You need:
- Docker Engine and Docker Compose v2 (`docker compose version`)
- 2 GB of RAM or more (all five use about 0.5 GB normally), and disk space for your photos
- A domain with a DNS record (A/AAAA) pointing at this server. **Passkey login only works on an HTTPS address.**
- Ports 80 and 443 reachable from the internet (for the certificate). If you can't open ports on a home server, use a tunnel such as Cloudflare Tunnel.
- Both amd64 (regular PCs and servers) and arm64 (Raspberry Pi 4/5, Apple silicon) are supported.

## Install

```sh
git clone https://github.com/naaf2aa/wiph.git
cd wiph/docker
./setup.sh blog.example.com          # creates fresh secrets in .env (once)
docker compose up -d                 # the first start takes a few minutes to pull images
docker compose logs app | grep -A1 "Setup code"
```

Take the **setup code** (XXXX-XXXX-XXXX) from the log, open `https://blog.example.com/login` → "Sign up with a passkey", and create the first admin. The setup wizard then asks for the site name and type.

- Lost the setup code (and nobody is admin yet)? `docker compose exec app node worker/setup-code.mjs`
- To try it on this computer only, run `./setup.sh localhost` and open `http://localhost`.

**Keep a copy of the `.env` file somewhere safe.** It holds the database and storage passwords and the encryption key; without it your data can't be read. `setup.sh` never overwrites an existing `.env`.

## Settings

Edit `.env`, then run `docker compose up -d` again.

- **Subscription email**: `SMTP_URL=smtps://user:password@smtp.example.com:465`. Set up SPF and DKIM for the sending domain so mail doesn't land in spam. Admin > Subscribers shows the connection status.
- **Google, Kakao, Naver login**: enter them in Admin > Login, or in `.env` as `*_CLIENT_ID` and `*_CLIENT_SECRET`. The callback URLs are shown in Admin > Login.
- **Time zone for scheduled jobs**: e.g. `TZ=Europe/Paris` (the vault export runs at 04:00).
- **Different ports**: set `HTTP_PORT` and `HTTPS_PORT` in `.env` (for example behind another reverse proxy).

## Update

When the admin screen shows a new version, first download a backup from **Admin > Backup**, then:

```sh
cd wiph/docker
git pull                      # keeps compose.yml and other install files in step
docker compose pull
docker compose up -d
```

Data changes run automatically when the new version first starts. To pin a version, set `WIPH_VERSION` in `.env` to e.g. `0.14.0` instead of `latest`.

## Backups

- **Content backup**: Admin > Backup → Download. Posts, comments, categories, menus, boards, photo info and settings in one JSON file (member data is not included). It's the same format as the AWS version, so you can move between them.
- **Full backup**: data lives in Docker volumes (`wiph_pg`, `wiph_extenddb`, `wiph_garage-meta`, `wiph_garage-data`). Include these volumes and `.env` in your server backups or snapshots; you need them to bring back members and photo files too.

## Moving from AWS

1. Download a backup from Admin > Backup on the AWS site.
2. Install the Docker site, create the admin, and restore that file in Admin > Backup.
3. Copy the photo files. On a computer with AWS credentials, download `web/` from the photo bucket (`aws s3 sync s3://<photo bucket>/web ./wiph-web`), move it to the Docker server, and in the `docker` folder run:

```sh
set -a; . ./.env; set +a
docker run --rm --network wiph_default -v "$PWD/wiph-web:/data:ro" \
  -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION=us-east-1 \
  amazon/aws-cli:2.40.3 --endpoint-url http://s3.garage:3900 s3 sync /data s3://wiph-media/web
```

Member accounts, login history, OTP, AI keys and login-provider secrets don't move (they're encrypted differently). Members sign up again on the new site; enter AI keys and login settings again.

## How the experimental release differs

- **Security patches and backups are your job.** Keep the server OS, Docker and these images up to date and take backups yourself (on AWS, AWS handles most of this).
- **No automatic updates.** Update with the commands above.
- **Domains are set through DNS and `.env` (`SITE_URL`, `WIPH_ADDRESS`), not the admin screen.** Run `docker compose up -d` after changing them.
- **No anonymous usage report is sent to the maker** (regardless of the setting in Admin > Backup).
- **The privacy policy template** says data is stored on the server the operator chose. Check your hosting provider's name and the server location (international transfers) and add them yourself.
- The Obsidian vault sync script (`scripts/vault-sync.sh`) works with the AWS version only.

## Remove

```sh
docker compose down        # stop (data stays)
docker compose down -v     # delete everything including data — can't be undone
```
