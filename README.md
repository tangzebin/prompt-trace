# prompt-trace

[中文说明](README.zh-CN.md)

Local prompt regression testing for teams that treat prompts like production code.

`prompt-trace` loads prompt cases from JSON, renders variables into templates, runs each case through a deterministic offline adapter by default, scores expected substrings, regex matches, and JSON fields, then prints a compact report for CI or local prompt iteration.

## Install

```bash
npm install -g prompt-trace
```

For local CLI development:

```bash
npm run build
node dist/cli.js examples/cases.json
```

## Usage

Create a case file:

```json
{
  "cases": [
    {
      "name": "support classifier",
      "tags": ["billing", "critical"],
      "template": "Classify this ticket: {{ticket}}",
      "variables": {
        "ticket": "Refund request after duplicate charge"
      },
      "offlineResponse": "{\"category\":\"billing\",\"confidence\":0.91,\"reply\":\"I can help with the duplicate charge.\"}",
      "expected": {
        "contains": ["duplicate charge"],
        "regex": ["billing"],
        "jsonFields": {
          "category": "billing",
          "confidence": 0.91
        }
      }
    }
  ]
}
```

Run it:

```bash
prompt-trace cases.json
prompt-trace cases.json --grep billing
prompt-trace cases.json --junit > prompt-trace.xml
prompt-trace --version
```

Output:

```text
prompt-trace: 1/1 cases passed, 4/4 checks passed
OK support classifier (4/4)
```

Use JSON output for scripts:

```bash
prompt-trace cases.json --json
```

Use JUnit XML for CI test report collectors:

```bash
prompt-trace cases.json --junit > prompt-trace.xml
```

An executable fixture is included at `examples/cases.json`:

```bash
prompt-trace examples/cases.json
```

More examples:

- [Real-world demo](examples/demo/README.md)
- [GitHub Action workflow](examples/github-actions/ci.yml)

## SDK Example

```ts
import { runSuite, formatCompactReport, type PromptCase } from "prompt-trace";

const cases: PromptCase[] = [
  {
    name: "tone lock",
    template: "Write a {{tone}} release note",
    variables: { tone: "calm" },
    offlineResponse: "A calm release note for the launch.",
    expected: {
      contains: ["calm"],
      regex: ["launch"]
    }
  }
];

const report = await runSuite(cases);
console.log(formatCompactReport(report));
```

## Case Schema

- `name`: stable case name used in reports and offline response maps.
- `tags`: optional labels used by `--grep` filtering.
- `template`: prompt template with `{{variable}}` placeholders.
- `variables`: primitive values rendered into the template.
- `offlineResponse`: deterministic fixture response used by the default adapter.
- `expected.contains`: substrings that must appear in the model output.
- `expected.regex`: regular expression patterns that must match the output.
- `expected.jsonFields`: dot-path JSON field expectations checked against parsed output.

If `offlineResponse` is omitted, the default adapter returns the rendered prompt. For custom test doubles, pass an adapter to `runCase` or `runSuite`.

## GitHub Repo Description

Local TypeScript CLI and SDK for prompt regression tests: JSON cases, template variables, deterministic offline adapter, substring/regex/JSON scoring, and compact CI reports.

## Resume Bullet

- Built `prompt-trace`, a dependency-light TypeScript CLI/SDK for local LLM prompt regression testing with JSON-defined cases, deterministic offline execution, multi-mode assertions, and CI-friendly reports.

## Roadmap

- Add JSON Schema export for case files.
- Add baseline snapshots and diff reports for prompt output drift.
- Provide optional adapters for common hosted model APIs while keeping offline mode as the default.

## License

MIT
