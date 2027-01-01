// The front office switches a new franchise is created with (docs/specs/m6a-screens-build.md, section
// 1). null: the app sends none, and every franchise it makes keeps the screens from before M6.

import type { OfficeSettings } from "@clipboard-football/shared";

export const NEW_FRANCHISE_OFFICE: Partial<OfficeSettings> | null = null;
