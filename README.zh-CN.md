# prompt-trace 中文说明

[English README](README.md)

`prompt-trace` 是一个本地 Prompt 回归测试工具，适合把 Prompt 当作生产代码维护的团队。它从 JSON 文件读取测试用例，渲染模板变量，使用默认离线响应或自定义 adapter 执行，然后检查子串、正则和 JSON 字段。

## 安装

```bash
npm install -g prompt-trace
```

本地开发：

```bash
npm install
npm run build
npm test
```

## 使用方式

```bash
prompt-trace examples/cases.json
prompt-trace examples/cases.json --grep billing
prompt-trace examples/cases.json --json
prompt-trace examples/cases.json --junit > prompt-trace.xml
```

## 核心能力

- JSON 定义 Prompt 用例。
- `{{variable}}` 模板变量渲染。
- 标签和 `--grep` 定向运行。
- 子串、正则、JSON 字段断言。
- compact、JSON、JUnit XML 输出，适合 CI。

更多示例：

- [真实 Demo](examples/demo/README.md)
- [GitHub Action 示例](examples/github-actions/ci.yml)
