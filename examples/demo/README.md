# Demo: Prompt Regression Suite

Run the included prompt cases:

```bash
npm run build
node dist/cli.js examples/cases.json
node dist/cli.js examples/cases.json --grep billing
node dist/cli.js examples/cases.json --junit > prompt-trace.xml
```

The fixture includes tagged cases for support classification and launch copy. `--grep billing` runs only the billing/support case, and `--junit` emits XML for CI test report collectors.
