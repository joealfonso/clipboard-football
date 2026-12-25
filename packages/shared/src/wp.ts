// The post-game win probability series: the data contract shared by the sim (which builds it), the worker
// (which hands it over) and the chart (which draws it and never changes a number in it).
// docs/specs/m3-win-probability.md "Data contract". The types are declared in franchise.ts, a type-only
// file packages/sim may import (packages/sim/test/imports.test.ts); this module re-exports them under one name.

export type { PackedWinProbability, StoredWinProbability, StoredWinProbabilityPoints, StoredWpUnavailable, WinProbabilityReply, WinProbabilitySeries, WpConstants, WpFeature, WpModel, WpPoint, WpState, WpUnavailableReason } from "./franchise";

export const WP_SERIES_VERSION = 1;
