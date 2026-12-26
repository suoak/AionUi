## Live Delivery & PR Tracker (as of 2026-12-26)

> 本节为 2026-12-26（台北）的实时交付快照，用于后续推进的依据；下方正文保留 2026-12-25 的设计稿原文，其中「#339 仍 OPEN」「尚未发布」等基线描述以本节为准。

### 已合入 `suoak/AionCore` `main`

| PR                                                 | 内容                            | 状态                                                                                           |
| -------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------- |
| [#339](https://github.com/suoak/AionCore/pull/339) | `chore(main): release 0.6.2`    | 已合入；标签 `v0.6.2` 的发布构建 6 个平台已完成 5 个，最后一个 `aarch64-apple-darwin` 仍在排队 |
| [#341](https://github.com/suoak/AionCore/pull/341) | PR-C1：按模型窗口自动压缩上下文 | 已合入（`53065821`）                                                                           |
| [#343](https://github.com/suoak/AionCore/pull/343) | `aionrs` 上下文用量持久化       | 已合入（`e5eb96bb`）                                                                           |

### 待合入：`suoak/AionCore`（代码与测试通过，等待 macOS CI 完成后按序合入）

| PR                                                 | 内容                                                        | 当前 CI                                       |
| -------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------- |
| [#340](https://github.com/suoak/AionCore/pull/340) | Batch 1 PR-1：发布锁与数据库迁移 `089`                      | `presentation-contract (macos-latest)` 排队中 |
| [#342](https://github.com/suoak/AionCore/pull/342) | Batch 3 PR-7：任务工作台结果摘要、`decision_gate`、纠偏能力 | macOS `presentation-contract` 被取消，待重跑  |
| [#344](https://github.com/suoak/AionCore/pull/344) | Batch 4 PR-9：按需创建 worktree 与轻量非 git 执行           | macOS `presentation-contract` 被取消，待重跑  |
| [#345](https://github.com/suoak/AionCore/pull/345) | Batch 4 PR-10：仅复制的对外回复草稿                         | macOS `presentation-contract` 被取消，待重跑  |

### 待合入：`suoak/AionUi`（等待 CI 完成后按序合入）

| PR                                               | 内容                                                       | 当前 CI                                                                                                                                                        |
| ------------------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#350](https://github.com/suoak/AionUi/pull/350) | Batch 1：发布锁 UI                                         | `Build Test (macos-arm64)` 被取消；`Build Test (linux-x64)` 失败，原因为下载 Lark CLI 资源时返回 503（环境抖动），待重跑                                       |
| [#351](https://github.com/suoak/AionUi/pull/351) | PR-P1：启动首屏优化                                        | macOS 单元测试与 `Build Test (macos-arm64)` 排队中                                                                                                             |
| [#352](https://github.com/suoak/AionUi/pull/352) | Batch 3 PR-8：任务工作台结果、`decision_gate`、纠偏提示 UI | macOS 单元测试与构建被取消，待重跑                                                                                                                             |
| [#353](https://github.com/suoak/AionUi/pull/353) | PR-P2：渲染端 `vendor` 拆包，预加载 JS 减少 41.6%          | macOS 单元测试排队中                                                                                                                                           |
| [#354](https://github.com/suoak/AionUi/pull/354) | Batch 4：按需 worktree UI                                  | macOS 单元测试与构建被取消，待重跑                                                                                                                             |
| [#355](https://github.com/suoak/AionUi/pull/355) | Batch 4：仅复制回复草稿 UI                                 | macOS 单元测试被取消；`Build Test (windows-x64)` 的打包 E2E `m3-strict-planning-release-gate` 失败（此前判断为偶发的旧 Core `automatic-plan` 500），待重跑确认 |

### `#340` 合入后的下一步

1. Batch 1 PR-2（AionCore）：自然语言目标 → 经校验的步骤 DAG，迁移 `090`。
2. Batch 1 PR-3（AionUi）：编排方案确认卡。
3. Batch 2 PR-4 / PR-5 / PR-6：自动派发、决策门、编排运行视图。
4. Batch 4 PR-11 / PR-12：富卡片与下一步建议、收尾。

---

# WorkMate：引入 Zeno 工作台/安全机制 + Orca 自然语言编排与自动编排 —— 净室架构与分 PR 方案

> 状态：**设计稿，未写代码**（2026-12-25 台北）。
> 需求来源：用户「是否可以将 [ethanlee66/Zeno](https://github.com/ethanlee66/Zeno) 引入到 workmate 中」「学习 orca 的自然语言编排，自动编排」。
> 基线：AionCore `origin/main` = `cd3fc34e`（#338，迁移最新 `088_ai_provider_account_policies.sql`）；AionUi `origin/main` = `e27bdb984`（#349）。AionCore #339（`chore(main): release 0.6.2`）仍 OPEN，`Security Audit` 失败（serde_json 漏洞），`v0.6.2` 与 AionUi `v3.0.0-beta.2` 尚未发布。**本方案的所有 PR 都排在 v0.6.2 / beta.2 发布之后。**
> 上游方案：`planB-unified-task-flow.md`（统一任务流程 C1–C9 / U1–U9）、`ui-overhaul-plan.md`（V 线、`AppPageShell` / `SettingsPageHeader`）、`ai-provider-accounts-plan.md`（Orca 式账号，#333/#334/#337/#346/#347）。本方案只在它们之上叠加，不推翻已交付的任务流程、团队模式与账号体系。

---

## 0. 一句话结论

- **Zeno（Apache-2.0）**：借它的五个交互/安全机制——按 Agent 状态分组的「待办即工作台」、会话内按需拉出隔离 worktree、紧凑执行轨迹 + 运行中纠偏、结果面板 + 语气草稿 + 发布锁、会话内富交互卡片。**不引入**它的 `todos/*.md` 文件存储、采集器、`pi-worker` 与独立会话栈；全部落到 AionCore 现有 SQLite（`task_sessions`、`task_runs`、`task_trace_events`、`task_worktrees`、`conversation_inputs`、`approval_requests`、`team_tasks`、`mailbox`）。
- **Orca（GitHub 当前标注 MIT；沿用既有净室约定，只看公开文档与技能说明，不读源码）**：它的「自然语言编排」本质是 **一个协调者 Agent 读懂用户的一句话目标 → 拆成带依赖的任务 DAG → 给每个任务派一个 worker（各自 worktree，可指定 agent/model/effort）→ worker 以 `worker_done` 回报、用 `ask` 提问 → 协调者被唤醒后推进下一波并行任务 → 需要人拍板时用 decision gate 阻塞 → 汇总回报**。WorkMate 已有几乎全部底座：团队 Leader（`route_only` 只路由）、`team_tasks.blocked_by/blocks` DAG、`mailbox` + 唤醒、`delegations`、单槽任务 worktree、`approval_requests` 绑定审批。缺的是：**从自然语言生成 DAG 的规划步骤、用户确认后的自动派发、按依赖自动推进下一波、决策门、动态重规划**。
- **Batch 1（v0.6.2 / beta.2 之后最先做的 3 个 PR）**：
  1. **Core**：发布锁（Release Lock）——Agent 发起的 `git push` / 合并 / 发布 / 外发消息默认拦截，只有用户本人消息明确点名且经审批才放行。
  2. **Core**：自然语言编排「规划」——一句话目标 → 规划隔离运行 → 结构化 DAG 草案（步骤、依赖、建议智能体、是否需要 worktree、决策门）存为任务的 plan 产物，等待确认，不启动任何 worker。
  3. **AionUi**：任务详情里的「编排方案」确认卡 + 发布锁审批卡（接 1、2 的真实接口）。
     随后 Batch 2 让确认后的方案**自动派发并按依赖推进**（真正的自动编排），Batch 3 做 Zeno 式执行工作台（状态分组、紧凑轨迹、纠偏、结果面板），Batch 4 做按需 worktree、语气草稿、下一步建议与富卡片。

---

## 1. 净室与硬约束

1. **净室**：只依据 Zeno 的公开文档（`README`、`SECURITY.md`、`docs/feature-map.md`、`docs/coding-loop.md`、`docs/task-sessions.md`、`docs/design/unified-agent-sessions.md`、`docs/design/reply-voice.md`）和 Orca 的公开文档（orca.dev `/docs/cli/orchestration`、`/docs/cli/skills`、`/docs/bots`、`/docs/recipes/parallel-agents`、README 功能说明、公开的 orchestration 技能发现说明）理解**产品行为**；不复制任何代码、提示词原文、组件名或视觉。命名、数据结构、界面全部按 WorkMate 自身模型。
2. **不引入第二套存储**：不引入 `todos/*.md`、`inbox/`、`memory/` 文件库，不引入 Zeno 的采集器与 runner 插件体系。新增数据只用 AionCore SQLite 迁移（下一个编号 `089` 起），只加表/加列、可空或有默认值。
3. **端到端真实**：每个按钮接到真实 Core 接口；没有后端能力时不显示入口；不放示例数据、不做占位页。
4. **统一企业风 UI**：沿用 classic-light / classic-dark 默认主题与 `AppPageShell` / `SettingsPageHeader` 页头节奏；任务详情沿用现有四页签（概览 / 对话 / 评审 / 动态）；窄窗口可用（右侧面板在窄窗变抽屉或页签）。
5. **不新增 HTTP 授权管理路由**：审批一律复用现有 `/api/approval-requests*`、`/api/task-sessions/{id}/approvals*`、`/api/conversations/{id}/approvals/check` 与会话权限确认通道；发布锁的「放行」也走这些既有审批决定接口。
6. **不扩展 `background-services/status`**。
7. **不从路径字符串构造 Host 目录 `File`**：worktree / 产物路径一律经 Core 现有 worktree、项目文件与预览接口取得，UI 不自行拼路径打开文件。
8. **安全不变量沿用 Plan B §5**：E12 `check_launch` 治理、no-YOLO（worker 用助手自己的权限模式，请求不能带权限覆盖）、完成只经评审、远程批准绑定摘要 + 一次性 + 有效期 + 可信身份、Issue/定时来源不自动合入、凭证不进 Core。
9. **i18n**：13 个 locale（zh-CN、zh-TW、en-US、ja-JP、ko-KR、de-DE、fr-FR、es-ES、pt-BR、ru-RU、uk-UA、tr-TR、fa-IR）同步；`bun run i18n:types`、`node scripts/check-i18n.js` 通过；fa-IR 检查 RTL。

---

## 2. 调研结论

### 2.1 Orca：自然语言编排与自动编排（公开文档要点）

| 维度            | Orca 的做法（行为层面）                                                                                                                                                                                                                                                                                                                                                    | 对 WorkMate 的含义                                                                                                                                                                                                     |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 入口            | README：「把一个大任务交给一个 Agent，它拆分工作，在各自工作区启动 worker Agent，并把结果带回来」。技能说明：用户调用 `/orchestration`、要求 Orca worker / 监督，或要求把改动**拆分、并行、扇出**到多个 Agent / worktree / 分支时启用；「让 Codex 评审这个并回报」这类**点名另一个 Agent** 也算。用户没要求时，本工作区内的搜索、阅读、调研仍由该 Agent 自己的子代理完成。 | 编排是**显式意图**：输入框提供「编排」动作（或用户话里明确要求拆分/并行/交给团队），普通提问不自动扇出，避免成本失控。                                                                                                 |
| 自然语言 → 计划 | 用户用自然语言写目标（objective / spec）；协调者 Agent 负责理解并拆分。旧版曾有一条命令式自动 fan-out（`orchestration run --spec … --max-concurrent`），当前文档标明已退役，改为「协调者建 Run → 建任务 → 启动 worker」的受监督循环。                                                                                                                                      | 拆分交给模型，但**计划必须结构化落库并经校验**，不能只存在对话文本里；并发上限由系统控制。                                                                                                                             |
| 核心对象        | **Run**（持久命名空间 + 协调者收件箱，本身不调度）；**Task**（spec、依赖、状态 `pending/ready/dispatched/completed/failed/blocked`）；**Dispatch**（一次派发尝试，`worker_done` 的归属依据）；**Message**（`status/dispatch/worker_done/escalation/question/heartbeat`）；**Decision gate**（协调者提出、阻塞任务直到有结论的问题）。                                      | WorkMate 对应：团队（`teams`，可挂 `work_item_id`）≈ Run；`team_tasks`（含 `blocked_by`/`blocks`）≈ Task；团队成员槽位的一次运行 ≈ Dispatch；`mailbox` ≈ Message；`approval_requests` ≈ Decision gate（需扩展 kind）。 |
| 自动路由        | `worker-start` 可为每个 worker 选 agent，并可为部分 agent 指定 model / effort；worker 可在当前 worktree 或新建子 worktree 中运行；可放到配对的其他机器（联邦 worker）。                                                                                                                                                                                                    | 规划时为每步给出**建议智能体**，从用户有 E12 权限、预检可用的助手目录中选；模型沿用助手/账号体系（#333/#334/#337），不另造路由。远程机器放置不在本期（E14 phase 2）。                                                  |
| 依赖与并行      | 依赖只用于真实先后关系；推荐**并行波次**而非超过 3–4 层的串行链；任务完成后自动提升其下游为 ready，再派下一波。                                                                                                                                                                                                                                                            | Core 调度器按 `blocked_by` 计算 ready 集合，按并发上限（复用任务并发设置，默认 2，上限 8）派发。                                                                                                                       |
| 完成与唤醒      | worker 必须恰好回报一次 `worker_done`，带 `succeeded/failed` 与 task/dispatch id；协调者派出后结束回合，worker 回报、提问或停止时由 Orca **唤醒**协调者；worker 未回报就退出 → 该次派发失败，任务回到 ready 或触发熔断。                                                                                                                                                   | 复用团队 mailbox + Leader 唤醒（#335 限制唤醒扇入、#338 压缩与延后通知）；worker 异常退出由现有崩溃检测转成失败并进入「需要你」。                                                                                      |
| 提问            | worker 用 `ask`（可带选项）向协调者提问；权限提示停下时升级给人，只有人能允许（可配置允许协调者代批，用户仍可见，先答者生效）。                                                                                                                                                                                                                                            | worker 提问 → 协调者回答或升级为「需要你」；工具权限仍走现有权限卡，协调者**不能**替用户批准。                                                                                                                         |
| 人在回路        | Decision gate：协调者建 DAG 时在阶段之间插入，阻塞任务直到记录结论；第一次结论保留，重复相同结论幂等，不同结论冲突。                                                                                                                                                                                                                                                       | 用 `approval_requests` 新增 `gate` 类型，绑定计划版本摘要；桌面/配对设备/已绑定 IM 身份按 C9 规则决定。                                                                                                                |
| 动态调整        | 失败可 `--retry-of` 重试（默认复用失败 worker 的工作区）；已完成 worker 可接后续任务；进度可用不唤醒的 task note 更新。                                                                                                                                                                                                                                                    | 重规划 = 生成新版本计划，只改**未开始**的步骤；运行中的步骤不被静默取消；重试复用原 worktree。                                                                                                                         |
| 并行对比        | 「同一提示、三个 worktree、三个 Agent，比较 diff 选赢家」是 Orca 的招牌用法。                                                                                                                                                                                                                                                                                              | WorkMate 已有多槽 Fanout，可在编排步骤里作为一种步骤类型（后续）。                                                                                                                                                     |

### 2.2 Zeno：工作台与安全机制（公开文档要点）

| 机制                           | Zeno 的做法（行为层面）                                                                                                                                                                                                                                                                                                                                                                                                               | WorkMate 落点                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 按 Agent 状态分组的工作台      | 待办按「轮到你」（自动交付待确认 + 处理完/失败待你看）、「Zeno 处理中」（running）、「待办」三层；看过仍保留在「轮到你」，直到完成、延后、继续追问或移回待办。打开任一条即是工作台：来源消息上下文、附件缩略图与分类文件卡、内联预览。                                                                                                                                                                                                | 任务看板已有 Core 派生 `lane`：`needs_you / in_progress / todo / done`，且 UI 已按「需要你」优先排序。补：`needs_you` 内按原因细分（评审、计划待批、失败、决策门、发布锁），并让「已查看」不等于「已处理」。来源上下文复用任务 `source`/`external_ref`、评论与附件。                                                                                                           |
| 无模式调研 + 按需隔离 worktree | 会话默认只读直通登记仓库，零 Git 开销；需要改代码时 Agent 在**同一回合**调用准备 worktree 的工具，拉出隔离分支改代码、跑测试。关键约束：CLI 原生续接按首轮 `cwd` 索引，所以**会话 cwd 固定**，worktree 作为额外授权目录挂载并单独记录路径；同一会话同一仓库重复请求幂等返回。                                                                                                                                                         | WorkMate 任务开始时若有 `repo_path` 就建单槽 Fanout worktree，并把会话工作区设为该 worktree（`worktree_binding` 在创建时绑定）。普通会话可选 worktree。新增「会话内按需 worktree」需要：会话 cwd 不变、把新 worktree 路径交给 Agent、记录到 `task_worktrees`（`conversation_id` 已有列）、评审/采纳复用现有 diff 与 adopt。各后端能否在运行中追加可写目录需逐个实测（见 §8）。 |
| 紧凑执行轨迹 + 实时纠偏        | 推理、读写文件、命令、worktree 动作按时间排成单行可展开轨迹；运行中回车 = 排队追问（回合结束后续跑），⌘/Ctrl+回车 = 打断并立即纠偏；不支持实时插话的后端退化为排队。停下后给出最可能的下一句（可点发送或先改）。                                                                                                                                                                                                                      | 已有 `conversation_inputs`（`followup/steer/inject`）与输入框「排队 / 立即插话」；会话轨迹投影 `/api/conversations/{id}/trajectory` 与任务运行轨迹 `/api/task-sessions/{id}/runs/{run_id}/trace`。注意 Core 注释：会话层目前并未对所有后端真正路由 Steer（只有部分后端支持运行中输入），所以「立即插话」要按能力显示，不支持时明确提示并改为「打断后发送」。                   |
| 结果面板 + 语气草稿 + 发布锁   | 回合结束后交付物与回复草稿集中在右上角可折叠「结果」面板；有新内容时按钮亮点；草稿按主人在同一工作区、同一渠道真实发出的消息改写语气，并注明语气来源；确认后一键复制并标记完成。**发布锁**：回复「好的/继续」只授权改代码与跑测试，`git push` 保持锁定，除非用户明确点名合并、推送或发布；对外发消息、PR、改已有笔记都要明确批准。SECURITY：控制台里批准一项只授权本地/只读准备，外部动作还需再次明确确认；外部内容按不可信数据处理。 | 结果面板：聚合任务 `delivery_json`、运行评审文件（`review/files`）、`task_artifacts`、Issue 评论草稿（`issue-comment/draft`）。语气草稿：先做「基于任务结果 + 用户在 WorkMate 内自己写过的评论/消息」的草稿，样本不足时标注「未按语气改写」；**只拟稿不发送**。发布锁：见 §4.3。                                                                                               |
| 会话内富交互卡片               | 结构化选择卡；Agent 展示的 HTML 在沙箱 iframe 中运行、不能联网、读不到控制台，带回复标记的选项只填入输入框不发送；外发草稿审阅卡（批准/编辑/丢弃）；工具权限审批卡；任务会话提案审批卡；子 Agent 并行进度与回报。                                                                                                                                                                                                                     | 已有 `MessageQuestion`（单选/多选/其他）、ACP 权限卡、`PermissionRequestPanel`、`RemoteApprovalCard`、委派记录、团队韧性提示卡（#345/#349）。HTML 预览已有沙箱渲染器。补：草稿审阅卡、会话内沙箱 HTML 结果卡、编排方案卡、决策门卡、发布锁卡，统一使用权限卡的卡片外观。                                                                                                       |

### 2.3 WorkMate 现状（代码依据）

**AionCore `origin/main` `cd3fc34e`**

- 任务：`task_sessions`（`072` 看板列；`082_task_flow` 增加 `assistant_id, prompt_json, repo_path, base_ref, plan_first, source, source_ref, delivery_json, queued_at, fanout_group_id`）；路由 `/api/task-sessions`、`/board`、`/{id}/start`、`/follow-up`、`/deliver`（`pr|update_pr`）、`/review`、`/automatic-plan`、`/planning-isolation`、`/artifacts`、`/approvals`、`/approval-requests`、`/runs/{run_id}/trace|replay|review|review/files|verification`、`/issue-comment/draft`、`/issue-comment`。
- 派生 lane：`TaskLane { Todo, InProgress, NeedsYou, Done, Cancelled }`；`TaskNeedsYouReason { PlanApproval, ToolPermission, Review, Failed, MergeConflict, Input }`。
- 运行与轨迹：`task_runs`（`planning|execution`）、`task_trace_events`、`task_checkpoints`、`task_evidence`、`task_artifacts`（`plan|goal`，带版本与 hash）、`task_approvals`。
- 审批：`084_approval_requests`，`kind IN ('plan','goal','adopt')`，状态 `pending/approved/rejected/expired/invalidated`，同一任务同一类型只允许一个 pending；`remote_approvers`、`remote_approval_settings`；路由 `/api/approval-requests`、`/{id}`、`/{id}/decision`。
- worktree：`fanout_groups`（可带 `task_session_id`）、`task_worktrees`（可带 `task_session_id`、`conversation_id`）；`/api/fanout-groups*`、`/api/worktrees*`；会话创建时经 `worktree_binding` 绑定。
- 运行中输入：`048_conversation_inputs`，`mode IN ('followup','steer','inject')`；`GET/POST /api/conversations/{id}/inputs`、`DELETE …/inputs/{inputId}`、`POST /api/conversations/{id}/cancel`；能力位 `followup/steer/inject`。
- 委派：`083_delegations`（`delegations`、`delegation_grants`），深度 1、并发上限、冷启动、`LaunchSurface::Delegation`。
- 团队 / Squad：`teams`（`squad_template_id`、`work_item_id`）、`team_tasks`（`blocked_by`、`blocks`、`owner`、状态 `pending/in_progress/completed/deleted`）、`mailbox`；Leader 模式 `route_only | route_and_work`，`route_only` 只保留 `team_send_message, team_task_update, team_task_list, team_describe_assistant`；团队 MCP 工具含 `team_task_create`、`team_spawn_agent`、`team_list_assistants`、`team_send_message`、`team_read_messages`、`team_interrupt_agent` 等；`/api/teams/{id}/tasks|mailbox|activity|run-state|squad-run`、`/agents/{slot}/interrupt`；`squad_blueprints.rs` 内置 4 个企业蓝图（feature-delivery、code-review、incident-triage、release-readiness），带角色与起始任务 DAG；#335/#336/#338 已加强 Leader 唤醒扇入、邮箱延后、MaxTokens 续跑与韧性通知。
- 工作流：`assistant_agent_center.workflow_definition`（`058`）、`agent_workflow_runs`（`059`），路由 `/api/agent-center/agents/{id}/workflow-runs`、`/api/agent-center/workflow-runs/{id}[/advance|/approval|/cancel|/retry]`。UI 已把工作流节点收进「高级」。
- 交付与外发：`/api/scm-deliveries/pull-request` 仅用户身份可用，注释明确「不在 agent-token 白名单，Agent 不能通过 WorkMate 开 PR」；但 Agent 仍可在自己的 shell 里直接执行 `git push` / `gh`，这正是发布锁要补的口子。Issue 评论已是「草稿 + `confirm: true` 才发」。
- 权限通道：ACP `PermissionRouter` 把权限请求交给用户；Antigravity 通过 PreToolUse hook 回调本机进程，按会话令牌校验。
- 治理：`080_roles_policies`（`user_roles`、`agent_run_permissions`、`policies`，含 `no_yolo`）。
- 迁移：最新 `088`，本方案从 `089` 起。

**AionUi `origin/main` `e27bdb984`**

- 任务：`pages/tasks/TasksBoardPage.tsx`（`SettingsPageHeader`）、`laneModel.ts`（四 lane，「需要你」排第一）、`TaskBoardDetailDrawer.tsx`（概览 / 对话 / 评审 / 动态）、`TaskReviewTab`、`TaskBoardWorktreePanel`、`RemoteApprovalCard`、`NewTaskDialog`、`SquadRunStatus`。
- 会话：`Messages/MessageQuestion.tsx`、`acp/MessageAcpPermission.tsx`、`components/MessagePermission/PermissionRequestPanel.tsx`、`components/Trajectory/*`、`PlanBar/*`、`fanout/*`、`Preview`（HTML 沙箱渲染）。
- 输入框：`components/composer/ComposerSendControl.tsx` 运行中显示「排队」「立即插话」（不支持时禁用并提示）。
- 团队：`pages/team/TeamPage.tsx`、`activity/*`、`resilience/*`（#345/#349 韧性通知）。
- 页面骨架：`components/layout/AppPageShell`、`pages/settings/components/SettingsPageHeader.tsx`；默认主题 classic-light / classic-dark。
- 首页：`guid/components/GuidWorktreeToggle.tsx`（新会话可选 worktree 模式与基础分支）。

---

## 3. 目标架构

### 3.1 总体

```
用户一句话目标 ──► [编排] ──► 规划运行（planning isolation，只读）
                                   │ 结构化 DAG 草案（校验：无环、依赖存在、智能体可用且有权限、步数上限）
                                   ▼
                         任务 plan 产物 vN + 审批请求(kind=plan)
                                   │ 用户确认 / 修改后确认 / 打回
                                   ▼
              编排实例 = 任务(task_session) + 团队(teams.work_item_id) + team_tasks(DAG)
                                   │
        ┌──────────────┬───────────┴───────────┬──────────────┐
     步骤 A(ready)   步骤 B(ready)        步骤 C(blocked_by A,B)   决策门(approval_requests kind=gate)
        │ worktree      │ worktree               │ 等 A、B 完成
        ▼               ▼                        ▼
     worker 会话     worker 会话  ──mailbox/worker 结果──► Leader(route_only) 汇总 / 重规划建议
        │               │
        └──── 发布锁：push / 合并 / 发布 / 外发 → 拦截 → 需要你 ────┘
                                   ▼
                    结果面板（产物、diff、草稿）→ 评审 → 采纳 / 开 PR（用户动作）
```

### 3.2 数据模型（只加，不改语义）

| 迁移                             | 内容                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 说明                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `089_release_lock.sql`           | 新表 `release_lock_events`：`id, user_id, conversation_id, task_session_id?, team_id?, backend, action_kind(push\|merge\|publish\|outbound_message\|pr_create\|deploy), command_digest, matched_rule, decision(blocked\|allowed_by_user\|allowed_by_explicit_request\|denied), approval_request_id?, user_message_id?, created_at, decided_at?`。`policies` 新增键 `release_lock`（默认开启，企业策略可禁止关闭）；`approval_requests.kind` 增加 `release`，新增可空列 `subject_digest`。                                                                                                                                                                                                                    | 只记录摘要，不存完整命令中的密钥（写入前走现有脱敏）。                                 |
| `090_orchestration_plans.sql`    | `task_artifacts.kind` 扩展允许 `orchestration_plan`（SQLite 需重建表，做法同 `086`）；新表 `orchestration_runs`：`id, user_id, task_session_id, team_id?, plan_artifact_id, plan_version, status(draft\|awaiting_approval\|running\|waiting_gate\|replanning\|completed\|failed\|cancelled), max_parallel, created_at, updated_at`；新表 `orchestration_steps`：`id, run_id, step_key, team_task_id?, title, spec, depends_on(json), assistant_id?, workspace(read_only\|worktree\|shared), step_kind(work\|review\|gate\|synthesize), status(pending\|ready\|dispatched\|running\|completed\|failed\|blocked\|skipped), attempt, conversation_id?, worktree_id?, result_summary?, created_at, updated_at`。 | 编排实例挂在一个任务上，步骤与 `team_tasks` 一一对应，团队视图、活动流、邮箱全部复用。 |
| `091_approval_request_gate.sql`  | `approval_requests.kind` 再扩展 `gate`；新增可空列 `orchestration_step_id`。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 决策门与发布锁放行复用绑定摘要、一次性、有效期、远程批准规则。                         |
| `092_conversation_worktrees.sql` | `task_worktrees` 新增可空列 `origin(start\|on_demand)`、`requested_by(user\|agent)`；`conversations` 不改（绑定信息仍在 `extra`，只由服务端写）。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 按需 worktree 与启动时 worktree 共用清单、diff、清理。                                 |
| `093_reply_drafts.sql`           | 复用 `task_sessions.delivery_json` 存 `reply_draft{body, voice_source, edited, copied_at}`，**可不需要迁移**；若需要索引再加。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 草稿不外发。                                                                           |

所有新列可空或有默认值；旧 UI 对新 Core 忽略新字段；新 UI 对旧 Core 在 404/405 时隐藏入口（沿用 `isBoardApiUnavailable` 模式）。

### 3.3 自然语言编排（规划）

1. **入口**：新建任务框与会话输入框增加「编排」动作；用户也可以在话里写「拆成几步并行」「交给团队」。Core 不靠关键词猜测来自动扇出：只有显式动作或用户确认后才进入编排。
2. **规划运行**：复用「先计划」的规划隔离（`planning-isolation`，`PlanningIsolationLevel`）启动一次只读规划回合，输入包括：目标原文、项目/仓库、用户可用助手目录（经 E12 过滤，附预检状态）、可用的 Squad 蓝图（作为参考模板，不强制）、并发上限。
3. **结构化输出**：规划结果必须是 JSON 计划：`objective, steps[{key, title, spec, depends_on[], assistant_hint, workspace, kind, acceptance[]}], gates[{after_step, question, options[]}], max_parallel, risks[]`。Core 校验：
   - 步骤数 1–12，依赖存在且无环，依赖链深度 ≤ 4（更深时提示合并步骤）；
   - `assistant_hint` 必须解析到用户可用且有运行权限的助手，否则标为「需选择」；
   - `workspace=worktree` 只在任务有 `repo_path` 且仓库有效时允许；
   - 计划中出现的外发/推送/发布动作只能作为**决策门之后的用户动作**，不能成为自动步骤。
     校验失败：把错误反馈给规划回合修订一次；仍失败则计划标为无效并进入「需要你」，不启动任何步骤。
4. **落库与确认**：计划存为 `task_artifacts(kind=orchestration_plan, version)`，创建 `approval_requests(kind=plan)` 绑定 `artifact_hash`。用户可在确认卡上改步骤标题、说明、负责人、依赖、并发数；任何修改生成新版本并使旧审批失效（沿用 `TaskApprovalInvalidation`）。
5. **蓝图复用**：若目标明显匹配某个企业蓝图（如「做一次发布前检查」→ release-readiness），规划器可以把蓝图的角色与起始 DAG 作为草案基础，再按目标改写。

### 3.4 自动编排（确认后执行）

1. 确认后创建 `orchestration_runs`，按需创建团队（Leader = 规划所用助手或用户指定，`route_only`），把步骤写入 `team_tasks`（`blocked_by` = 依赖），写入 `orchestration_steps`。
2. **调度器**（Core 内部循环，事件驱动）：
   - 计算 ready 步骤（依赖全部 completed，且没有未决决策门）；
   - 在 `max_parallel` 与全局任务并发上限内派发：为 `workspace=worktree` 的步骤建独立 worktree（分支 `workmate/orch-<run>-<step>`，基于任务基础提交），启动该步骤助手的会话，经 `check_launch`（新增 `LaunchSurface::Orchestration`，写审计）；
   - 步骤提示词 = 步骤 spec + 上游步骤结果摘要 + 验收标准 + 固定安全规则（不得推送/合并/发布/外发）。上游结果按不可信内容包裹。
3. **完成回报**：步骤会话回合结束 → Core 记录结果摘要（会话最后一条消息 + diff 统计 + 验证结果），标记 completed/failed；下游自动提升。Leader 在需要汇总或出现失败时被唤醒（沿用 #335 扇入上限与 #338 延后通知）。
4. **失败处理**：失败步骤 → 自动重试一次（复用同一 worktree）→ 仍失败则步骤 `blocked`，编排进入「需要你」，给出「重试 / 换智能体 / 跳过 / 重新规划」。同一失败连续出现两次即停止自动重试（熔断）。
5. **决策门**：到达 gate 步骤时创建 `approval_requests(kind=gate)`，绑定计划版本与上游结果摘要；决定后把结论写入下一步提示词。
6. **动态重规划**：用户在编排运行中追加要求（排队或纠偏给 Leader），或步骤失败后选择「重新规划」→ Leader 产出新版本计划，只允许改动未开始的步骤；新增/删除/改依赖需用户确认后生效；运行中的步骤不被静默终止。
7. **收口**：所有步骤完成 → 汇总步骤（`synthesize`）生成交付说明 → 任务进入评审（`in_review`，lane `needs_you/review`）。多个 worktree 的结果由用户在评审页逐个查看并选择采纳；**不自动合并**。
8. **重启恢复**：Host 重启后，运行中的编排步骤按现有任务恢复规则置为暂停并进入「需要你」，队列重新派发。

### 3.5 Zeno 式执行工作台

- **状态分组**：任务页保留四 lane，在「需要你」组内按原因显示小标签：计划待批、决策门、发布锁、工具权限、待评审、失败、合并冲突、等待输入。新增 `needs_you_reason` 取值 `decision_gate`、`release_lock`（只扩展枚举，不改 `board_status`）。「查看过」不改变状态。
- **任务即工作台**：任务详情「对话」页签内提供：紧凑执行轨迹（单行、可展开，来自运行轨迹/会话轨迹投影）、排队追问与打断纠偏（复用 `conversation_inputs`）、来源上下文与附件。
- **结果面板**：任务详情头部右侧「结果」按钮，展开右侧面板（窄窗为抽屉）：变更文件与 diff 入口、产出文件、验证结论、交付记录（PR 链接、采纳结果）、回复/评论草稿。没有内容时不显示按钮；有新内容显示提示点；展开状态不被点击外部关闭。
- **发布锁状态**：结果面板与会话顶部显示锁状态（已锁定 / 本次已放行 / 已拒绝），点击查看拦截记录。

### 3.6 富交互卡片（统一外观）

| 卡片             | 来源                                                      | 动作（全部真实接口）                                         |
| ---------------- | --------------------------------------------------------- | ------------------------------------------------------------ |
| 编排方案卡       | plan 产物 + 审批请求                                      | 确认并开始、编辑（生成新版本）、打回并说明                   |
| 决策门卡         | `approval_requests(kind=gate)`                            | 选择选项 / 填写结论、拒绝                                    |
| 发布锁卡         | `release_lock_events` + `approval_requests(kind=release)` | 放行一次、拒绝；显示被拦截动作与摘要                         |
| 草稿审阅卡       | 回复/Issue 评论草稿                                       | 编辑、复制、丢弃；Issue 评论沿用 `confirm: true` 发送        |
| 选择卡           | 已有 `MessageQuestion`                                    | 保持                                                         |
| 沙箱 HTML 结果卡 | Agent 产出的 HTML 文件                                    | 在消息内以沙箱 iframe 展示，禁止联网；其中的选项只填入输入框 |

---

## 4. 安全设计

### 4.1 编排

- 规划运行只读；规划结果是数据，不是指令，校验后才可确认。
- 每个步骤启动都经 `check_launch`；步骤助手使用自身权限模式；`no_yolo`、`force_sandbox`、`banned_backends` 同样适用。
- Leader 保持 `route_only`：只能路由、更新任务、读助手说明，不能自己改代码或批准权限。
- 步骤深度：编排步骤不能再发起编排；步骤内委派仍受深度 1 限制。
- 上游结果、Issue 文本、外部消息进入下游提示词时标记为不可信内容。

### 4.2 审批

- 计划、决策门、发布锁放行都使用 `approval_requests`：绑定摘要、一次性条件更新、有效期、计划新版本即失效、远程批准只认可配对设备与已绑定 IM 身份，全部写 `audit_events`。
- 不新增授权管理路由。

### 4.3 发布锁（Release Lock）

- **范围**：Agent 发起的 `git push`（含 `--force`、推 tag）、`gh pr create/merge`、`git merge` 到受保护分支的推送前置动作、发布命令（如 `npm publish`、`cargo publish`、`gh release create`）、部署命令，以及通过内置技能/MCP/渠道外发消息（飞书 lark 技能、微信文件发送等）。
- **拦截点**（按后端逐一落实，能力不足时如实标注）：
  1. ACP 权限请求：在 `PermissionRouter` 之前增加命令分类；命中即不自动允许，转为发布锁审批。
  2. Antigravity PreToolUse hook：回调中同样分类。
  3. Claude Code：评估其 hooks（PreToolUse）接入方式；Codex：评估其审批请求中是否带命令文本。
  4. 无论后端是否支持逐条拦截，Agent 通过 WorkMate 自身接口交付（`deliver`、`scm-deliveries`）本就只允许用户身份；发布锁补的是 Agent 直接在 shell 里执行的路径。
- **放行规则**：
  - 默认锁定。用户回复「好的」「继续」「OK」不解锁。
  - 只有**用户本人在该会话中发出的消息**明确点名推送/合并/发布/发送（且不是引用的外部内容）时，才允许为该动作创建一次放行审批；企业策略可要求即使点名也必须在审批卡上确认（默认要求确认）。
  - 放行是一次性的，绑定命令摘要与会话；命令变化需重新审批。
  - Issue、定时、编排步骤来源的运行一律需要审批卡确认。
- **可见性**：拦截写入 `release_lock_events` 与审计；任务进入「需要你 / release_lock」；收件箱新增对应项。
- **局限**：无法拦截的后端在设置与会话中明确显示「此后端不支持发布锁拦截」，不假装已锁。

---

## 5. 分 PR 路线（Core 优先 → UI；每个 PR 可独立合并，main 始终可发）

尺寸：S ≤1 人日，M 2–3，L 4–5。UI PR 必须等其依赖的 Core PR 合并并发版（或使用包含该 Core 的预发布）后再联调。

### ★ Batch 1：发布后最先做（3 个 PR）

#### PR-1 · AionCore · `feat(security): add release lock for agent-initiated push, publish and outbound actions`（L）

- **依赖**：v0.6.2 已发布。
- **改动**：
  - 迁移 `crates/aionui-db/migrations/089_release_lock.sql`（`release_lock_events`），`policies` 支持 `release_lock` 键；`aionui-db` 新增仓储。
  - 新模块 `crates/aionui-ai-agent/src/release_lock.rs`：命令/工具分类器（解析 argv 形态，识别 shell 包装、`&&`/`;` 链、`env`/`sudo` 前缀、路径形式的 git）。
  - 接入 `crates/aionui-ai-agent/src/manager/acp/permission_router.rs` 与 `antigravity_hook.rs` 回调；Claude / Codex 接入点在 PR 内实测后接入或标注不支持。
  - 放行审批：`approval_requests.kind` 增加 `release`（放在 `089_release_lock.sql` 内一并重建 `approval_requests`，做法同 `086`；PR-5 再追加 `gate`）；决定走现有 `POST /api/approval-requests/{id}/decision`，不新增授权路由。
  - 读取接口：在任务详情/会话已有响应中附带 `release_lock` 摘要与最近事件（扩展现有 GET，不新增授权路由）。
  - lane：`needs_you_reason` 增加 `release_lock`。
- **用户可见结果**：Core 层 Agent 的推送/发布/外发默认被拦下并留下记录；用户确认后只放行这一次。
- **测试**：分类器单测（常见写法、绕过写法、误伤如 `git push --dry-run` 的处理策略）；「继续」不解锁；点名后仍需确认；一次性与摘要不符拒绝；Issue/定时来源必须确认；审计记录；迁移在旧库上可执行；三平台 CI。

#### PR-2 · AionCore · `feat(orchestration): plan a natural-language goal into a validated step DAG`（L）

- **依赖**：v0.6.2；与 PR-1 可并行开发，迁移编号按合并顺序顺延。
- **改动**：
  - 迁移：`task_artifacts.kind` 增加 `orchestration_plan`；`orchestration_runs`、`orchestration_steps`（先建表，执行逻辑在 Batch 2）。
  - 新模块 `crates/aionui-conversation/src/orchestration/{mod,plan_schema,validate,planner}.rs`。
  - 路由（任务域内）：`POST /api/task-sessions/{id}/orchestration/plan`（启动规划，幂等）、`GET /api/task-sessions/{id}/orchestration`（计划各版本、校验结果、状态）；也允许 `POST /api/task-sessions` 带 `orchestration: true` 创建任务并立即规划。
  - 规划隔离复用 `board/plan_first.rs` 的隔离启动；助手目录复用团队 `TeamAssistantCatalog` 并按 E12 过滤；蓝图参考复用 `squad_blueprints`。
  - 审批：计划确认复用 `approval_requests(kind=plan)`，绑定 `artifact_hash`。
- **用户可见结果**：对一个任务说一句目标，Core 产出可审阅的分步方案（步骤、依赖、建议智能体、决策门），不会自动开始执行。
- **测试**：schema 校验（环、悬空依赖、超步数、深度、不可用助手、无仓库却要求 worktree、计划内含自动推送）；规划输出非 JSON 时的一次修订与失败路径；版本更新使旧审批失效；治理拒绝有审计；旧任务接口回归。

#### PR-3 · AionUi · `feat(tasks): orchestration plan review card and release lock approval card`（M）

- **依赖**：PR-1、PR-2 已合并并进入可用 Core 版本。
- **改动**：
  - `pages/tasks/NewTaskDialog.tsx`：增加「编排」开关（仅新 Core 显示）。
  - `pages/tasks/TaskBoardDetailDrawer.tsx` 概览页签：`OrchestrationPlanCard.tsx`（新）展示步骤列表与依赖（窄窗纵向列表，宽窗简易分层图）、建议智能体、决策门；按钮「确认并开始」（Batch 2 前显示为「确认方案」，开始按钮在执行接口就绪后出现）、「编辑」、「打回」。
  - `pages/conversation/Messages/components/`：`ReleaseLockCard.tsx`（新），外观沿用 `PermissionRequestPanel`；任务详情与收件箱显示发布锁待处理。
  - `laneModel.ts`：识别 `release_lock` 原因标签。
  - 13 locale。
- **用户可见结果**：用户能看到并修改、确认编排方案；看到被拦截的推送/外发并决定放行或拒绝。
- **测试**：vitest 组件与模型测试；旧 Core 降级隐藏入口；窄窗 720px 与 480px 截图；i18n 校验；真实 Core 联调点击全流程。

### Batch 2：自动派发、依赖推进、决策门、重规划

#### PR-4 · AionCore · `feat(orchestration): dispatch confirmed plans and advance steps by dependency`（L）

- 改动：`orchestration/scheduler.rs`；确认计划后创建团队（`route_only` Leader）与 `team_tasks`；ready 计算；并发上限；步骤 worktree（复用 `aionui-worktree`）；`LaunchSurface::Orchestration`；步骤完成回报与下游提升；失败重试一次与熔断；重启恢复。
- 路由：`POST /api/task-sessions/{id}/orchestration/start`、`POST …/orchestration/steps/{step_id}/retry|skip`、`POST …/orchestration/cancel`；`GET …/orchestration` 返回步骤状态。
- 结果：确认后自动按依赖分波执行，失败进入「需要你」。
- 测试：菱形依赖、并行上限、失败重试与熔断、权限拒绝、重启恢复、取消时停止所有步骤、Windows worktree。

#### PR-5 · AionCore · `feat(orchestration): decision gates and bounded replanning`（M）

- 改动：gate 步骤 → `approval_requests(kind=gate)`；`POST /api/task-sessions/{id}/orchestration/replan`（生成新版本，仅改未开始步骤，需确认）；Leader 汇总唤醒接入。
- 测试：gate 阻塞与放行、重复决定幂等、冲突决定 409、重规划不改运行中步骤、远程批准规则。

#### PR-6 · AionUi · `feat(tasks): orchestration run view with steps, gates and replanning`（L）

- 改动：任务详情新增「编排」区（概览页签内或第五页签，按窄窗改为纵向）：步骤状态、负责智能体、worktree、结果摘要、打开步骤会话；决策门卡；失败步骤操作；重规划对比（新旧版本差异）与确认；团队页活动流链接到编排任务。
- 测试：从一句话到评审的完整流程；窄窗；13 locale；旧 Core 降级。

### Batch 3：Zeno 式执行工作台

#### PR-7 · AionCore · `feat(tasks): needs-you reason detail, results summary and steering capability report`（M）

- 改动：`GET /api/task-sessions/{id}` / board 附带 `results{changed_files, deliverables, verification, delivery, drafts}` 摘要（来自现有评审文件、`delivery_json`、Issue 草稿）；`needs_you_reason` 增加 `decision_gate`；会话能力响应明确区分「运行中排队」「运行中插话」「仅打断后发送」。
- 测试：摘要字段来自真实记录；无内容时为空；能力位与实际派发行为一致。

#### PR-8 · AionUi · `feat(tasks): execution workbench with compact trace, live steering and results panel`（L）

- 改动：任务详情「对话」页签加入紧凑单行轨迹（复用 `Trajectory` 数据，默认折叠）；运行中排队/纠偏控件与任务输入框统一；头部「结果」按钮 + 右侧结果面板（窄窗抽屉）；「需要你」分组内原因标签。
- 测试：轨迹展开/定位；不支持插话的后端显示正确提示；结果面板开关与新内容提示；窄窗；13 locale。

### Batch 4：按需 worktree、语气草稿、下一步建议、富卡片

#### PR-9 · AionCore · `feat(worktree): on-demand isolated worktree for a running conversation`（L）

- 改动：内置运行时工具（经现有运行时工具通道，类似团队工具的 `/api/runtime/team-tools/call` 方式）允许 Agent 为当前会话请求隔离 worktree；会话 cwd 不变；幂等；写入 `task_worktrees`（`092`）；回合结束后接入现有 diff / 评审 / 采纳。
- 测试：同会话重复请求幂等；续接不丢会话（逐后端实测）；路径校验与仓库归属；非 Git 目录返回明确原因；发布锁仍生效。

#### PR-10 · AionCore · `feat(tasks): reply drafts with the user's own tone, never sent automatically`（M）

- 改动：草稿生成（任务结果 + 用户在 WorkMate 内的历史文字作为语气样本，限定同一用户）；样本不足标注未改写；草稿存 `delivery_json.reply_draft`；Issue 评论草稿复用现有接口。
- 测试：不发送；用户编辑后不被覆盖；样本范围不跨用户。

#### PR-11 · AionUi · `feat(conversation): draft review card, sandboxed HTML result card and next-step suggestions`（M）

- 改动：草稿审阅卡（编辑、复制、丢弃；Issue 评论确认发送）；HTML 结果卡（复用沙箱渲染器，禁止联网）；回合结束后的下一步建议（来自 Core 生成，点击填入或发送）。
- 测试：沙箱属性；建议不自动发送；13 locale；窄窗。

#### PR-12 · AionCore + AionUi · 收尾（各 S/M）

- 文档、发布说明、验收清单；清理不再使用的入口；编排与发布锁的审计查询在现有审计视图中展示。

### 专项优化：按模型窗口自动压缩上下文与启动首屏性能（2026-12-26 用户追加）

> 用户明确要求加入改进计划：1）团队 Leader 及会话按不同模型窗口自动压缩上下文；2）解决 WorkMate 打开耗时过长才出现界面的冷启动性能问题。两项优化与主线 Batch 1–4 并行穿插推进，优先落地高收益、零回归的改进。

#### PR-C1 · AionCore · `feat(team): model-aware context window catalog and proactive compaction thresholds`（M）

- **背景**：当前 `proactive_compact.rs` 仅在后端实时上报 `context_window`（`size > 0`）时于 80% 处触发预压缩；Codex 未透传 `modelContextWindow`、`aionrs` 上报 `size = 0`，且第三方/本地模型无窗口回退表，导致它们只能等到 `ContextTooLarge` 硬超限后兜底压缩。
- **改动**：
  - 新增内置模型上下文窗口目录（覆盖 Claude、Codex/OpenAI、`aionrs`、Gemini 及常见第三方/本地模型，支持按模型名前缀/别名匹配与策略覆盖）。
  - Codex 后端透传 `modelContextWindow`；`aionrs` 上报真实模型窗口 `size`；当后端未上报 `size` 时按当前模型名回退查表。
  - 支持按模型窗口档位（小窗口/标准窗口/超大窗口）配置差异化主动预压缩阈值（默认 80%），保留既有防死循环与 60s 冷却保护。
- **测试**：各后端窗口解析单测、未知模型保守降级单测、不同窗口档位阈值触发单测。

#### PR-P1 · AionUi · `perf(startup): unblock first window paint and lazy-load locale bundles`（M）

- **背景**：实测冷启动存在三大根因：1）主进程顶层同步执行 `fixPath()` / Windows `reg.exe` PATH 查询 / `officecli` 全文件 SHA-256 校验；2）`createWindow()` 被串行阻塞在 `aioncore` 全程冷启与 `ensureAdminUser` 之后；3）主进程（5.58 MB）与渲染进程入口（5.67 MB）均静态全量导入全部 13 种语言包，冷启同步解析 JS 超过 16 MB。
- **改动**：
  - 主进程顶层同步 PATH/CLI 校验改为 `handleAppReady` 内异步执行（仍保证在 `aioncore` spawn 前完成环境变量继承）。
  - 桌面模式 `createWindow()` 与 `startBackendOrExit()` 解耦并行，本地轻量配置并行读取；窗口先显示统一经典灰加载态，后端就绪后通过 `window.__backendStartupBridge` 动态同步端口并无缝切入主界面。
  - 主进程与渲染进程 12 个非默认语言包及 Arco 语言包改为按需动态 `import()` 分片，仅保留 `en-US` 同步兜底，首屏按需加载当前激活语言（零 FOUC）。
  - 补充 `[CSBU WorkMate:startup]` 阶段打点日志，便于三平台持续跟踪首屏耗时。
- **后续（PR-P2）**：评估进一步拆分 `vendor-*.js`（4.97 MB）及优化 `AionCore` 启动阶段 SQLite/runtime 初始化耗时。

### 顺序总览

| 顺序 | PR                                            | 仓库     | 批次             |
| ---- | --------------------------------------------- | -------- | ---------------- |
| 0    | 完成 #339 → `v0.6.2` → AionUi `v3.0.0-beta.2` | —        | 前置             |
| 1    | PR-1 发布锁                                   | AionCore | **Batch 1**      |
| 2    | PR-2 自然语言编排规划                         | AionCore | **Batch 1**      |
| 3    | PR-3 编排方案卡 + 发布锁卡                    | AionUi   | **Batch 1**      |
| 4    | PR-4 自动派发与依赖推进                       | AionCore | Batch 2          |
| 5    | PR-5 决策门与重规划                           | AionCore | Batch 2          |
| 6    | PR-6 编排运行视图                             | AionUi   | Batch 2          |
| 7    | PR-7 工作台数据                               | AionCore | Batch 3          |
| 8    | PR-8 执行工作台 UI                            | AionUi   | Batch 3          |
| 9    | PR-9 按需 worktree                            | AionCore | Batch 4          |
| 10   | PR-10 语气草稿                                | AionCore | Batch 4          |
| 11   | PR-11 富卡片与下一步建议                      | AionUi   | Batch 4          |
| 12   | PR-12 收尾                                    | 两者     | Batch 4          |
| P1   | PR-P1 启动首屏性能与多语言按需分片            | AionUi   | 专项优化（优先） |
| C1   | PR-C1 按模型窗口自动压缩上下文                | AionCore | 专项优化（优先） |

---

## 6. 与已交付能力的关系

- 任务流程（C1–C9 / U1–U9）：编排是任务的一种执行方式，任务仍经评审完成；采纳、PR、远程批准沿用。
- 团队模式：编排实例就是一个挂在任务上的团队，Leader 韧性（#335/#336/#338/#345/#349）直接受益。
- 委派：单会话内 `@` 委派保持不变；编排用于需要 DAG、并行与检查点的较大目标。
- Fanout：多方案对比可作为后续的一种步骤类型。
- 账号与额度（#333/#334/#337/#346/#347）：步骤助手沿用当前账号与自动切换策略。

## 7. 风险

| 风险                                       | 缓解                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| 发布锁在部分后端无法逐条拦截               | 逐后端实测；不支持时明确显示，不假装已锁；WorkMate 自身交付接口仍只允许用户 |
| 命令分类被绕过（shell 变形、脚本间接执行） | 解析链式命令与常见包装；对无法判定的可疑命令按需审批；文档说明边界          |
| 规划输出不稳定                             | 严格 schema 校验 + 一次修订 + 失败进入「需要你」；用户确认前不执行          |
| 自动编排成本失控                           | 显式入口、步骤上限 12、并发上限、失败熔断                                   |
| 多 worktree 结果合并冲突                   | 不自动合并；评审页逐个查看，冲突进入「需要你 / merge_conflict」             |
| 按需 worktree 破坏会话续接                 | 会话 cwd 不变；逐后端验证续接；不满足的后端不开放该能力                     |
| 迁移重建带 CHECK 的表                      | 沿用 `086` 的重建方式并加迁移测试                                           |

## 8. 待实测项

- Claude Code、Codex、Antigravity、Grok 在权限请求或 hook 中是否提供可分类的命令文本。
- 各后端在运行中追加可写目录后，原生续接是否保持。
- 规划回合在规划隔离下能否稳定输出 JSON 计划（各后端差异）。
- 语气样本：WorkMate 内可用的「用户本人文字」来源（任务评论、会话消息）数量是否足够。

## 9. 建议用户确认的决策

| #   | 问题                                         | 建议                                                                |
| --- | -------------------------------------------- | ------------------------------------------------------------------- |
| Z1  | 编排是否只在显式点击「编排」或明确要求时启动 | 是                                                                  |
| Z2  | 编排方案是否默认需要用户确认后才开始         | 是（企业默认）                                                      |
| Z3  | 用户点名推送/发布后是否仍需审批卡确认        | 是（默认需要，可由 owner 策略调整，但 Issue/定时/编排来源始终需要） |
| Z4  | 发布锁是否默认开启                           | 是                                                                  |
| Z5  | 语气草稿是否只复制、不直接外发               | 是                                                                  |
