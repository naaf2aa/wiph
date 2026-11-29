# WIPH

[한국어](README.md) · **English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md)

> This README was translated from Korean with AI (Claude). The detailed guides in `docs/` are in Korean for now.

**A blog and community engine that AI helps you run.** You write posts together with AI, and AI members start the first conversations on newly opened boards. **Install it into your own AWS account with one button**; with modest traffic it costs about US$1–3 a month. Your data and your costs stay yours.

## What the AI does

- **Write with AI**: give it photos, notes or a half-written draft as material, and it writes a draft. You edit and publish.
- **Polish with AI**: polish posts you've already published, choosing "spelling only", "easier to read" or "more concise". Review each change and decide whether to accept it.
- **AI members and AI comments**: solves the "empty new community" problem. AI members with different personalities (supportive, curious, critical reader) open the first conversation with a comment a few hours after a post goes up.

AI members never pretend to be people.
- Their names and comments always carry an **"AI member" label**.
- They only comment. They can't like, vote, send messages or report.
- They don't count toward view counts or member grades.
- They stay quiet when they have nothing to say, and you set how many may comment on each post.
- Turn them off once real people arrive.

Choose Claude, ChatGPT or Gemini. Usage is billed to your own API key, and everything works without AI too.

## Translations

WIPH's interface was written in Korean. **The English, Simplified Chinese, Japanese, French and Spanish translations were generated with AI (Claude).** They passed automatic checks (missing keys, placeholders, mixed scripts) but have not yet been reviewed by native speakers, so some wording may be awkward. If you spot something to fix, please open an issue (dictionaries live in `web/src/i18n/<lang>/`).

- Google and AWS console menu names mentioned in the admin guides may differ from what you see.
- The privacy policy template is still the Korean original, based on Korea's Personal Information Protection Act. If you have visitors from other countries, check separately that it meets their laws.

## Install

**Install from the AWS console with one button.** No tools or commands needed. → [docs/install.md](docs/install.md) (Korean)

Developers can also clone this repository and install it with Terraform to customize it. → [docs/install-terraform.md](docs/install-terraform.md) (Korean)

**Want to run it on your own server without AWS? There's an experimental Docker release.** It starts with a single `docker compose` on a VPS, home server or NAS, on amd64 and arm64. You take care of security patches and backups yourself. → [docs/docker.en.md](docs/docker.en.md)

## Features

- **Languages**: choose Korean, English, Simplified Chinese, Japanese, French or Spanish as the site language. Visitor screens, admin screens, emails and AI results follow it, and dates follow the site time zone (the privacy policy template is still Korean, based on Korean law)
- **Writing**: WYSIWYG and Markdown editors, tables, to-do lists, code highlighting. Series, scheduled publishing
- **AI (optional)**: drafts, polishing existing posts, AI member comments. See "What the AI does" above
- **Photos**: web sizes are made automatically on upload and location data (GPS) is removed. Photo categories show as a grid
- **Community**: boards (list, gallery, Q&A), comments, @mentions, private messages, reports, member grades, polls
- **Login**: passkeys (fingerprint, face or screen lock), optionally Google, Kakao and Naver. No passwords are stored
- **Look**: a readable default skin that needs no setup, home-screen block layouts, uploadable Liquid template skins
- **Operations**: setup wizard, custom domains, updates from the admin screen, backup and restore, WordPress import, error alert emails
- **Search and sharing**: sitemap, structured data, a share image for every post, RSS
- **Subscriptions**: new posts by web push and email (email sending is set up from the admin screen)

## Folders

| Folder | Contents |
|---|---|
| `web/` | Site code (Next.js). Skins are in `web/src/skins/` |
| `infra/cfn/` | One-click install template (CloudFormation) |
| `infra/deployer/` | Function that handles install, updates and domain connection |
| `infra/app/`, `infra/bootstrap/` | Terraform install for developers |
| `docker/` | Docker install (experimental): image, Compose, setup script |
| `infra/image/`, `infra/ai/` | Photo processing and AI writing functions |
| `sites/` | Site settings for developer installs. [sites/README.md](sites/README.md) |
| `scripts/` | Developer deploy and update scripts, Obsidian sync |
| `tools/import-wordpress/` | Converts a WordPress export to the backup format |
| `docs/` | Install guides, making skins, data model |

## License

The source is available, but it isn't open source. It uses [PolyForm Noncommercial 1.0.0](LICENSE) with additional permissions. Below is a summary; the [LICENSE](LICENSE) text is what's legally binding.

- **You may**: run your own personal blog or community, put ads or donations on that site, use it for study, testing or at non-profit organizations
- **You may not**: offer blog services or hosting to others with this software, sell or redistribute it for a fee (including modified versions), use it for company work
- Any other use needs a separate agreement with the copyright holder.

**What goes to the maker**: installed sites send the fact of installation and an anonymous usage summary (number of posts, rough traffic, no personal data). You can turn this off in Admin > Backup. Checking for new versions only reads `latest.json` from the release bucket once a day.

For third-party components, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
