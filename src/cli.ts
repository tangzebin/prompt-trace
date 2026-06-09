#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { formatCompactReport, formatJUnit, loadCasesFromFile, runSuite } from "./index.js";

const VERSION = "0.1.0";

export async function runCli(argv = process.argv.slice(2)): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: {
        type: "boolean",
        short: "h",
      },
      grep: {
        type: "string",
        short: "g",
      },
      json: {
        type: "boolean",
        short: "j",
      },
      junit: {
        type: "boolean",
      },
      version: {
        type: "boolean",
        short: "v",
      },
    },
  });

  if (values.version) {
    console.log(VERSION);
    return 0;
  }

  if (values.help) {
    console.log(helpText());
    return 0;
  }

  const [caseFile] = positionals;

  if (!caseFile) {
    console.error("Usage: prompt-trace <cases.json> [--json]");
    return 2;
  }

  const cases = filterCases(await loadCasesFromFile(caseFile), values.grep);
  if (cases.length === 0) {
    console.error(`No prompt cases matched --grep ${values.grep}`);
    return 2;
  }

  const report = await runSuite(cases);

  console.log(values.junit ? formatJUnit(report) : values.json ? JSON.stringify(report, null, 2) : formatCompactReport(report));

  return report.summary.failedChecks === 0 ? 0 : 1;
}

function helpText(): string {
  return [
    "prompt-trace",
    "",
    "Run local prompt regression cases without calling a live LLM.",
    "",
    "Usage:",
    "  prompt-trace <cases.json> [--json|--junit] [--grep <text>]",
    "",
    "Options:",
    "  -g, --grep <text>  Run cases whose name or tag contains text",
    "  -j, --json   Print the full suite report as JSON",
    "      --junit  Print JUnit XML report",
    "  -v, --version  Print version",
    "  -h, --help   Show this help",
  ].join("\n");
}

function filterCases<T extends { name: string; tags?: string[] }>(cases: T[], grep: string | undefined): T[] {
  if (!grep) {
    return cases;
  }

  const needle = grep.toLowerCase();
  return cases.filter(
    (entry) =>
      entry.name.toLowerCase().includes(needle) ||
      (entry.tags ?? []).some((tag) => tag.toLowerCase().includes(needle)),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`prompt-trace: ${message}`);
      process.exitCode = 2;
    });
}
