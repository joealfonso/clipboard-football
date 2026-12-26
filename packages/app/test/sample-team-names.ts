// The 36 team names data/teams/names.json held until 2026-12-26, frozen for playGame (support.ts).
//
// A quick-play player's id begins with his team's name, and the drawing takes its small tie-break
// spreads from a hash of the id (src/ui/natural.ts). So another team name draws the same play a
// little differently, and every drawing reference and per-play measure recorded over playGame's
// seeds (pr-baseline.json, kr8-baseline.json, sideline-run.base.json, the tracked motion failures)
// holds for these names only. Several of those references come from older code and can't be
// recorded again, so the sample keeps its names. The outcomes don't depend on names at all. Never
// update this list to follow names.json.

/** names.json as the drawing references were recorded with it. */
export const SAMPLE_TEAM_NAMES = {
  schemaVersion: 1,
  designed: true,
  note: "Frozen test sample: the 36 names of data/teams/names.json before 2026-12-26.",
  teams: [
    { place: "Harborview", nickname: "Lanterns" },
    { place: "Red Mesa", nickname: "Comets" },
    { place: "Cobalt Bay", nickname: "Herons" },
    { place: "Saltmarsh", nickname: "Otters" },
    { place: "Iron Hollow", nickname: "Smelters" },
    { place: "Northgate", nickname: "Sentinels" },
    { place: "Lake Verity", nickname: "Loons" },
    { place: "Brightwater", nickname: "Kingfishers" },
    { place: "Stonebridge", nickname: "Masons" },
    { place: "Silver Pines", nickname: "Lynx" },
    { place: "Kestrel Point", nickname: "Ospreys" },
    { place: "Copper Flats", nickname: "Prospectors" },
    { place: "Highmoor", nickname: "Stags" },
    { place: "Juniper Springs", nickname: "Coyotes" },
    { place: "Granite Ridge", nickname: "Quarrymen" },
    { place: "Fox Hollow", nickname: "Foxes" },
    { place: "Bluehaven", nickname: "Mariners" },
    { place: "Marrow Creek", nickname: "Rattlers" },
    { place: "Oakmere", nickname: "Owls" },
    { place: "Port Sable", nickname: "Anchors" },
    { place: "Westerly", nickname: "Gales" },
    { place: "Cinder Hill", nickname: "Embers" },
    { place: "Arbor Vale", nickname: "Lumberjacks" },
    { place: "Thornwood", nickname: "Badgerhounds" },
    { place: "Maple Crossing", nickname: "Drovers" },
    { place: "Crescent Shore", nickname: "Pelicans" },
    { place: "Calder Plains", nickname: "Mustangs" },
    { place: "Larkspur", nickname: "Wranglers" },
    { place: "Summit Reach", nickname: "Avalanche" },
    { place: "Tidewater Key", nickname: "Stingrays" },
    { place: "Prairie Rock", nickname: "Thunderbirds" },
    { place: "Riverbend", nickname: "Pilots" },
    { place: "Ashgrove", nickname: "Grizzlies" },
    { place: "Wyndham Falls", nickname: "Cyclones" },
    { place: "Glass Lake", nickname: "Cranes" },
    { place: "Sundown Gulch", nickname: "Outriders" },
  ],
} as const;
