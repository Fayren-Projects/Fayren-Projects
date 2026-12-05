# Notice

## What this repository is

**Fayren Projects: NIKKE Edition** is a configurable GitHub profile README. A build script turns
`config/profile.mjs` and `characters/data/characters.json` into SVG panels and a README, and a GitHub Actions
workflow draws live statistics cards.

## Origin and licence status (please read)

This project was derived from an earlier third-party GitHub profile repository that was supplied as the
starting point. That original repository **did not contain a LICENSE file**, so no licence grant could be
confirmed for its code or layout. This edition therefore:

- carries **no personal information, branding or social links** of the original author: every personal
  value lives in `config/profile.mjs`; the social links ship as placeholders for you to fill in;
- **does not claim** that "Fayren" or "Fayren Projects" wrote the original code or the original layout;
- **does not add a licence** of its own. Adding one would claim rights that cannot be confirmed. Until a licence
  is clarified with the original author, treat the repository as "all rights reserved by their respective
  owners": fine for personal use of your own profile, but ask before redistributing it as a product.

If you are the original author and want a credit line or a different treatment, open an issue and it will
be added or the affected parts replaced.

## Third-party material

| Material | Where | Terms |
| --- | --- | --- |
| Archivo Black, Roboto (condensed instance), Anonymous Pro, ASCII subsets | `lib/fonts/` | Open font licences, see [`lib/fonts/LICENSES.md`](lib/fonts/LICENSES.md) |
| Technology icons | `assets/icons/` | Taken from the skillicons.dev icon set (MIT). The logos inside remain trademarks of their owners and are used only to label technologies |
| Hero monogram | `assets/logo-mark.svg` | Vector trace of the monogram supplied by the repository owner (their own logo). `brand.logo` in the config is only a text fallback used if this file is missing |
| Technology icons (Python, GitHub, SQLite, Supabase, REST API) | `assets/icons/python.svg`, `github.svg`, `sqlite.svg`, `supabase.svg`, `restapi.svg` | Logo shapes from Simple Icons (CC0 1.0); the REST API tile uses the generic "API" glyph from Material Design Icons (Pictogrammers Free License), since REST has no logo. Drawn on the same tile as the other icons. The logos remain trademarks of their owners and are used only to label technologies |
| Instagram, TikTok and Discord marks | `assets/icons/*-path.txt` | Trademarks of their owners; used only on the link buttons that point to your own pages |
| Visitor counter | optional, `visitor-badge.laobi.icu` | Third-party service, not bundled; used only if `stats.views.enabled` is true |
| Character names | `characters/data/characters.json` | Names only, collected from public listings (see `meta.sources` in the file). Counts and attributes that could not be confirmed are `null` |

## Trademarks and artwork

GODDESS OF VICTORY: NIKKE, its characters, names and logos belong to **SHIFT UP Corporation** and its
publishers. This is an unofficial fan-made project, not affiliated with or endorsed by them.

- **Hero animation.** `assets/hero-animation.webp` is the only artwork in the repository. It was supplied by the repository owner and shows a NIKKE character; it is used as the hero background. Its rights belong to SHIFT UP Corporation and the original artist. Confirm that you are allowed to use it publicly, or replace it, before you publish.
- **No other game artwork is bundled, scraped or imitated.** Characters appear as monogram plates and tags.
- Portraits are optional. You may add images **only if you have the right to use them**; see
  [`characters/README.md`](characters/README.md).
- Spotify is a trademark of Spotify AB; GitHub, Instagram, TikTok, Discord and Vercel are trademarks of their owners.

## No warranty

Provided as is. Live cards depend on GitHub, Spotify and other services that can change or rate-limit at any time.
