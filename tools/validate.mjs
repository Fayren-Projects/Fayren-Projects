// Checks config/profile.mjs and the character database. Exit code 1 on errors, 0 otherwise
// (warnings such as leftover placeholders never fail it).   node tools/validate.mjs
import { loadCharacters, validateCharacters } from "../lib/characters.mjs";
import { isPlaceholder, resolveProfile, validateConfig } from "../lib/profile.mjs";

const chars = loadCharacters();
const cv = validateConfig(undefined, { knownSlugs: new Set(chars.list.map((c) => c.slug)) });
const dv = validateCharacters(chars);
const p = resolveProfile();

console.log(`brand      ${p.brand.name} (${p.brand.edition}), signature ${p.brand.signature}`);
console.log(`username   ${p.username ? `${p.username} (from ${p.usernameSource})` : isPlaceholder(p.profile.githubUsername) ? "placeholder, not set yet" : "invalid"}`);
console.log(`characters ${chars.list.length} entries`);
console.log(`spotify    ${p.spotify.enabled ? "enabled" : "disabled"}${p.spotify.deploymentUrl ? `, live endpoint ${p.spotify.deploymentUrl}` : ""}`);
for (const w of cv.warnings) console.log(`warning: ${w}`);
for (const e of [...cv.errors.map((x) => `config: ${x}`), ...dv.map((x) => `characters: ${x}`)]) console.log(`ERROR: ${e}`);
const bad = cv.errors.length + dv.length;
console.log(bad ? `\n${bad} error(s). Fix them and run again.` : "\nConfiguration is valid.");
process.exit(bad ? 1 : 0);
