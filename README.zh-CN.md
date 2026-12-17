# pstack-pi

[**English**](./README.md) · [简体中文](./README.zh-CN.md)

[pstack](https://github.com/cursor/plugins/tree/main/pstack)（Lauren Tan / poteto 的 60 个 skill、22 个 playbook、`poteto-agent` 委托代理、按角色的 reasoning 预算）的 **Pi 原生 package**。方法论一字不改；Cursor / Claude Code 的工具名、模型 slug、路径和专有功能，通过一层可机器校验的 adapter 翻译成 Pi 的对应物，让 `poteto-mode` 及其 playbook 在 Pi 里按设计运行：`Agent` 子代理委托、跨厂商评审面板、worktree 隔离、跨回合 sticky mode。附带一个 `pstack-sync` skill，每次检查上游变化并分级决定如何更新。

> 0.15.51 @ `8b41f68`（2026-12-10）· MIT · 衍生自 cursor/plugins/pstack

## 依赖

本包不绑定任何模型，也不绑定私有工具。模型在 setup 时从 `pi --list-models` 动态发现；它点名的每个工具要么是 Pi 内置，要么是本包自己的，要么是下表列出的扩展。每个可选依赖在 adapter 里都有降级路径，缺了也能用。

| 依赖 | 包 | 用途 | 缺失时 |
| --- | --- | --- | --- |
| Pi | `@earendil-works/pi-coding-agent` ≥ 1.9 | 宿主；以 peer 形式提供 `typebox` 与扩展 API | — |
| **pi-subagents**（必需） | [`npm:@tintinweb/pi-subagents`](https://github.com/tintinweb/pi-subagents) ≥ 0.26 | `Agent` 工具与包内 agents `poteto-agent` / `comment-sicko` | pstack 的委托步骤在主对话里顺序执行，并声明失去了独立上下文 |
| ask-user-question（可选） | 任何注册 `ask_user_question` 的扩展，例如 `npm:@juicesharp/rpiv-ask-user-question` | `/setup-pstack` 与 `pstack-sync` 的确认 | 在对话里用编号选项提问 |
| pi-tasks（可选） | `npm:@tintinweb/pi-tasks` | playbook 步骤清单（`TaskCreate` / `TaskUpdate`） | 清单保留在回复里，每个阶段手动更新 |
| interactive-shell（可选） | `npm:pi-interactive-shell` | 替代 Cursor 的 `/loop`（monitor 模式） | 定时 shell 命令（`sleep N && <check>`）后自行复查 |
| skill-creator（可选） | 任何 `skill-creator` skill，例如 `npm:@asnd/skill-creator` | 替代 Cursor 的 `create-skill` | 按 agentskills.io 的 Agent Skills 格式手写 |

已在 Pi 1.9.1、1.10.0 与 pi-subagents 0.26.3 上验证。`tests/portability.test.mjs` 会在手写文件出现表外工具或具体 provider 时让构建失败。

## 安装

```bash
pi install npm:@zongchenghao/pstack-pi               # 或 pi install git:github.com/playmaker/pstack-pi
pi
/skill:setup-pstack                                    # 选预算，写 ~/.pi/agent/pstack/models.md
/poteto-mode <task>                                    # 开始
```

安装后：`/skill:<name>` 调用任一 skill；`/poteto-mode`、`/setup-pstack`、`/poteto-help`、`/pstack-sync` 是不带前缀的别名；`/pstack-mode on|off|status` 让 poteto-mode 跨回合保持（相当于 Cursor 的 custom mode，`/reload` 和 resume 后仍有效）；`/agents` 里会出现包内的 `poteto-agent` 和 `comment-sicko`；`pstack_status` 工具报告 models 文件、adapter 路径、sticky 状态和上游版本。

## 目录

```
upstream/        cursor/plugins/pstack 原样 vendored（只读，UPSTREAM.json 钉版本）
skills/          构建产物：upstream/skills + 一行 adapter 指针（仅给用到 Cursor 名字的 skill）+ 三个核心文件的 Pi 版
agents/          构建产物：poteto-agent、comment-sicko（pi-subagents 格式）
docs/harness/pi.md   adapter：每个 Cursor 名字一段映射（唯一需要人维护的"翻译层"）
scripts/         build / scan / sync / setup-pstack 与 lib（Node ESM，零运行时依赖）
templates/       三个核心文件的 Pi 版源
extension/       pi 扩展：命令别名、sticky mode、pstack_status
tests/           node --test
reports/         scanner 基线（每个上游文件用到的 Cursor 名字）
skills/pstack-sync/  上游同步 skill（手写，build 不覆盖）
```

## 它是怎么适配的

上游 skill 正文**逐字保留**。`scripts/scan.mjs` 用一张术语表（初始来自 Cursor 自己的 `generate-pstack-harness-trees.mjs`，加了 Claude Code / Codex / OpenCode / Antigravity 的名字）找出每个文件用到的 Cursor 机制；`scripts/build.mjs` 给这些 SKILL.md 在 frontmatter 后注入一行"先读 `docs/harness/pi.md`"，并对三个核心文件做确定性改写：

| 核心文件 | 改写 |
| --- | --- |
| `skills/poteto-mode/SKILL.md` | 插入 Pi 版 Harness 节；Subagents 节的 `~/.cursor/rules/pstack-models.mdc` → `~/.pi/agent/pstack/models.md`，`generalPurpose` → `general-purpose`，slug 回退改为 `pi --list-models` |
| `skills/setup-pstack/SKILL.md` | 整体换成 Pi 版：`pi --list-models` 检测、`<provider>/<model> <level>` 角色表、三档预算与 `xhigh > high > medium > low` 阶梯、面板按 provider 跨厂商 |
| `agents/poteto-agent.md`、`comment-sicko.md` | pi-subagents frontmatter（`tools`、`allowed_subagents`，不带 `model`，模型由调用方按角色传入）；定位路径改为 `$PI_CODING_AGENT_DIR` |

每个替换点都带断言：上游挪动了那句话，`build --check` 立即失败，而不是静默漂移。adapter 缺任何一个术语的映射行，`build --check` 也失败。

Cursor 专有功能（Automations、Bugbot、cloud agent、`/loop`、`create-skill`、`cursor-team-kit`）在 adapter 里各有归宿：`/loop` → `interactive_shell` monitor，cloud agent → `isolation: "worktree"`，`create-skill` → `skill-creator`，其余按 Claude Code adapter 的惯例写一行 `Skipped in Pi: <step>. <reason>.` 然后继续。

## 跟上游同步

```text
/skill:pstack-sync
```

1. 拉取 `cursor/plugins/pstack`（或 `--source <本地路径>`），与 `upstream/` 对比，产出报告 `tmp/sync/report.md`：版本跳跃、变更文件、每个文件用到的 Cursor 名字增减。
2. 每项变更归为 **accept**（纯内容）/ **adapter**（出现没有映射的 Cursor 名字）/ **transform**（触及核心文件）/ **decision**（新增或删除 skill、删除文件、LICENSE 变化）。
3. 展示范围与 `--apply` 将做的事，逐条征求 `decision` 的结论，等你确认。
4. 确认后：更新 `upstream/`、重新 build、刷新基线、跑测试、追加 `SYNC-LOG.md` 与 `CHANGELOG.md`。不 commit、不 push，留给你 review。

无变更时只回答"已是最新"，不写任何文件。纯脚本用法：`node scripts/sync.mjs --report` / `--apply tmp/sync/report.json --resolve <path>=accept|skip`。

## 开发与验证

```bash
npm install                 # 仅 devDependencies：typescript、@types/node
npm run check               # build --check（产物未过期 + adapter 全覆盖）+ 全部测试，离线
npm run typecheck           # 扩展用 pi 的真实类型检查
node scripts/build.mjs      # 上游或模板改动后重新生成 skills/ 与 agents/
```

`npm run check` 在干净 clone 上不需要网络。扩展的运行时行为已在隔离的 Pi agent 目录中验证：`/agents` 出现包内 agents、`pstack_status`、跨 `/reload` 的 sticky mode、`/poteto-mode` 别名，以及一次真实的 bug 修复运行——通过 `poteto-agent` 委托、使用角色表里的模型，并按 adapter 的回退链逐个降级。

## 与社区版本的关系

- [`backnotprop/pstack`](https://github.com/backnotprop/pstack)：与上游同步的 harness 中立化 mirror，但把 Pi 当作"没有子代理工具"的降级路径，模型 slug 仍是 Cursor 的。
- [`marcelormendes/poteto-pi`](https://github.com/marcelormendes/poteto-pi)：证明了这个形态（package + 角色 agents）可行，但冻结在 2026-09，缺 16 个 skill，模型硬编码为作者的。

本包不手改上游 skill，所以上游每出一版只需看一份报告、通常补 0–3 行映射。

## 排除项

`automations/`（Cursor Automations 专用）、`assets/`、`.cursor-plugin/` 不进入 vendored 树。`statechart` 保留（它不是 Cursor 专有）。
