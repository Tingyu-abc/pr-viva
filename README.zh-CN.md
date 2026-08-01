<div align="center">

# PR Viva

### 每个 Pull Request，都应该通过一次两分钟的“口试”。

[English](README.md) · [快速开始](#快速开始) · [工作原理](#工作原理) · [安全设计](#安全设计)

</div>

![PR Viva 在 Pull Request 中提出针对性问题](assets/pr-viva-demo.svg)

PR Viva 会根据代码改动向 PR 作者提出几个具体问题，让维护者在投入审查时间之前，先确认作者真正理解并愿意负责这次改动。

它**不检测代码是不是 AI 写的**。它问的是一个更有价值的问题：

> 提交者能不能解释，并对这次改动负责？

## 为什么做它

现在生成代码的成本已经低于审查代码的成本。AI 检测器容易误判，而“是否使用 AI”也不等于“代码是否有价值”。

PR Viva 增加了一道透明、轻量的责任门槛：

- 根据改动文件、测试、安全边界、依赖和失败模式生成问题；
- PR 作者直接在 GitHub 评论中回答；
- 回答需要达到最低信息量，并引用具体代码、测试或运行信号；
- 维护者可以明确放行；
- 每次提交新 commit 后重新生成问题。

它不需要 SaaS、数据库，也不会 checkout 或运行外部 PR 中的不可信代码。

## 快速开始

在目标仓库创建 `.github/workflows/pr-viva.yml`：

```yaml
name: PR Viva

on:
  pull_request_target:
    types: [opened, synchronize, reopened, ready_for_review]
  issue_comment:
    types: [created]

permissions:
  contents: read
  pull-requests: read
  issues: write
  checks: write
  models: read # 只有配置 model 时才需要。

jobs:
  viva:
    if: >-
      github.event_name != 'issue_comment' ||
      startsWith(github.event.comment.body, '/viva')
    runs-on: ubuntu-latest
    steps:
      - uses: Tingyu-abc/pr-viva@v1
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

正式使用时建议将第三方 Action 固定到完整 commit SHA。

PR 作者这样回答：

```text
/viva
1. `refreshSession` 会先轮换 token，再写入新的过期时间，因此……
2. `session.test.ts` 证明旧 token 会被拒绝，因为……
3. 上线后最重要的失败信号是 `auth.refresh.denied` 指标……
```

所有回答都达到信息量要求并包含具体证据后，`PR Viva / ownership` 检查通过。它不会替代正常的 CI 和人工 Code Review。

### 让检查真正阻止合并

默认情况下，这个 Check 只提供信息。PR Viva 首次运行后，进入 **Settings → Rules → Rulesets**，启用必须通过状态检查，并选择 `PR Viva / ownership`。建议保留维护者绕过权限，确保 `/viva approve` 仍然可用。

## 可配置项

| 输入                | 默认值 | 说明                                                |
| ------------------- | -----: | --------------------------------------------------- |
| `github-token`      |   必填 | 读取 PR、写评论、创建 Check。                       |
| `question-count`    |    `3` | 问题数量，限制在 2～5。                             |
| `min-answer-length` |   `80` | 每个回答去除空白后的最少字符数。                    |
| `require-tests`     | `true` | 源码变化但测试未变化时追问测试证据。                |
| `model`             |     空 | 可选的 GitHub Models ID，用于生成更贴合代码的问题。 |

配置模型后如果推理失败，Action 会自动回退到确定性规则，不会让工作流无故失败。

## 工作原理

```text
PR 创建或更新
      ↓
通过 GitHub API 读取元数据和 diff
      ↓
分析行为锚点、测试、风险、依赖和改动范围
      ↓
提出 2～5 个问题，将 ownership check 标记为 action_required
      ↓
作者用 /viva 和编号回答
      ├── 缺失、空泛、没有证据 → 继续补充
      └── 具体且有证据         → 通过责任门槛
```

不配置模型时，规则引擎可以完全独立工作。配置 `model` 后，模型问题会与确定性兜底问题合并；diff 被明确标记为不可信数据，模型也没有任何工具权限。

拥有 `write`、`maintain` 或 `admin` 权限的维护者可以评论：

```text
/viva approve
```

## 它能证明什么

PR Viva 只能说明作者对针对性问题进行了回应，并给出了具体推理。它不能证明：

- 作者一定是人类；
- 作者没有使用 AI；
- 回答没有借助 AI；
- 实现一定正确或安全。

这是有意为之。我们的目标是提高“随手生成、随手提交”的成本，并提前获得维护者真正需要的上下文，而不是做不可靠的作者身份判断。

## 安全设计

推荐工作流使用 `pull_request_target`，以便处理来自 fork 的 PR。该事件拥有基础仓库权限，因此 PR Viva：

- 不 checkout、不运行 PR 代码；
- 只通过 GitHub API 读取 diff；
- 不把 PR 文本拼接进 Shell 命令；
- 可选模型没有工具权限；
- 只请求评论和 Check 所需权限。

不要在 PR Viva Job 中增加针对外部 head branch 的 `actions/checkout`。漏洞报告方式见 [SECURITY.md](SECURITY.md)。

## 本地开发

需要 Node.js 24 或更高版本。

```bash
npm install
npm test
npm run build
npm run verify
```

`dist/` 需要提交进仓库，因为 GitHub JavaScript Action 会直接执行打包产物。

## License

[MIT](LICENSE)
