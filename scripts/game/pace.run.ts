// The vitest entry of the pace report: importing it runs it.
import { expect, it } from "vitest";
import { paceReport } from "./pace";

it("pace report", () => {
  expect(paceReport().length).toBeGreaterThan(0);
});
