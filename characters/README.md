# Characters

Two things live here, kept apart on purpose:

| Path | What it is |
| --- | --- |
| `data/characters.json` | The character database (data only, no drawing code) |
| `portraits/` | Optional images. **Empty by default** (nothing is bundled) |

The renderers (`lib/ui.mjs`, `tools/panels.mjs`) only read the database through `lib/characters.mjs`, so adding a
character never means editing a renderer.

## About the data

`data/characters.json` is a **community-sourced snapshot, not an in-game export**. Names and elements come from a public
listing, rarity, class, weapon and manufacturer from a public dataset that covers only part of the roster (the exact sources
are in `meta.sources`). Anything without a source is `null`: nothing is guessed. Characters released after the snapshot
are missing; add them as described below.

## Entry format

```json
{
  "id": "rapi",
  "name": "Rapi",
  "slug": "rapi",
  "variantOf": null,
  "variant": null,
  "manufacturer": "Elysion",
  "squad": null,
  "class": "Attacker",
  "weaponType": "AR",
  "element": "Fire",
  "rarity": "SSR",
  "portrait": null,
  "description": null,
  "status": "sourced",
  "sources": ["https://www.prydwen.gg/nikke/characters"]
}
```

| Field | Rules |
| --- | --- |
| `id`, `slug` | Unique. `slug` is lowercase letters, digits and hyphens (`red-hood`, `anis-sparkling-summer`). It is what `config/profile.mjs` refers to |
| `name` | Display name, shown upper-cased on the operator tags, the footer plates and in the name ticker |
| `variantOf`, `variant` | A variant (a different costume or version of a character) is **its own entry**. `variantOf` is the base character's slug, `variant` the variant's name |
| `manufacturer` | `Elysion`, `Missilis`, `Tetra`, `Pilgrim`, `Abnormal` or `null`. Picks the accent colour of the operator tag and plate (a decorative choice, not an official palette) |
| `class` | `Attacker`, `Defender`, `Supporter` or `null` |
| `weaponType` | `AR`, `MG`, `RL`, `SG`, `SMG`, `SR` or `null` |
| `element` | `Electric`, `Fire`, `Iron`, `Water`, `Wind` or `null` |
| `rarity` | `R`, `SR`, `SSR` or `null` |
| `squad`, `description` | Free text or `null` |
| `portrait` | Optional path relative to `characters/` for a specific image; normally `null` |
| `status` | `sourced` or `unverified` |

Run `npm run validate` after editing: it checks required fields, unique ids and slugs, enum values and `variantOf` links.

### Add a character

1. Append an object to `characters` in `data/characters.json`. Copy an existing entry, give it a new `id` and `slug`, and leave unknown fields `null`.
2. `npm run validate`, then `npm run build`. The character appears in the roll-call ticker (`assets/divider.svg`).
3. To show it as an operator tag, use its slug in an `operator` field in `config/profile.mjs`; to show it as a footer plate, add its slug to `roster.footer`.

## Portraits (optional, bring your own)

This repository ships **no artwork**: game art belongs to SHIFT UP and its publishers, and it is not scraped or imitated here.
Without a portrait a character is drawn as a hatched slot with a monogram letter, and everything still works.

If you have the right to use an image (for example, art you commissioned or have permission for):

1. Save it as `characters/portraits/<slug>.png`, `.webp`, `.jpg` or `.jpeg` (for `rapi`: `characters/portraits/rapi.webp`). `characters/<slug>.<ext>` works too.
2. Use a **4:5 portrait** crop (for example 240 x 300 px) and keep the file **under about 60 KB**: it is embedded as a data URI in several SVGs.
   The build prints a warning if the ratio is far from 4:5 or the file is too large, but it still uses the image.
3. Run `npm run build` and commit the regenerated `assets/` files.

Only characters that are drawn as plates or avatars use a portrait: the ones in `roster.footer` and the `operator` fields in `config/profile.mjs`.
