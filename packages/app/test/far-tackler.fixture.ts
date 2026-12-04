// FAR_TACKLER (docs/specs/m2-plausible-tackler.md, 2.1), captured by test-writer and frozen, so
// Milestone 1's crediting can't change it: game seed 1, league seed 2026, the scripted human on the
// away side, play 97 (0-based among the game's play events), as the engine credited it before
// Milestone 1 (participants.ts and participants.json at commit 59e1f6f). A 1 yd shortPass completion
// to WR2 at the 98, caught 19.6 yd right of the middle, with CB1, who lines up 21 yd left of it,
// credited with the tackle. Generated league: every name here is made up.
//
// Milestone 2 adds it to ALL_FIXTURES. Never regenerate it from a later engine.

import type { PlayEvent } from "../src/engine/types";

export const FAR_TACKLER: PlayEvent = {
  t: "play",
  before: {
    period: 2,
    clock: 28,
    phase: "scrimmage",
    possession: "home",
    spot: 98,
    down: 1,
    distance: 2,
    goalToGo: true,
    score: {
      home: 41,
      away: 0
    },
    timeouts: {
      home: 0,
      away: 3
    },
    clockRunning: true,
    safetyKick: false
  },
  offense: {
    call: "shortPass",
    formation: "shotgun"
  },
  defense: "baseCover2",
  play: {
    kind: "pass",
    seconds: 4,
    end: {
      spot: 99,
      possession: "offense"
    },
    detail: {
      preset: "baseCover2",
      formation: "shotgun",
      foulRates: {
        falseStart: 0.015933419675640003,
        delayOfGame: 0.0027025409999999997,
        encroachment: 0.005722930199999999,
        defensiveOffside: 0.007166474203342725,
        offensiveHolding: 0.013381158050355038,
        defensiveHolding: 0.01023989784587835,
        defensivePassInterference: 0.01346366016,
        intentionalGrounding: 0.0018019051000000002,
        roughingThePasser: 0.005503171836821289,
        unnecessaryRoughnessDeadBall: 0.004318187719999999,
        offensivePassInterference: 0.0045429220000000005,
        illegalContact: 0.003860761006191997,
        unnecessaryRoughness: 0.0011827165174106054,
        anyFlag: 0.08901474531564002,
        twoFlags: 0.000805
      },
      classProbabilities: {
        sack: 0.0468217698573491,
        scramble: 0.060079015950051134,
        int: 0.014479800068066142,
        inc: 0.35804940317454764,
        fumbleCatch: 0.0020102332333533884,
        c0: 0.012740421563357357,
        c1_9: 0.5058193561532753,
        c10_19: 0,
        c20: 0
      },
      yards: 1,
      class: "c1_9",
      sampledClass: "c1_9",
      sampledYards: 1,
      fluke: false,
      why: "A short pass for a short completion, a common result in this situation (51%).",
      whyTemplate: "baseline",
      trace: [
        {
          factor: "call",
          label: "A short pass",
          leaf: "shortPass",
          kind: "shortPass"
        },
        {
          factor: "cell",
          family: "pass",
          level: 3,
          key: "shortPass|1-3|GL"
        },
        {
          factor: "class",
          name: "c1_9",
          label: "a short completion",
          basePct: 44.8,
          pct: 51
        },
        {
          factor: "matchup",
          preset: "baseCover2",
          presetLabel: "Base Cover 2",
          class: "c1_9",
          multiplier: 1
        },
        {
          factor: "formation",
          formation: "shotgun",
          formationLabel: "Shotgun",
          package: "base",
          packageLabel: "Base",
          class: "c1_9",
          multiplier: 1.01
        },
        {
          factor: "passer",
          id: "Riverbend Pilots-QB1",
          number: 12,
          name: "Tobias Thistlewood"
        },
        {
          factor: "target",
          id: "Riverbend Pilots-WR2",
          number: 25,
          name: "Grady Tremaine"
        },
        {
          factor: "receiver",
          id: "Riverbend Pilots-WR2",
          number: 25,
          name: "Grady Tremaine"
        },
        {
          factor: "tackler",
          id: "Harborview Lanterns-CB1",
          number: 32,
          name: "Nolan Thornbury"
        }
      ],
      participants: {
        passer: "Riverbend Pilots-QB1",
        target: "Riverbend Pilots-WR2",
        receiver: "Riverbend Pilots-WR2",
        tackler: "Harborview Lanterns-CB1"
      },
      onField: {
        offense: {
          QB: [
            "Riverbend Pilots-QB1"
          ],
          RB: [
            "Riverbend Pilots-RB1"
          ],
          WR: [
            "Riverbend Pilots-WR1",
            "Riverbend Pilots-WR2",
            "Riverbend Pilots-WR3"
          ],
          TE: [
            "Riverbend Pilots-TE1"
          ],
          OL: [
            "Riverbend Pilots-OL1",
            "Riverbend Pilots-OL2",
            "Riverbend Pilots-OL3",
            "Riverbend Pilots-OL4",
            "Riverbend Pilots-OL5"
          ]
        },
        defense: {
          DL: [
            "Harborview Lanterns-DL1",
            "Harborview Lanterns-DL2",
            "Harborview Lanterns-DL3",
            "Harborview Lanterns-DL4"
          ],
          LB: [
            "Harborview Lanterns-LB1",
            "Harborview Lanterns-LB2",
            "Harborview Lanterns-LB3"
          ],
          CB: [
            "Harborview Lanterns-CB1",
            "Harborview Lanterns-CB2"
          ],
          S: [
            "Harborview Lanterns-S1",
            "Harborview Lanterns-S2"
          ]
        }
      },
      headline: "A short pass for a short completion, a common result here."
    }
  },
  penalty: null,
  runoffTimeout: false,
  after: {
    period: 2,
    clock: 24,
    phase: "scrimmage",
    possession: "home",
    spot: 99,
    down: 2,
    distance: 1,
    goalToGo: true,
    score: {
      home: 41,
      away: 0
    },
    timeouts: {
      home: 0,
      away: 3
    },
    clockRunning: true,
    safetyKick: false
  }
};
