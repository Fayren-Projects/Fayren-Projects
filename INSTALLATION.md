# Installation: Fayren Projects, NIKKE Edition

This repository becomes your GitHub **profile README**. Everything personal lives in **one file**,
`config/profile.mjs`. You fill it in, build, push, and run one workflow.

**REQUIRED** = the profile will not fully work without it. *Optional* = skip it if you don't need it.

| Section | What |
| --- | --- |
| [A](#a-before-you-start) | What you need |
| [B](#b-get-the-files-onto-github-required) | Create the repository and upload the files |
| [C](#c-fill-in-your-details-required) | Edit `config/profile.mjs`, validate, build |
| [D](#d-repository-settings-required) | Two GitHub settings |
| [E](#e-run-the-workflow-and-check-the-result-required) | First run and checklist |
| [F](#f-spotify) | Spotify card (shown from the start; connect it when you want live data) |
| [G](#g-vercel-live-now-playing-optional) | Live now-playing endpoint |
| [H](#h-characters-and-portraits-optional) | Characters and artwork |
| [I](#i-troubleshooting-and-what-was-verified) | Troubleshooting and what was tested |

---

## Quick setup: the two things you actually fill in

**1. Social links: one file, three lines.** The README no longer shows a Social Links row; these three URLs are kept in the config (the Mission Log COMMS line reads which ones are set). Open `config/profile.mjs`, find `social:` and replace each `YOUR_..._URL` with your full `https://` address:

```js
social: {
  instagram: "https://www.instagram.com/your-handle",
  tiktok: "https://www.tiktok.com/@your-handle",
  discord: "https://discord.gg/your-invite",   // or "https://discord.com/users/<your-id>"
},
```

Then rebuild and commit it yourself (`npm run build`, then commit `config/profile.mjs`, `README.md` and `assets/`; section C). **The workflow does not rebuild or commit these static files.** A line you leave as `YOUR_..._URL` (or `""`) counts as not set (the Mission Log shows `NO LINKS SET` when none is). `npm run validate` rejects a URL on the wrong platform, a duplicate, or `http://`. Nothing else in the repository holds these URLs.

**2. Spotify: the panel is already there.** It is shown from the first run and reads **NOT CONFIGURED** until Spotify is connected (no error, no fake track). To make it live you add three **repository secrets** in GitHub (not in any file): `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN`. Section F has the exact steps.

**Visitors** is no longer shown in the README. Its card is still drawn by the workflow; set `stats.views.enabled: false` in `config/profile.mjs` if you want that to stop too.

---

## A. Before you start

- A GitHub account. Your **username** is the value you will put in `config/profile.mjs`.
- **Node.js 20 or newer** (22 recommended) to run the build on your computer: <https://nodejs.org>. *No `npm install` is needed: the project has zero dependencies.*
  Node is needed to rebuild `README.md` and `assets/` after you change `config/profile.mjs`: the GitHub workflow does **not** do that for you (section C).
- [Git](https://git-scm.com/downloads) or GitHub Desktop for uploading. *Optional:* the [GitHub CLI](https://cli.github.com/) for the Spotify setup.

> **Username vs. brand.** "Fayren Projects" is the *brand name* shown on the banner. It is **not** your GitHub username.
> Your profile repository must be named exactly like your real GitHub username.

## B. Get the files onto GitHub (REQUIRED)

1. Extract `Fayren-NIKKE-profile.zip`. Open the extracted folder: `README.md`, `config/`, `assets/` and the hidden `.github/` must be **directly inside it**, not one folder deeper.
   `.github` starts with a dot, so it may be hidden. macOS: `Cmd + Shift + .`. Windows: View, Show, Hidden items.
   **If `.github` is missing from your upload, nothing updates.**
2. On GitHub choose **New repository**. The name must be **exactly your username**. Set it to **Public**. Do not add a README or licence.
3. Upload. The most reliable way keeps the hidden folder:

   ```bash
   cd path/to/extracted-folder
   git init -b main
   git add -A
   git commit -m "Fayren Projects: NIKKE Edition"
   git remote add origin https://github.com/YOUR_GITHUB_USERNAME/YOUR_GITHUB_USERNAME.git
   git push -u origin main
   ```

   (Replace `YOUR_GITHUB_USERNAME` in that command with your real username.) GitHub Desktop works too ("Add local repository", Commit, Push). Dragging files into the web page works only if `.github` is included in the drop.

## C. Fill in your details (REQUIRED)

Open **`config/profile.mjs`**. Values that look like `YOUR_SOMETHING` are placeholders: the panels show them dimmed until you replace them. Leave a text field `""` (or a list `[]`) to hide it. Nothing is made up for you.

| Setting | What to put |
| --- | --- |
| `profile.githubUsername` | Your real GitHub username (letters, digits, single hyphens); already set in this file. The README's live-card links are built from it, so changing it needs `npm run build` and a commit. If it is left as the placeholder the README shows the grey fallback cards, while the workflow still draws the live cards for the repository owner |
| `profile.displayName` | The big name on the banner (default `Fayren`) |
| `profile.title`, `organization`, `location`, `bio`, `focus` | Banner fields CLASS, SQUAD, SECTOR, and the rotating focus lines (up to 4). `title`, `organization`, `location` and `focus` are already set for the hero; `bio` is still a placeholder |
| `social.instagram`, `social.tiktok`, `social.discord` | Full `https://` URL of your own page for each of the three fixed entries (INSTAGRAM, TIKTOK, DISCORD). The README no longer shows them as buttons; the Mission Log COMMS line lists the ones that are set (no made-up link). Each URL must be on its own platform's domain and the three must differ; `npm run validate` checks both |
| `projects`, `interests`, `combatFeed` | Text for the Mission log panel |
| `capabilities` | Exactly four cards: name, description, technologies, and a character slug (already filled in) |
| `skills.categories` | Up to 5 columns of up to 6 tech items (already filled in: 5 columns of 3). Icon ids live in `assets/icons` (`git`, `ts`, `react`, `docker`...); unknown names get a monogram tile |
| `profile.about` | Text of the "About Me" section at the bottom of the README (already set). `""` hides the section |
| `roster.footer` | Characters drawn as plates in the footer (up to 6). It is empty, so the footer has no character cards; list slugs to bring them back. The Roster and Character Database panels no longer exist |
| `stats.*` | Switch the live cards on or off. `stats.views.pageId` is optional (default `<username>.fayren-projects`) |
| `spotify` | `enabled: true` by default (panel visible, "NOT CONFIGURED" until connected), `utcOffsetHours`, optional `deploymentUrl`. Secrets never go here, see section F |
| `theme` | Accent colour (6-digit hex) and scanlines |

Then build **on your computer** (Node 20+) and commit the result. This is the only way `README.md` and `assets/` change:

```bash
npm run validate   # checks your config and tells you what is wrong, in plain words
npm run build      # rewrites assets/*.svg and README.md
git add -A && git commit -m "Configure profile" && git push
```

> **The workflow never writes to your default branch.** It does not run `git add`, `git commit` or `git push` on `main`, so there are no bot commits in your history or in the Contributors list. Static parts (hero, capabilities, arsenal, README) change only when **you** build and commit them. If you push a config change without rebuilding, the workflow shows a *"README or assets are out of date"* warning in the run summary and leaves the files alone.
>
> **What the workflow does write:** only the `output` branch (the live cards). It is not your default branch, so those commits do not count as contributions and are not shown as contributors.

Until a username is known, the README shows grey placeholder cards from `assets/fallback/` instead of live cards, so no image is ever broken.

## D. Repository settings (REQUIRED)

1. Repository **Settings, Actions, General**.
2. **Actions permissions:** allow actions (the workflow uses `actions/checkout`, `actions/setup-node` and `crazy-max/ghaction-github-pages`).
3. **Workflow permissions:** choose **Read and write permissions**, then **Save**. Without it the workflow cannot publish the `output` branch (it is the only thing the workflow writes).

## E. Run the workflow and check the result (REQUIRED)

1. Open the **Actions** tab. If GitHub asks, click "I understand my workflows, go ahead and enable them".
2. Select **Profile cards**, then **Run workflow**, then **Run workflow** again (manual start works any time).
3. After about a minute you should see a green tick, a branch called **`output`** containing `rank.svg`, `career.svg`, `range.svg`, `views.svg` and `spotify.svg` (it reads NOT CONFIGURED until the Spotify secrets exist), and a **summary table** on the run page listing every card's status.

The workflow then repeats **every hour** and when you push changes to `config/`, `characters/`, `lib/`, `tools/` or the scripts. The workflow only writes the `output` branch, which does not trigger it, so there is no loop; it never commits to `main`.
No secrets are needed for the stats cards: GitHub provides `GITHUB_TOKEN` to every run. The first push already starts the workflow (it changes `config/`), so the live images appear about a minute after you upload; until then the cards that come from the `output` branch show as missing images.

**Checklist** (open `https://github.com/YOUR_GITHUB_USERNAME`):

- [ ] Black and red banner with your display name, the white monogram and the animated background
- [ ] The README starts with the hero, then a divider, then Capabilities (no Social Links row and no Visitors card)
- [ ] Capabilities, Arsenal and Mission log panels show your text (dimmed placeholders mean the config still has `YOUR_...` values)
- [ ] Simulation room, Personnel record and Operational evaluation cards show your data (they need the first run)
- [ ] Spotify panel next to the evaluation card: "NOT CONFIGURED" until the secrets exist, then your recent tracks
- [ ] Footer with the `FAYREN` signature (no character cards), an "About Me" section and the short fan-project disclaimer

A failed data source never breaks the page: a card shows "NO SIGNAL" or "NOT CONFIGURED", or keeps its last good version, and the run log gets a `::warning::` line.

## F. Spotify

**What GitHub allows.** A GitHub profile README is static: it cannot run code, call the Spotify API or hold a secret. So the Spotify card is drawn by the **Profile cards** workflow (GitHub Actions) every hour, using three repository secrets, and the README shows the resulting image. For a card that changes the moment a song changes you need an external service (section G, Vercel, *optional*).

**Without any setup** the panel is still on the profile as a NIKKE-style "NOT CONFIGURED / Spotify is not connected yet" card. Nothing breaks and nothing is invented. `spotify.enabled: false` in `config/profile.mjs` is the only thing that removes it.

**To make it live (once, about five minutes):**

1. Go to <https://developer.spotify.com/dashboard>, **Create app**. Add the redirect URI `http://127.0.0.1:8888/callback` and tick **Web API**. Copy the **Client ID** and **Client secret**.
2. On your computer (Node 20+ and the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login`), in the repository folder run:

   ```bash
   PROFILE_REPO=<username>/<username> node .github/scripts/spotify-auth.mjs <client_id> <client_secret>
   ```

   (On Windows PowerShell: `$env:PROFILE_REPO="<username>/<username>"; node .github/scripts/spotify-auth.mjs <client_id> <client_secret>`.) `PROFILE_REPO` is not needed once `profile.githubUsername` is set in the config. A browser tab asks you to approve; the script then saves the three secrets straight into the repository and never prints the token.
3. Optional: in `config/profile.mjs` set `spotify.utcOffsetHours` (for example `7` for Jakarta) so times on the card match your zone.
4. **Actions, Profile cards, Run workflow.** From then on `spotify.svg` refreshes hourly.

| Secret name | Where it goes | Created by |
| --- | --- | --- |
| `SPOTIFY_CLIENT_ID` | Repository **Settings, Secrets and variables, Actions, Repository secrets** | step 2 (or add by hand) |
| `SPOTIFY_CLIENT_SECRET` | same place | step 2 (or add by hand) |
| `SPOTIFY_REFRESH_TOKEN` | same place | step 2 only: it comes out of Spotify's one-time approval, so it cannot be copied from a web page |
| `GITHUB_TOKEN` | automatic | nothing to create |

Never paste these values into a file in the repository. They are read only inside the workflow and are never written to the SVG, the README or the logs. If Spotify revokes the refresh token the card shows "NO SIGNAL" (or keeps the previous card) and the log says to run `spotify-auth.mjs` again.

## G. Vercel live now-playing (*Optional*)

The hourly Spotify card is enough for most people. For a card that shows what is playing **right now**, deploy the small function in `api/spotify.mjs`:

1. Import the repository in [Vercel](https://vercel.com) (the free Hobby plan is fine). No build command is needed.
2. Add the three Spotify values as **Environment Variables** (Production), or run `node .github/scripts/spotify-auth.mjs <id> <secret> --vercel` after `npx vercel link`. If `profile.githubUsername` is still a placeholder, also add `PROFILE_USER`.
3. Redeploy, then set `spotify.deploymentUrl` in `config/profile.mjs` to your deployment address, for example `https://your-project.vercel.app` (no trailing slash), and rebuild. The README's Spotify image then points to `<deploymentUrl>/spotify.svg`.

Leave `deploymentUrl` empty to use the hourly card. If the function ever fails it redirects to that hourly card, and if the secrets are missing it draws a "not configured" card instead of a broken image.

## H. Characters and portraits (*Optional*)

The character data is `characters/data/characters.json`; it feeds the scrolling name ticker, the operator tags and the footer plates. The only artwork shipped is the hero background `assets/hero-animation.webp` (see `NOTICE.md`); characters themselves are drawn as monogram plates and tags. The hero monogram is `assets/logo-mark.svg` (white); the original image used to check it is kept in `assets/source/monogram-original.png`.
If you have the right to use images, drop them in `characters/portraits/<slug>.png|webp|jpg` (4:5, under about 60 KB) and rebuild.
See [`characters/README.md`](characters/README.md) for the full format and how to add characters.

## I. Troubleshooting and what was verified

- **Cards look stale:** GitHub caches images. Wait a few minutes and hard-refresh (`Ctrl/Cmd + Shift + R`).
- **Images are grey placeholders:** `profile.githubUsername` is still the placeholder in the committed README. Set it, run `npm run build` and commit `README.md` and `assets/`.
- **Images are broken before the first run:** the live cards come from the `output` branch. Run the workflow once (section E).
- **Red cross in Actions:** open the failed step. Usual causes: workflow permissions not set to read and write (section D), repository private, `.github` not uploaded, an error in `config/profile.mjs` (the first step prints it).
- **The workflow stopped running:** GitHub pauses scheduled workflows after 60 days without repository activity. Click **Run workflow** or push any commit.
- **Views show an error or 0:** the counter is the public service `visitor-badge.laobi.icu`. If it is down the card keeps its previous value or shows "NO DATA"; set `stats.views.enabled: false` to stop drawing it (the README does not show it anymore).
- **Rate limits:** the cards handle them (previous card kept, `::warning::` in the log). Hourly runs stay far below GitHub's limits.
- **Warning "README or assets are out of date":** you changed `config/profile.mjs` (or the code) without rebuilding. Run `npm run build` locally and commit `README.md` and `assets/`; the workflow will not do it for you.
- **Check your own edits:** `npm run validate`. Run the self-test with `npm test`.

**What was verified** (in a sandbox without access to GitHub, Spotify or Vercel): config validation including bad-value rejection, deterministic clean builds, every SVG parsed as XML, README paths and live-card URLs, workflow YAML, JavaScript syntax and imports, portrait fallback and a synthetic portrait, Spotify disabled and enabled-without-secrets, all card renderers from synthetic data, rate-limit / not-found / network-failure behaviour with stubbed responses, Spotify token-expiry handling, and scans for secrets and hardcoded usernames (`npm test`).

**Not verified here (needs your repository):** a real GitHub Actions run and the `output` branch publish, live GitHub and Spotify API responses, the Vercel deployment (including the `includeFiles` glob in `vercel.json`), and how GitHub's image proxy displays the final page.
