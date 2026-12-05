// =====================================================================================
//  Fayren Projects: NIKKE Edition. The ONE file you edit to make this profile yours.
// =====================================================================================
//  Everything personal lives here: names, links, skills, projects, Spotify, theme.
//  Nothing else in the repository contains personal information.
//
//  After editing:   npm run build        (or let the "Profile cards" GitHub workflow do it)
//  Check your edits: npm run validate
//
//  Rules of thumb
//   * Values that look like YOUR_SOMETHING are placeholders. They are shown dimmed on the
//     generated panels until you replace them. Leave a field "" (or []) to hide it.
//   * Nothing is invented for you: unknown facts stay placeholders or empty.
//   * Character slugs (e.g. "rapi") come from characters/data/characters.json.
// =====================================================================================
export default {
  // ---- brand: the project identity shown on the hero, footer and docs ----------------
  brand: {
    name: "Fayren Projects",
    signature: "Fayren", // footer signature
    logo: "[/>]", // keep ASCII so the embedded fonts can draw it. Only a text fallback: the hero draws assets/logo-mark.svg, and the footer signature is just brand.signature
    edition: "NIKKE EDITION",
  },

  // ---- who you are ---------------------------------------------------------------------
  profile: {
    displayName: "Fayren",
    // Your REAL GitHub username (not the brand name!). The profile repository must be named
    // exactly like this. The README's live-card links (the `output` branch) are built from it.
    // The workflow never commits to main: after changing this (or anything else in this file)
    // run `npm run build` and commit README.md and assets/ yourself (INSTALLATION.md, section C).
    githubUsername: "Fayren-Projects",
    title: "PROMPT ENGINEER", // shown as CLASS
    organization: "FOUN", // shown as SQUAD; "" hides it
    location: "WEB DEVELOPMENT", // shown as SECTOR
    bio: "YOUR_BIO", // one or two sentences; used in the README text and SVG descriptions
    about: "Yoo, I'm Fayren. Just a random kid bored with life, creating projects, still learning, still building, and always using AI.", // body of the "About Me" section at the bottom of the README ("" hides the section)
    focus: ["INDEPENDENT DEVELOPER"], // up to 4 short lines that rotate in the hero
  },

  // ---- links: three fixed entries, in this order: INSTAGRAM, TIKTOK, DISCORD (the README no longer shows the button row; the Mission Log COMMS line still reads them) ----
  // >>> THE ONLY PLACE TO PUT YOUR SOCIAL URLS: replace each YOUR_..._URL with the full https:// address. <<<
  // Until a value is replaced the button is still drawn, but it is not clickable (no fake URL is used).
  // Each URL must belong to its own platform and the three must be different (npm run validate checks both).
  social: {
    instagram: "YOUR_INSTAGRAM_URL", // e.g. "https://www.instagram.com/<your-handle>"
    tiktok: "YOUR_TIKTOK_URL", // e.g. "https://www.tiktok.com/@<your-handle>"
    discord: "YOUR_DISCORD_URL", // e.g. "https://discord.gg/<invite-code>" or "https://discord.com/users/<your-id>"
  },

  // ---- Mission log (left column) -------------------------------------------------------
  projects: [{ name: "YOUR_CURRENT_PROJECT", url: "" }], // first one = CURRENT MISSION
  interests: [], // e.g. ["Game dev", "Open source"]  -> TRAINING line

  // ---- Combat capabilities: exactly 4 cards (S1, S2, S3, BURST) ----------------------
  // `technologies` are free text. `operator` is any slug from the character database.
  // The card icon is the first technology that matches assets/icons; set `icon: "react"` to force one.
  capabilities: [
    { name: "Frontend Development", description: "Responsive, accessible interfaces in semantic HTML, CSS and JavaScript.", technologies: ["HTML", "CSS", "JavaScript"], operator: "scarlet" },
    { name: "Web Engineering", description: "Typed application logic, Node.js services and clean REST API integrations.", technologies: ["TypeScript", "Node.js", "REST API"], operator: "crown" },
    { name: "UI Implementation", description: "Turning designs into responsive, reusable interface components.", technologies: ["CSS", "JavaScript"], operator: "quency" },
    { name: "Project Development", description: "Taking projects from first commit to production with Git, GitHub and Cloudflare.", technologies: ["Git", "GitHub", "Cloudflare"], operator: "nayuta" },
  ],

  // ---- Arsenal / tech stack: 5 columns of 3 items ------------------------------------------
  // items: icon ids from assets/icons (git, ts, nodejs, postgres ...) or { id, label } objects.
  // Add your own: drop assets/icons/<id>.svg and reference "<id>". Unknown ids get a monogram tile
  skills: {
    categories: [
      { label: "FRONTEND", weapon: "SMG", operator: "marciana", items: ["html", "css", "js"] },
      { label: "CORE", weapon: "SG", operator: "prika", items: ["ts", { id: "python", label: "Python" }, "nodejs"] },
      { label: "BACKEND", weapon: "AR", operator: "rapi", items: [{ id: "supabase", label: "Supabase" }, "firebase", { id: "rest-api", label: "REST API" }] },
      { label: "DATA", weapon: "SR", operator: "dorothy", items: ["postgres", "mysql", { id: "sqlite", label: "SQLite" }] },
      { label: "DEPLOYMENT", weapon: "MG", operator: "label", items: ["git", { id: "github", label: "GitHub" }, "cloudflare"] },
    ],
  },

  // ---- Mission log (right column): things you have defeated or shipped ------------------
  // up to 4 entries: { text: "SOMETHING YOU BEAT", icon: "react", operator: "red-hood" }
  combatFeed: [],

  // ---- Footer plates ------------------------------------------------------------------
  // Characters drawn as plates in the footer (any slugs from the database, up to 6: 3 left, 3 right).
  // Empty = no character cards in the footer. To bring them back, list slugs, e.g. ["rapunzel", "harran", "isabel"].
  roster: {
    footer: [],
  },

  // ---- Live cards (made hourly by the workflow) ----------------------------------------
  stats: {
    views: { enabled: true, pageId: "" }, // pageId "" = "<username>.fayren-projects". The README no longer shows the Visitors card; enabled:false also stops the workflow from drawing it
    rank: { enabled: true },
    career: { enabled: true },
    range: { enabled: true },
  },

  // ---- Spotify ------------------------------------------------------------------------------
  // The panel is ALWAYS shown while enabled is true. Until Spotify is connected it reads "NOT CONFIGURED" (no error,
  // no fake data). To make it live you do NOT edit this file: add three repository secrets in GitHub (Settings >
  // Secrets and variables > Actions): SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN
  // (INSTALLATION.md, section F, has the one-time command that creates them). Secrets never go into this file.
  // Only change the two values below if you want to: `enabled: false` removes the panel completely.
  spotify: {
    enabled: true,
    deploymentUrl: "", // optional live endpoint, e.g. "https://my-name.vercel.app" (no trailing slash)
    utcOffsetHours: 0, // times on the card are shown in this UTC offset (e.g. 7 for Jakarta)
  },

  // ---- README ------------------------------------------------------------------------
  readme: { generate: true }, // set false to keep a hand-edited README.md untouched

  // ---- Theme ---------------------------------------------------------------------------
  theme: {
    accent: "#e5343d", // tactical red; any 6-digit hex
    scanlines: true,
  },
};
