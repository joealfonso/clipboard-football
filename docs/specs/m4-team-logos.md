# M4: team logos

Asked for by Joseph 2026-12-26 ("save all of the images and use them"). Builds on docs/specs/m4-fixed-team-colors.md, milestone B, which lands first. Line numbers are from the working tree of that day.

## Goal

A player sees his team's mark, and his opponent's, at the moments that are about a team: choosing it, facing another, reading its roster, winning the title.

## Non-goals

- No logo on the field, midfield, end zones, players or moment banners. No real league or team mark.
- No logo in the score bug, draft bug, bracket, standings or any table row, ticker, play card, player card or the main menu (Decision 5).
- No sim, save, schema, worker or `data/` change. No new dependency. No second logo color, animation of its own, or skins.
- Tracing or redrawing art. The lead delivers the SVGs.

## Decisions

1. **Asset.** `packages/app/src/assets/logos/<nickname in lower case>.svg`, 32 files (`lanterns.svg`), exactly the nicknames in `data/teams/names.json`:
   - one `<svg xmlns viewBox="0 0 1024 1024">` holding one `<path fill="currentColor" fill-rule="evenodd" d="...">`, and nothing else: no width or height, style, script, text, metadata, transform, raster, link or background shape;
   - the art fills the box on its longer side and is centered on the other. The SVG holds no clear space; the layout adds it;
   - at most 16 KB a file and 200 KB for all 32, uncompressed. The lead's trace on 2026-12-26: largest 12.4 KB, about 170 KB in all, about 70 KB gzipped.
2. **Loading.** The SVGs are separate hashed files in the build, found with Vite's `import.meta.glob` as URLs and never inlined (Vite inlines files under 4 KB unless told not to). The start of the app fetches none. A matchup's two are requested as soon as the matchup is known, all 32 when Pick your team opens. Nothing waits for them.
3. **Drawing.** One helper, in a new `packages/app/src/ui/logos.ts`: nickname in, an `aria-hidden` `span.team-logo` out, or null when the nickname has no logo. It is a square with `background: currentColor` and the SVG as its CSS mask, `contain`, centered. It takes the ink of the block it is on (`TEAM_OUTLINE` in `tokens.ts:152`: `COLOR.outlineDark` #0A0D0B on light fills, `COLOR.line` #F5F7F2 on dark), so there is no new color, and a home team in a clash color gets the right ink without a rule. While loading, or if the file fails, the square is empty and nothing moves.
4. **Lookup.** By nickname, own keys only (`Object.hasOwn`, as `slotOf` does, `tokens.ts:191`), never by id or index.
5. **Smallest size: 40 px.** Several marks (Quarrymen, Ospreys, Mariners, Outriders) blur at 24 px in the contact sheet. That rules out table rows (32 px tall) and both bugs (48 px tall, and the score bug already drops parts to fit). Those keep the 12 px swatch or plate with the name.
6. **Only on a flat block of that team's fill, in that block's ink.** Never on the stage, a sheet or the clipboard, never boxed, ringed, shadowed, rotated, cropped or faded. Clear space: 8 px at least to any edge, 4 px to a nickname above or below it, 12 px to words beside it.
7. **The words win.** The nickname stays as text everywhere it is today and never gets smaller, moves to another line, changes to a code or is cut because of a logo. Where both don't fit, the logo goes. At 150% and 200% text there are no logos, on any screen.
8. **A face-off shows both logos or neither**, so the halves stay a pair. One team without a logo, or one half without room, removes both.

## Where logos appear

Sizes in CSS px, the same at 100% and 125% text unless noted.

| Place | Code | Logo | Position |
|---|---|---|---|
| Pregame, halftime, final | `faceoffHalf`, `faceoff.ts`; callers `app.ts:9930`, `app.ts:4249` | 72 in the 200 px band, 56 in the 160 px band | Face-off lockup, below |
| Franchise hub band | `app.ts:7582` | 56 | Lockup |
| Week results band (120 px) | `app.ts:7700` | 40 at 100% text; none at 125% | Lockup |
| Matchup intro (240 px) | `intro.ts`, through `faceoffHalf` | 112 | Lockup; moves with the words, no timing change |
| Pick your team | `app.ts:9962` | 160; 64 on an upright phone; none on a sideways phone | On its own line above the city, left aligned, 16 px gap; on an upright phone left of the words, 16 px gap |
| Champion, and the hub when the season is over | `championBlock`, `seasonDom.ts:288` | 120 | Left of the words, 24 px gap |
| Franchise roster and draft recap headers | `app.ts:8173`, `app.ts:8147` | 64 | Left of the words, 16 px gap |

**Face-off lockup.** The logo sits at the half's outer edge with the "Away" or "Home" line and the city beside it, 12 px toward the seam, bottom aligned; the nickname is on its own line under both, 4 px down. The home half is the mirror. A logo row wider than the nickname may move the score toward the VS disc. The logo's row and the score always keep 8 px from the disc; when they can't, Decision 8 removes both logos.

**Phones, face-off.** Upright: fit the words exactly as today, with no logo (`fitFaceoffBand`, called at `app.ts:7234` and `app.ts:4221`). Then, if both halves have room, add the logo above the side label at the half's outer edge, 4 px gap:
- intro (200 px band): 56 px, band height unchanged;
- pregame and the franchise hub: 40 px, and the band may grow from 140 to at most 164 px, only when the window is 700 px tall or more;
- halftime, final and week results: none, the score has that room.

Sideways phones: no logo on a face-off.

**Blocks on narrow windows.** The logo is shown only if the block's words then keep the lines and size they have without it. On Pick your team it may shrink with the block's inner width down to 96 px, then it goes. On a sideways phone Pick your team has no logo: it would push the division rivals under the key hints. On an upright phone it is 64 px or none: it goes when the nickname needs its room.

## Milestones and acceptance

Each ships alone, in order. "Measured" means in a real browser at 1280x720, 800x600, 390x844 and 844x390.

### A. Assets, helper, docs

- A1. The file names equal the lower-cased nicknames of `names.json`, 32 each way. A test fails if either changes alone.
- A2. A test checks every file against Decision 1: one svg, one path, only the named attributes, the viewBox and both size limits.
- A3. Each path is the mark, not its background: the filled area is under 80% of the box and at least two of the four 32-unit corner squares are empty. (The first trace of Badgerhounds came out inverted, a filled square with the dog cut out.)
- A4. `pnpm --filter @clipboard-football/app build` emits 32 logo files, no logo path data in any JS or CSS file, and adds at most 6 KB uncompressed to the JS. The first load of the main menu with no save requests no logo.
- A5. The helper returns null for an unknown nickname, an empty string, "constructor" and "Thunderbirds", and throws nothing. For the 32 it returns an `aria-hidden` element with no text or accessible name.
- A6. The sim code hash and every `dataHash` are unchanged; a save written before loads and resumes.
- A7. The wording under "Exact doc text" is applied.

### B. Face-offs

- B1. Each face-off surface in the table shows both logos at its size, in its half's ink, for a light, a dark and a clash-moved home team.
- B2. For all 32 nicknames on each side, nickname size, line count, code or name, and accessible sentence equal those of the same band without logos. The nickname fitters must not count the logo's row as the name's width: `fitFaceoffNames` measures the name's box, which would stretch to a wider row (`faceoff.ts`, `const width = Math.max(...)`).
- B3. Measured: no logo overlaps a word, a score or the VS disc, or is cut by the seam or band edge.
- B4. One unknown nickname in a matchup gives no logos and the same layout as before this change.
- B5. At 150% and 200% text, on a sideways phone, and on phone halftime, final and week results: no logos, same layout as before.
- B6. Upright phone at 390x844, 100% text, Lanterns at Herons: pregame shows both at 40 px in a band of at most 164 px; the intro shows both at 56 px in 200 px. At 320x568 pregame shows none and is 140 px or what its words need, as today.
- B7. The intro's timings, skip, reduced motion and landing on the bug's plates are unchanged. The bug shows no logo.
- B8. Blocking the logo requests changes no position on any band and shows no broken image or solid square.

### C. Team blocks

- C1. Pick your team, champion, season-over hub, roster and recap show the logo at the table's size and position, in the block's ink.
- C2. On Pick your team, moving the cursor changes the logo with the name in the same frame once the files are loaded.
- C3. A removed team in an old franchise (Thunderbirds) shows each block as before this change.
- C4. At 150% and 200% text, and wherever the words would wrap or shrink, no logo and the same layout as before.
- C5. Measured at 1280x720, 100% text: Pick your team's block and its three rivals are visible together without scrolling the page.
- C6. `teamPlate` itself does not draw logos: the draft bug, player card header and bracket champion are unchanged.

Before release: art-director reviews screenshots of every row in the table, in color and grayscale, and marks the ASSETS.md row ACCEPT or REVISE. `pnpm test`, `pnpm lint` and `pnpm typecheck` pass.

## Exact doc text

**DESIGN.md**

1. Team colors, after the "Team swatch" paragraph:

   > Team logo (`team.<id>.logo`; Joseph 2026-12-26, docs/specs/m4-team-logos.md): one single-color mark per nickname, drawn in the slot's outline color on a flat block of the team's fill, and nowhere else. Job: makes a team recognizable at the moments that are about it. Places: the face-offs (pregame, halftime, final, the franchise hub, week results, the matchup intro), Pick your team, the champion block, and the roster and recap headers. Never under 40 px, so never in a table, a bug or a card header. The nickname is always there in text; the logo is decoration to a screen reader. The words win: no logo at 150% text and up, or where it would shrink, wrap or cut a name. None on Pick your team on a sideways phone, where the division rivals need the height. A face-off shows both logos or neither. Never on the field, the stage, a sheet or the clipboard. A nickname without a logo shows its block as it is without one.

2. Pregame, at the end of the "Face-off band" item:

   > Logo: 72 px (56 in a 160 px band, 40 in a 120 px one, 112 in the intro) at each half's outer edge, the side label and city beside it, the nickname under both.

3. Pregame, "On a phone", at the end:

   > Logos on an upright phone sit above the side label: 40 px at pregame and on the franchise hub, where the band may grow to 164 px in windows 700 px tall or more, and 56 px in the intro. None at halftime, final or week results, or on a sideways phone.

4. Slot list: add `team.<id>.logo` after `team.<id>.trim`.

The lines that keep logos off the field ("No logos, no stripes", "No grass blades, noise, photo texture, logos", "logos on the field") and the ban on real marks stay. `docs/DESIGN_HISTORY.md:1062` is history and stays; add a new entry:

   > 2026-12-26, Joseph: team logos are in ("save all of the images and use them"). The 2026-11-15 reason for leaving them out, no assets, is gone. Still none on the field.

**docs/ASSETS.md**, a row in the first table:

   > | `team.<id>.logo` (32) | Generated from prompts for this game, one per nickname in `data/teams/names.json`, then traced to one-color SVG. Files: `packages/app/src/assets/logos/*.svg`; source images: `docs/art/logos/*.jpg` | Output of ElevenLabs' image tool (its terms and Google's apply). Terms not yet read for a public build: see docs/specs/m4-team-logos.md, Open questions | Gemini (gemini-nano-banana-3) through ElevenLabs drew the images; Claude Code wrote the prompts and traced them with potrace; nothing drawn by hand | 2026-12-26 | Single color, slot outline ink, 40 px and up, never on the field. No real mark was used as a reference (lead to confirm before this row lands). Waits on art-director ACCEPT (intake checklist 8). |

**docs/DECISIONS.md**, a new entry: logos are in; 40 px floor; not in the score bug or tables; separate files loaded on demand.

**Source images:** `docs/art/logos/<nickname>.jpg`, the 32 final ones only, outside the app so no build ships them, as 1024 px grayscale JPEG at quality 90 (about 2.7 MB in all). The untouched originals are 21 MB against an 11 MB repo; the lead gives Joseph those as a zip.

## Edge cases

- Two teams of one color meet: the home team's fill moves, its logo doesn't change, its ink follows the fill.
- Quick play goes straight to the intro: the logos may come in late or not at all in those 2.3 s. That is accepted (B8).
- Forced colors (Windows high contrast) may hide the mask. The name is there.

## Dependencies, locked, likely to change

- Needs: `TEAM_SLOTS` and `slotOf` landed, and 32 SVGs that pass A2 and A3. Existing tests on the face-off's children and phone fit (`front-door.test.ts`, `phone-menus.test.ts`, `phone-menus.spec.test.ts`, `prime-time-chunk4.spec.test.ts`) must keep their assertions; add to them, don't loosen them.
- Locked: file format and names, lookup by nickname, off the field, name always in text, 40 px floor.
- Likely to change: sizes after the screenshots, single logos redrawn (replace one file, no code).

## Open questions (none block the build)

1. **Joseph:** is it fine that the score bug has no logo? Default: yes. At 48 px tall it would take width from names and scores.
2. **Joseph:** keep the compressed source images in the repo (2.7 MB) rather than the untouched 21 MB? Default: yes, with the originals sent to him.
3. **Joseph, before any public build only:** the ElevenLabs and Google terms for generated images, and whether any logo is too close to a real team's, need a check. This spec clears neither. Default: use them in local builds now.
