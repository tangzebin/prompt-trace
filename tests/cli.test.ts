import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { runCli } from "../src/cli.js";

describe("runCli", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("prints the package version", async () => {
    const output: string[] = [];
    vi.spyOn(console, "log").mockImplementation((value) => {
      output.push(String(value));
    });

    const exitCode = await runCli(["--version"]);

    expect(exitCode).toBe(0);
    expect(output).toEqual(["0.1.0"]);
  });

  test("runs only cases matching a grep name or tag", async () => {
    const root = await mkdtemp(join(tmpdir(), "prompt-trace-cli-"));
    const casesPath = join(root, "cases.json");
    const output: string[] = [];

    vi.spyOn(console, "log").mockImplementation((value) => {
      output.push(String(value));
    });

    try {
      await writeFile(
        casesPath,
        JSON.stringify({
          cases: [
            {
              name: "billing classifier",
              tags: ["billing", "critical"],
              template: "Classify {{ticket}}",
              variables: { ticket: "Duplicate charge" },
              offlineResponse: "billing duplicate charge",
              expected: { contains: ["billing"] },
            },
            {
              name: "shipping classifier",
              tags: ["shipping"],
              template: "Classify {{ticket}}",
              variables: { ticket: "Late box" },
              offlineResponse: "shipping issue",
              expected: { contains: ["shipping"] },
            },
          ],
        }),
        "utf8",
      );

      const exitCode = await runCli([casesPath, "--grep", "critical"]);

      expect(exitCode).toBe(0);
      expect(output.join("\n")).toContain("prompt-trace: 1/1 cases passed");
      expect(output.join("\n")).toContain("OK billing classifier");
      expect(output.join("\n")).not.toContain("shipping classifier");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("prints JUnit XML output", async () => {
    const root = await mkdtemp(join(tmpdir(), "prompt-trace-cli-"));
    const casesPath = join(root, "cases.json");
    const output: string[] = [];

    vi.spyOn(console, "log").mockImplementation((value) => {
      output.push(String(value));
    });

    try {
      await writeFile(
        casesPath,
        JSON.stringify({
          cases: [
            {
              name: "billing classifier",
              template: "Classify this ticket",
              offlineResponse: "billing",
              expected: { contains: ["billing"] },
            },
          ],
        }),
        "utf8",
      );

      const exitCode = await runCli([casesPath, "--junit"]);

      expect(exitCode).toBe(0);
      expect(output.join("\n")).toContain('<testsuite name="prompt-trace" tests="1" failures="0">');
      expect(output.join("\n")).toContain('<testcase name="billing classifier" assertions="1" />');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
