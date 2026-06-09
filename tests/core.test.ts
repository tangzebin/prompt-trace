import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  createOfflineAdapter,
  formatCompactReport,
  formatJUnit,
  loadCasesFromFile,
  renderTemplate,
  runCase,
  runSuite,
  type PromptCase,
} from "../src/index.js";

describe("renderTemplate", () => {
  test("renders double-brace variables with primitive values", () => {
    const rendered = renderTemplate("Write a {{tone}} changelog for {{product}} v{{version}}.", {
      product: "Checkout AI",
      tone: "concise",
      version: 2,
    });

    expect(rendered).toBe("Write a concise changelog for Checkout AI v2.");
  });

  test("throws a helpful error when a template variable is missing", () => {
    expect(() => renderTemplate("Summarize {{topic}} for {{audience}}.", { topic: "evals" })).toThrow(
      "Missing template variable: audience",
    );
  });
});

describe("loadCasesFromFile", () => {
  test("loads prompt cases from a JSON object with a cases array", async () => {
    const directory = await mkdtemp(join(tmpdir(), "prompt-trace-"));
    const filePath = join(directory, "cases.json");

    await writeFile(
      filePath,
      JSON.stringify({
        cases: [
          {
            name: "tone check",
            template: "Say hello to {{name}}.",
            variables: { name: "Ada" },
            expected: { contains: ["hello"] },
          },
        ],
      }),
    );

    try {
      const cases = await loadCasesFromFile(filePath);

      expect(cases).toEqual([
        {
          name: "tone check",
          template: "Say hello to {{name}}.",
          variables: { name: "Ada" },
          expected: { contains: ["hello"] },
        },
      ]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("rejects invalid case files before a run starts", async () => {
    const directory = await mkdtemp(join(tmpdir(), "prompt-trace-"));
    const filePath = join(directory, "bad.json");

    await writeFile(filePath, JSON.stringify({ cases: [{ template: "Missing a name" }] }));

    try {
      await expect(loadCasesFromFile(filePath)).rejects.toThrow("Case at index 0 must include a name");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("runCase", () => {
  test("uses the deterministic offline response and scores contains, regex, and JSON field checks", async () => {
    const promptCase: PromptCase = {
      name: "support classifier",
      template: "Classify {{ticket}}",
      variables: {
        ticket: "Refund request after duplicate charge",
      },
      offlineResponse: JSON.stringify({
        category: "billing",
        confidence: 0.91,
        reply: "I can help with the duplicate charge.",
      }),
      expected: {
        contains: ["duplicate charge"],
        regex: ["billing"],
        jsonFields: {
          category: "billing",
          confidence: 0.91,
        },
      },
    };

    const result = await runCase(promptCase);

    expect(result).toMatchObject({
      name: "support classifier",
      prompt: "Classify Refund request after duplicate charge",
      output: '{"category":"billing","confidence":0.91,"reply":"I can help with the duplicate charge."}',
      passed: true,
      totalChecks: 4,
      passedChecks: 4,
      failedChecks: [],
    });
  });

  test("reports failed substring, regex, and JSON field expectations with readable details", async () => {
    const result = await runCase({
      name: "contract drift",
      template: "Return a JSON moderation result",
      offlineResponse: JSON.stringify({ label: "safe", severity: "low" }),
      expected: {
        contains: ["blocked"],
        regex: ["severity:\\s*high"],
        jsonFields: {
          label: "blocked",
          score: 1,
        },
      },
    });

    expect(result.passed).toBe(false);
    expect(result.passedChecks).toBe(0);
    expect(result.totalChecks).toBe(4);
    expect(result.failedChecks).toEqual([
      {
        kind: "contains",
        label: "contains blocked",
        message: 'Expected output to contain "blocked".',
      },
      {
        kind: "regex",
        label: "regex severity:\\s*high",
        message: 'Expected output to match /severity:\\s*high/.',
      },
      {
        kind: "jsonField",
        label: "json label",
        message: 'Expected JSON field "label" to equal "blocked", received "safe".',
      },
      {
        kind: "jsonField",
        label: "json score",
        message: 'Expected JSON field "score" to equal 1, received undefined.',
      },
    ]);
  });
});

describe("runSuite", () => {
  test("runs cases through an injected adapter and returns compact aggregate totals", async () => {
    const cases: PromptCase[] = [
      {
        name: "friendly greeting",
        template: "Greet {{name}}",
        variables: { name: "Ada" },
        expected: { contains: ["Hello Ada"] },
      },
      {
        name: "strict json",
        template: "Score {{name}}",
        variables: { name: "Grace" },
        expected: { jsonFields: { verdict: "pass" } },
      },
    ];
    const adapter = createOfflineAdapter({
      "friendly greeting": "Hello Ada!",
      "strict json": JSON.stringify({ verdict: "fail" }),
    });

    const report = await runSuite(cases, { adapter });

    expect(report.summary).toEqual({
      totalCases: 2,
      passedCases: 1,
      failedCases: 1,
      totalChecks: 2,
      passedChecks: 1,
      failedChecks: 1,
    });
    expect(report.results.map((result) => [result.name, result.passed])).toEqual([
      ["friendly greeting", true],
      ["strict json", false],
    ]);
  });
});

describe("formatCompactReport", () => {
  test("formats suite results for CLI output", async () => {
    const report = await runSuite([
      {
        name: "tone lock",
        template: "Write a {{tone}} subject",
        variables: { tone: "calm" },
        offlineResponse: "A calm launch note",
        expected: { contains: ["calm"], regex: ["launch"] },
      },
      {
        name: "schema lock",
        template: "Return JSON",
        offlineResponse: '{"status":"draft"}',
        expected: { jsonFields: { status: "ready" } },
      },
    ]);

    expect(formatCompactReport(report)).toBe(
      [
        "prompt-trace: 1/2 cases passed, 2/3 checks passed",
        "OK tone lock (2/2)",
        "FAIL schema lock (0/1)",
        '  - json status: Expected JSON field "status" to equal "ready", received "draft".',
      ].join("\n"),
    );
  });
});

describe("formatJUnit", () => {
  test("formats suite results as JUnit XML with failures", async () => {
    const report = await runSuite([
      {
        name: "billing classifier",
        template: "Classify {{ticket}}",
        variables: { ticket: "Refund request" },
        offlineResponse: '{"category":"billing"}',
        expected: { jsonFields: { category: "billing" } },
      },
      {
        name: "schema drift",
        template: "Return JSON",
        offlineResponse: '{"status":"draft"}',
        expected: { jsonFields: { status: "ready" } },
      },
    ]);

    expect(formatJUnit(report)).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<testsuite name="prompt-trace" tests="2" failures="1">',
        '  <testcase name="billing classifier" assertions="1" />',
        '  <testcase name="schema drift" assertions="1">',
        '    <failure message="json status: Expected JSON field &quot;status&quot; to equal &quot;ready&quot;, received &quot;draft&quot;." />',
        "  </testcase>",
        "</testsuite>",
      ].join("\n"),
    );
  });
});
