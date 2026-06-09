import { describe, expect, test } from "vitest";
import { loadCasesFromFile, runSuite } from "../src/index.js";

describe("examples", () => {
  test("ships runnable prompt regression cases", async () => {
    const cases = await loadCasesFromFile("examples/cases.json");
    const report = await runSuite(cases);

    expect(cases[0].tags).toEqual(["billing", "support"]);
    expect(report.summary).toEqual({
      totalCases: 2,
      passedCases: 2,
      failedCases: 0,
      totalChecks: 5,
      passedChecks: 5,
      failedChecks: 0,
    });
  });
});
