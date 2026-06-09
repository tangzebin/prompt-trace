import { readFile } from "node:fs/promises";

export type Primitive = string | number | boolean | null;

export type JsonValue =
  | Primitive
  | JsonValue[]
  | {
      [key: string]: JsonValue;
    };

export interface ExpectedChecks {
  contains?: string[];
  regex?: string[];
  jsonFields?: Record<string, JsonValue>;
}

export interface PromptCase {
  name: string;
  tags?: string[];
  template: string;
  variables?: Record<string, Primitive>;
  expected?: ExpectedChecks;
  offlineResponse?: string;
}

export interface PromptAdapterInput {
  case: PromptCase;
  prompt: string;
}

export type PromptAdapter = (input: PromptAdapterInput) => string | Promise<string>;

export type CheckKind = "contains" | "regex" | "jsonField";

export interface FailedCheck {
  kind: CheckKind;
  label: string;
  message: string;
}

export interface CaseResult {
  name: string;
  prompt: string;
  output: string;
  passed: boolean;
  totalChecks: number;
  passedChecks: number;
  failedChecks: FailedCheck[];
}

export interface SuiteSummary {
  totalCases: number;
  passedCases: number;
  failedCases: number;
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
}

export interface SuiteReport {
  summary: SuiteSummary;
  results: CaseResult[];
}

export interface RunCaseOptions {
  adapter?: PromptAdapter;
}

export interface RunSuiteOptions {
  adapter?: PromptAdapter;
}

export function renderTemplate(template: string, variables: Record<string, Primitive> = {}): string {
  return template.replace(/{{\s*([A-Za-z_][\w.-]*)\s*}}/g, (_match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, name)) {
      throw new Error(`Missing template variable: ${name}`);
    }

    return String(variables[name]);
  });
}

export function createOfflineAdapter(responses: Record<string, string> = {}): PromptAdapter {
  return ({ case: promptCase, prompt }) => {
    if (Object.prototype.hasOwnProperty.call(responses, promptCase.name)) {
      return responses[promptCase.name] ?? "";
    }

    return promptCase.offlineResponse ?? prompt;
  };
}

export async function loadCasesFromFile(filePath: string): Promise<PromptCase[]> {
  const raw = await readFile(filePath, "utf8");
  const parsed = parseJson(raw, filePath);
  const cases = Array.isArray(parsed) ? parsed : readCasesProperty(parsed);

  return cases.map((entry, index) => validateCase(entry, index));
}

export async function runCase(promptCase: PromptCase, options: RunCaseOptions = {}): Promise<CaseResult> {
  const prompt = renderTemplate(promptCase.template, promptCase.variables);
  const adapter = options.adapter ?? createOfflineAdapter();
  const output = String(await adapter({ case: promptCase, prompt }));
  const failedChecks = scoreFailedChecks(output, promptCase.expected);
  const totalChecks = countChecks(promptCase.expected);
  const passedChecks = totalChecks - failedChecks.length;

  return {
    name: promptCase.name,
    prompt,
    output,
    passed: failedChecks.length === 0,
    totalChecks,
    passedChecks,
    failedChecks,
  };
}

export async function runSuite(cases: PromptCase[], options: RunSuiteOptions = {}): Promise<SuiteReport> {
  const results: CaseResult[] = [];

  for (const promptCase of cases) {
    results.push(await runCase(promptCase, options));
  }

  const passedCases = results.filter((result) => result.passed).length;
  const totalChecks = results.reduce((sum, result) => sum + result.totalChecks, 0);
  const passedChecks = results.reduce((sum, result) => sum + result.passedChecks, 0);

  return {
    summary: {
      totalCases: results.length,
      passedCases,
      failedCases: results.length - passedCases,
      totalChecks,
      passedChecks,
      failedChecks: totalChecks - passedChecks,
    },
    results,
  };
}

export function formatCompactReport(report: SuiteReport): string {
  const lines = [
    `prompt-trace: ${report.summary.passedCases}/${report.summary.totalCases} cases passed, ${report.summary.passedChecks}/${report.summary.totalChecks} checks passed`,
  ];

  for (const result of report.results) {
    lines.push(`${result.passed ? "OK" : "FAIL"} ${result.name} (${result.passedChecks}/${result.totalChecks})`);

    for (const failedCheck of result.failedChecks) {
      lines.push(`  - ${failedCheck.label}: ${failedCheck.message}`);
    }
  }

  return lines.join("\n");
}

export function formatJUnit(report: SuiteReport): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuite name="prompt-trace" tests="${report.summary.totalCases}" failures="${report.summary.failedCases}">`,
  ];

  for (const result of report.results) {
    if (result.passed) {
      lines.push(`  <testcase name="${escapeXml(result.name)}" assertions="${result.totalChecks}" />`);
      continue;
    }

    lines.push(`  <testcase name="${escapeXml(result.name)}" assertions="${result.totalChecks}">`);
    for (const failedCheck of result.failedChecks) {
      lines.push(
        `    <failure message="${escapeXml(`${failedCheck.label}: ${failedCheck.message}`)}" />`,
      );
    }
    lines.push("  </testcase>");
  }

  lines.push("</testsuite>");
  return lines.join("\n");
}

function parseJson(raw: string, filePath: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not parse ${filePath}: ${message}`);
  }
}

function readCasesProperty(parsed: unknown): unknown[] {
  if (isRecord(parsed) && Array.isArray(parsed.cases)) {
    return parsed.cases;
  }

  throw new Error("Case file must be a JSON array or an object with a cases array");
}

function validateCase(entry: unknown, index: number): PromptCase {
  if (!isRecord(entry)) {
    throw new Error(`Case at index ${index} must be an object`);
  }

  if (typeof entry.name !== "string" || entry.name.trim() === "") {
    throw new Error(`Case at index ${index} must include a name`);
  }

  if (typeof entry.template !== "string" || entry.template.trim() === "") {
    throw new Error(`Case "${entry.name}" must include a template`);
  }

  if (entry.tags !== undefined && !isStringArray(entry.tags)) {
    throw new Error(`Case "${entry.name}" tags must be an array of strings`);
  }

  if (entry.variables !== undefined && !isPrimitiveRecord(entry.variables)) {
    throw new Error(`Case "${entry.name}" variables must be primitive JSON values`);
  }

  if (entry.offlineResponse !== undefined && typeof entry.offlineResponse !== "string") {
    throw new Error(`Case "${entry.name}" offlineResponse must be a string`);
  }

  if (entry.expected !== undefined) {
    validateExpected(entry.name, entry.expected);
  }

  return entry as unknown as PromptCase;
}

function validateExpected(caseName: string, expected: unknown): void {
  if (!isRecord(expected)) {
    throw new Error(`Case "${caseName}" expected must be an object`);
  }

  if (expected.contains !== undefined && !isStringArray(expected.contains)) {
    throw new Error(`Case "${caseName}" expected.contains must be an array of strings`);
  }

  if (expected.regex !== undefined && !isStringArray(expected.regex)) {
    throw new Error(`Case "${caseName}" expected.regex must be an array of strings`);
  }

  if (expected.jsonFields !== undefined && !isRecord(expected.jsonFields)) {
    throw new Error(`Case "${caseName}" expected.jsonFields must be an object`);
  }
}

function scoreFailedChecks(output: string, expected: ExpectedChecks | undefined): FailedCheck[] {
  const failedChecks: FailedCheck[] = [];

  for (const substring of expected?.contains ?? []) {
    if (!output.includes(substring)) {
      failedChecks.push({
        kind: "contains",
        label: `contains ${substring}`,
        message: `Expected output to contain "${substring}".`,
      });
    }
  }

  for (const pattern of expected?.regex ?? []) {
    const regex = new RegExp(pattern);

    if (!regex.test(output)) {
      failedChecks.push({
        kind: "regex",
        label: `regex ${pattern}`,
        message: `Expected output to match /${pattern}/.`,
      });
    }
  }

  const jsonFields = expected?.jsonFields ?? {};
  const jsonFieldEntries = Object.entries(jsonFields);

  if (jsonFieldEntries.length > 0) {
    const parsed = parseOutputJson(output);

    for (const [path, expectedValue] of jsonFieldEntries) {
      if (!parsed.ok) {
        failedChecks.push({
          kind: "jsonField",
          label: `json ${path}`,
          message: `Expected output to be valid JSON for field "${path}": ${parsed.message}.`,
        });
        continue;
      }

      const actualValue = readJsonPath(parsed.value, path);

      if (!jsonValueEquals(actualValue, expectedValue)) {
        failedChecks.push({
          kind: "jsonField",
          label: `json ${path}`,
          message: `Expected JSON field "${path}" to equal ${formatJsonValue(expectedValue)}, received ${formatJsonValue(actualValue)}.`,
        });
      }
    }
  }

  return failedChecks;
}

function countChecks(expected: ExpectedChecks | undefined): number {
  return (
    (expected?.contains?.length ?? 0) +
    (expected?.regex?.length ?? 0) +
    Object.keys(expected?.jsonFields ?? {}).length
  );
}

function parseOutputJson(output: string): { ok: true; value: unknown } | { ok: false; message: string } {
  try {
    return { ok: true, value: JSON.parse(output) as unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message };
  }
}

function readJsonPath(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, segment) => {
    if (Array.isArray(current) && /^\d+$/.test(segment)) {
      return current[Number(segment)];
    }

    if (isRecord(current)) {
      return current[segment];
    }

    return undefined;
  }, value);
}

function jsonValueEquals(actual: unknown, expected: JsonValue): boolean {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function formatJsonValue(value: unknown): string {
  if (value === undefined) {
    return "undefined";
  }

  return JSON.stringify(value) ?? "undefined";
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPrimitiveRecord(value: unknown): value is Record<string, Primitive> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (entry) => entry === null || ["string", "number", "boolean"].includes(typeof entry),
    )
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}
