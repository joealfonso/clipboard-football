// Asks the browser to keep this site's saves when the disk runs low (docs/specs/m2-phone-polish.md
// B2, PP9). It asks at most once per page life, only once a save has been stored, and only when the
// browser isn't already keeping them. The answer changes nothing on screen. `navigator.storage` is
// missing outside secure contexts (a phone on the LAN over http): then nothing happens.
//
// Safari also deletes a site's data after seven days of use without a visit. Neither MDN nor WebKit
// says that this lifts that rule, so don't count on it.

let saved = false;
let asked = false;

function storageManager(): StorageManager | undefined {
  return typeof navigator === "undefined" ? undefined : (navigator.storage as StorageManager | undefined);
}

/**
 * Firefox asks the player in a popup; Safari, Chrome and Edge decide without one (MDN, "Storage
 * quotas and eviction criteria"). Firefox on iPhone is Safari underneath and says "FxiOS".
 */
function showsPrompt(): boolean {
  return navigator.userAgent.includes("Firefox/");
}

async function ask(): Promise<void> {
  const manager = storageManager();
  if (asked || typeof manager?.persisted !== "function" || typeof manager.persist !== "function") return;
  asked = true;
  try {
    if (!(await manager.persisted())) await manager.persist();
  } catch {
    // Refused or broken: the saves stay as they were.
  }
}

/** A quick-play or franchise save was stored. */
export function noteSaveStored(): void {
  saved = true;
  if (storageManager() !== undefined && !showsPrompt()) void ask();
}

/** The Final screen opened: the one moment a popup interrupts nothing. */
export function noteGameFinished(): void {
  if (saved) void ask();
}
