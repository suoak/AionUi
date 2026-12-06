# Changelog

## [3.0.0](https://github.com/suoak/AionUi/compare/v2.6.0...v3.0.0-beta.1) (2026-12-06)

### Desktop

#### Features

- **task flow (plan B):** Core 0.6 task-flow lanes, needs-you badge and list view; New task dialog; full-width task detail with Review / Adopt / Open PR / Request changes; Make a task from a message ([#285](https://github.com/suoak/AionUi/pull/285)–[#287](https://github.com/suoak/AionUi/pull/287)).
- **approvals / delegation:** remote approve-to-execute on the desktop; `@` assistants group, delegation grants and rows; Squad moved into Advanced ([#288](https://github.com/suoak/AionUi/pull/288)–[#290](https://github.com/suoak/AionUi/pull/290), [#293](https://github.com/suoak/AionUi/pull/293)).
- **agents / cron:** Agent Center card grid with preflight badges; scheduled jobs can queue as tasks ([#291](https://github.com/suoak/AionUi/pull/291), [#292](https://github.com/suoak/AionUi/pull/292)).
- **app shell (V3–V17):** status bar, titlebar bell and ⌘K, New ▾, run-state rows; design tokens; page shell; BrandMark; chat width and restrained motion; EmptyState; minimal home with starters; first-run guide and What's new ([#273](https://github.com/suoak/AionUi/pull/273), [#296](https://github.com/suoak/AionUi/pull/296)–[#305](https://github.com/suoak/AionUi/pull/305), [#302](https://github.com/suoak/AionUi/pull/302)).
- **settings (V7):** six setting groups with search; Installed extensions, Remote Host, Notifications, Keyboard shortcuts, Appearance/System/Desktop pet and Remote (WebUI) pages with a shared header ([#274](https://github.com/suoak/AionUi/pull/274)–[#282](https://github.com/suoak/AionUi/pull/282)).
- **workspace (V4):** compact session header; right icon rail (Files, Changes, plugins); terminal drawer (⌘J) and workspace toggle (⌘E); Details rail and Preview toggle ([#309](https://github.com/suoak/AionUi/pull/309)–[#311](https://github.com/suoak/AionUi/pull/311), [#317](https://github.com/suoak/AionUi/pull/317)).
- **composer (V5):** unified Composer preview for ACP and Aionrs; home and new-task adapters ([#318](https://github.com/suoak/AionUi/pull/318), [#319](https://github.com/suoak/AionUi/pull/319)).
- **palette / needs-you (V9):** Cmd+K 2.0 (Needs you, actions, messages, create); one needs-you count across sider, bell, status bar, Cmd+K and Dock ([#306](https://github.com/suoak/AionUi/pull/306), [#307](https://github.com/suoak/AionUi/pull/307)).
- **messages / review (V8):** compact tool steps, failed-turn line, delegation/remote-approval/Deck token styling; run review from the task board with recorded Office file versions and in-place Office preview ([#316](https://github.com/suoak/AionUi/pull/316), [#320](https://github.com/suoak/AionUi/pull/320)).
- **i18n (V10):** Skill Evolution and extension strings across 13 locales; hard-coded CJK cleared; de/fr/es/pt and ru/uk/tr/fa backlog translated with locale integrity guards; screenshot baseline script; RTL truncation and narrow-composer fixes ([#275](https://github.com/suoak/AionUi/pull/275), [#280](https://github.com/suoak/AionUi/pull/280), [#281](https://github.com/suoak/AionUi/pull/281), [#321](https://github.com/suoak/AionUi/pull/321)–[#326](https://github.com/suoak/AionUi/pull/326)).
- **M9 surfaces (from 2.6.0 → beta):** remote Host over OpenSSH, realtime resume, Plugin Contract v1 + CLI + examples, plugin panels, command palette, worktree terminal, session import, local KB, Office/Deck review annotations ([#235](https://github.com/suoak/AionUi/pull/235)–[#267](https://github.com/suoak/AionUi/pull/267) era; see also mid-Nov draft).

#### Bug Fixes

- **build / ci:** Windows zip extract without PS 5.1 Expand-Archive; Linux .deb homepage; packaged 3.0 acceptance smoke; plugin `engine.aionui` range accepts 2.6.x and 3.x; Windows candidate lane ([#254](https://github.com/suoak/AionUi/pull/254), [#257](https://github.com/suoak/AionUi/pull/257), [#260](https://github.com/suoak/AionUi/pull/260), [#266](https://github.com/suoak/AionUi/pull/266), [#315](https://github.com/suoak/AionUi/pull/315)).
- **security:** mask API key status; Enter during IME composition no longer sends ([#248](https://github.com/suoak/AionUi/pull/248)).
- **workbench:** home quick access and task board interrupted-run / reconnect fixes ([#313](https://github.com/suoak/AionUi/pull/313)).

#### Build

- Bundles **AionCore v0.6.1** and **OfficeCLI v1.0.166**.

#### Known limitations (beta)

- Published on GitHub as prerelease tag **v3.0.0-beta.1** (package version stays `3.0.0`, same pattern as `v2.1.83-rc.1`). Not Latest; the updater stays on v2.6.0.
- The unified Composer is still behind **Settings → System → Unified composer (preview)**; turn it on to try V5.
- Some translations (especially de/fr/ru/fa) have not been native-speaker reviewed.
- WebUI screenshot baselines in #326 were taken against an older live Core build; rerun after updating the live WebUI.
- Desktop smoke on macOS and Windows was not run by us for this beta; rely on CI packaged smoke and your own installers.
- Plugin pack UI strings (for example "Plan checklist", "Shortcuts & tips") may stay English — they come from Core-installed packs, not the UI locale files.
- Installers are unsigned (no macOS notarization, no Windows Authenticode).
- Remote Host has only been verified against a loopback sshd in CI, not a real remote Linux host.
- Upgrading runs database migrations once; going back to 2.6.x afterwards is not supported.

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

CSBU WorkMate 3.0.0（GitHub 预发布标签 v3.0.0-beta.1，非 Latest）。内置 AionCore v0.6.1、OfficeCLI v1.0.166。自动更新通道仍指向 v2.6.0；请从本 Release 页面手动下载安装包验证。统一 Composer 默认关闭（设置 → 系统 → Unified composer (preview)）。安装包未签名。

<!-- internal-release-notes:end -->

## [2.6.0](https://github.com/suoak/AionUi/compare/v2.4.3...v2.6.0) (2026-11-05)

### Desktop

#### Features

- **tasks:** work board with drag-to-move, assignee, priority, review gate, comment timeline and realtime updates; a work item can start a Squad that shares one worktree, and a completed run moves the card to review ([#204](https://github.com/suoak/AionUi/pull/204)–[#207](https://github.com/suoak/AionUi/pull/207), [#219](https://github.com/suoak/AionUi/pull/219), [#220](https://github.com/suoak/AionUi/pull/220)).
- **squad:** Squad templates, preview and create-team-from-Squad; Squad run state on board cards; route-only Leader tool rejections are explained in chat ([#212](https://github.com/suoak/AionUi/pull/212)–[#217](https://github.com/suoak/AionUi/pull/217), [#221](https://github.com/suoak/AionUi/pull/221)).
- **tasks:** read-only GitHub Issue import into the work board, triggered manually; needs a signed-in `gh` on this computer ([#233](https://github.com/suoak/AionUi/pull/233)).
- **batch:** batch jobs page — run one task across many repositories, judged by artifacts, with per-item retry and cancel ([#218](https://github.com/suoak/AionUi/pull/218), [#222](https://github.com/suoak/AionUi/pull/222)).
- **cron:** Autopilot controls in the scheduled-task editor; results go to the Inbox and IM, and Inbox items show where they came from ([#223](https://github.com/suoak/AionUi/pull/223)).
- **devices:** pair a phone, manage paired phones, and label approvals decided on a phone ([#224](https://github.com/suoak/AionUi/pull/224)).
- **settings:** governance page — audit log with chain verification and CSV export, roles (WebUI multi-user only), launch policies (all off by default), and the keychain status of the storage encryption key ([#227](https://github.com/suoak/AionUi/pull/227), [#230](https://github.com/suoak/AionUi/pull/230)).
- **desktop:** mirror the storage encryption root into the system keychain (safeStorage); the existing secret is kept, nothing is removed ([#228](https://github.com/suoak/AionUi/pull/228)).
- **skills:** pending-review queue, source and version history, compare and restore versions (restore saves the current content as a new version first), and a team skill library in multi-user mode (owner/admin publish, members use or copy to private) ([#208](https://github.com/suoak/AionUi/pull/208), [#210](https://github.com/suoak/AionUi/pull/210), [#211](https://github.com/suoak/AionUi/pull/211), [#231](https://github.com/suoak/AionUi/pull/231), [#232](https://github.com/suoak/AionUi/pull/232)).
- **worktree:** conversation worktree mode, fan-out best-of-N groups (beta) with compare and adopt, annotatable diffs sent to the agent, inline commit/push and PR/MR creation through the local `gh`/`glab` ([#183](https://github.com/suoak/AionUi/pull/183)–[#192](https://github.com/suoak/AionUi/pull/192), [#200](https://github.com/suoak/AionUi/pull/200), [#201](https://github.com/suoak/AionUi/pull/201), [#203](https://github.com/suoak/AionUi/pull/203)).
- **task:** Inbox with unread badge, run replay with live tail, retry/timeout policy, cost ledger panel and context ring ([#195](https://github.com/suoak/AionUi/pull/195)–[#199](https://github.com/suoak/AionUi/pull/199)).
- **extensions:** settings-tab iframes use a short-lived asset token ([#194](https://github.com/suoak/AionUi/pull/194)).

#### Bug Fixes

- **guid:** don't send an empty MCP allowlist before the catalog loads ([#202](https://github.com/suoak/AionUi/pull/202)).
- **markdown:** reset mermaid zoom together with the diagram swap ([#209](https://github.com/suoak/AionUi/pull/209)).
- **ci:** macOS builds move from the retired `macos-14` runner to `macos-15` ([#229](https://github.com/suoak/AionUi/pull/229)).

#### Known limitations

- The Squad flow (work item → Squad → PR → human review), batch jobs over real repositories, and phone approvals have only been verified by automated and scripted tests, not end to end in this packaged app.
- The phone app is not part of this release; pairing and approvals need a separately built phone client.
- Fan-out stays beta; Windows path edge cases (long, Chinese or space-containing paths) have only build-level coverage.
- Upgrading from 2.4.x runs database migrations 065–080 once; going back to 2.4.x afterwards is refused at startup.

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 新增工作看板：工作项可以拖动、指派、评审，带评论时间线；工作项可以一键启动 Squad 协作，完成后自动进入待评审。
- 支持从代码仓库手动导入 Issue 到看板（只读，需要本机已登录对应命令行工具）。
- 新增批量任务：同一任务在多个仓库上执行，按产物判定成败，可单项重试或取消。
- 定时任务支持 Autopilot，结果发送到收件箱和 IM。
- 支持配对手机并在手机上审批；手机端应用不随本次安装包发布。
- 新增治理页面：审计日志（可校验、可导出）、角色（仅多用户模式）和启动策略（默认全部关闭）；存储加密密钥会同步保存到系统钥匙串，原有密钥保留不删除。
- 技能支持查看来源与版本、对比和恢复历史版本；多用户模式下新增团队技能库。待审核或被拒绝的技能不会再被智能体使用。
- 新增会话工作树模式、多方案并行择优（测试版）、差异批注、提交推送和创建合并请求。
- 新增收件箱、运行回放、重试与超时设置、费用面板和上下文占用圆环。
- Squad 端到端流程、批量任务和手机审批目前只经过自动化测试，尚未在正式安装包中完成完整验收。
- 升级后会自动迁移本地数据库，之后无法再回退到 2.4.x 版本。

<!-- internal-release-notes:end -->

### Core ([v0.4.0](https://github.com/suoak/AionCore/releases/tag/v0.4.0))

- Task board, Squad templates and runs, work-item worktrees and Leader timeline (suoak/AionCore#182–#202).
- Batch jobs with artifact checks, retry and boot recovery; Autopilot guardrails, IM/Inbox delivery and startup notification buffer (suoak/AionCore#197, #203–#208, #222, #226).
- Mobile device pairing, scoped device tokens, approval push, and auto-closing of invalidated approvals (suoak/AionCore#209–#215).
- Hash-chained audit ledger, roles, launch policies (`no_yolo` also blocks Autopilot full-auto) and keychain encryption root (suoak/AionCore#216–#219, #225).
- Skill versions diff/restore, review gate in the resolver, team skill library and evolution evidence (suoak/AionCore#186–#188, #220, #221, #223, #224).
- Read-only GitHub Issue import (suoak/AionCore#227).
- Also first release of the M7 Core work: worktrees, fan-out, review threads, SCM delivery, usage ledger, replay, retry/cancel and the E1 security tail (suoak/AionCore#156–#181).

---

## [2.4.3](https://github.com/suoak/AionUi/compare/v2.4.2...v2.4.3) (2026-10-22)

### Desktop

#### Features

- **conversation:** add a "Tools" drawer to each conversation that lists the tools and MCP servers the session can use, with a hint when external MCP servers are detected ([#180](https://github.com/suoak/AionUi/pull/180)).
- **conversation:** the Tools drawer understands launch-config tool surfaces and notes when a backend does not report what it loaded; dormant until a Core build reports them ([#181](https://github.com/suoak/AionUi/pull/181)).

#### Bug Fixes

- **security:** HTML preview no longer runs with `allow-same-origin`, and WebSocket upgrades rewrite the Host header ([#178](https://github.com/suoak/AionUi/pull/178)).
- **agent-center:** the inherit-MCP copy now matches real behavior — assistant team members only mount allowlisted MCP servers ([#179](https://github.com/suoak/AionUi/pull/179)).
- **security:** bundle AionCore v0.2.20.

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 智能体的读权限收窄，能读取的范围比之前更小。
- 新增 Host 白名单：本机服务只接受允许的 Host 访问，可通过环境变量 `AIONCORE_ALLOWED_HOSTS` 增加允许的 Host。
- 助手下的团队成员只挂载白名单里的 MCP。
- 通过助手创建的 Claude 会话不再读取 `~/.claude` 里的 MCP 配置。
- MCP 工具改为按需加载：智能体先通过 ToolSearch 查找，再调用。
- 会话新增「工具」抽屉，可以查看当前会话能用的工具和 MCP。
- HTML 预览去掉 `allow-same-origin`，预览页面无法再访问应用自身的数据。

<!-- internal-release-notes:end -->

### Core ([v0.2.20](https://github.com/suoak/AionCore/releases/tag/v0.2.20))

- Skill isolation and MCP allowlist; an empty allowlist mounts nothing (suoak/AionCore#150).
- Narrow agent read permissions, add a Host allowlist (`AIONCORE_ALLOWED_HOSTS`) and keep fixed permissions from being escalated (suoak/AionCore#151).
- Claude sessions run with strict MCP config and report their real tool inventory (suoak/AionCore#152).
- Normalized per-session tool surface for the Tools drawer (suoak/AionCore#153).
- Codex sessions report loaded MCP servers and flag external ones (detect only) (suoak/AionCore#154).
- Upgrade aionrs to v0.2.25; user MCP tools are deferred behind ToolSearch (suoak/AionCore#155).

---

## [2.4.2](https://github.com/suoak/AionUi/compare/v2.4.1...v2.4.2) (2026-10-22)

### Desktop

#### Bug Fixes

- **security:** authenticate every desktop call to the local AionCore with a per-launch secret ([#174](https://github.com/suoak/AionUi/pull/174)).
- **security:** show an approval card when an agent requests configuration changes ([#175](https://github.com/suoak/AionUi/pull/175)).
- **security:** authenticate the cron resume ping and extension settings assets to the local AionCore ([#176](https://github.com/suoak/AionUi/pull/176)).
- **security:** bundle AionCore v0.2.19.

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 本机服务接口每次启动都会生成新的访问密钥，没有密钥的请求会被拒绝；跨域访问只允许应用自身和本机地址。
- 智能体只能访问允许的接口；它请求修改 MCP、模型服务、设置或定时任务时，会弹出审批卡片，确认后才生效；返回给智能体的密钥类字段会打码。
- 智能体只能给你用 `@@` 选中的会话发消息，或回复给它发消息的会话。
- 修复电脑睡眠唤醒后定时任务补跑失败、扩展设置页加载失败的问题。
- 升级存在安全漏洞的依赖组件（包括 zip 9）。

<!-- internal-release-notes:end -->

### Core ([v0.2.19](https://github.com/suoak/AionCore/releases/tag/v0.2.19))

- Require a per-launch local API secret on all HTTP and WebSocket requests and restrict CORS to the app and loopback origins (suoak/AionCore#145).
- Scope agent tokens to an endpoint allowlist, route configuration writes through user approval and redact secrets in agent-facing responses (suoak/AionCore#146).
- Limit cross-session messaging to `@@`-selected conversations or replies to the sender (suoak/AionCore#147).
- Upgrade vulnerable dependencies (`quinn-proto`, `rustls`, `zip` 9); `cargo audit` reports 0 vulnerabilities (suoak/AionCore#148).

---

## [2.4.1](https://github.com/suoak/AionUi/compare/v2.4.0...v2.4.1) (2026-10-21)

### Desktop

#### Bug Fixes

- **security:** bundle AionCore v0.2.18, which hardens which tools and permissions a conversation is exposed to.

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 内置 Agent 不再读取工作区中的 `.aionrs.toml`，打开不可信仓库时不会再自动套用其中的自动批准、工具白名单、MCP 或 hook 配置。
- 会话从 YOLO 切回“默认”后，工具调用会重新需要审批。
- 客户端不能再改写会话的团队绑定、团队 MCP 配置，也不能修改固定权限模式的会话权限。
- 已删除的 MCP 服务不会再被挂载到会话。

<!-- internal-release-notes:end -->

### Core ([v0.2.18](https://github.com/suoak/AionCore/releases/tag/v0.2.18))

- Isolate the embedded aionrs runtime from workspace `.aionrs.toml` (tools, hooks and MCP servers are host-controlled only).
- Restore runtime approval when a session leaves YOLO mode (aionrs v0.2.24).
- Reject client changes to protected `conversation.extra` keys (`teamId`, `slot_id`, `role`, `team_mcp_stdio_config`, and `session_mode` for team-bound or fixed-permission conversations).
- Never mount or snapshot soft-deleted MCP servers.

---

## [2.4.0](https://github.com/suoak/AionUi/compare/v2.3.0...v2.4.0) (2026-10-08)

### Desktop

#### Features

- **codex:** add Codex-managed ChatGPT authentication, native thread resume, dynamic model and reasoning selection, account usage, rate limits, and structured diagnostics.

#### Bug Fixes

- **conversation:** restore permanent deletion to the Recent Conversation menu with explicit confirmation and fail-closed active-task handling.
- **conversation:** remove WorkMate-owned task sessions, runs, runtime bindings, traces, reviews, checkpoints, evidence, and approvals without touching Codex-owned credentials or private thread storage.

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 新增 Codex 管理的 ChatGPT 登录、原生会话恢复、动态模型与推理强度选择，并提供用量、限额和诊断信息。
- 最近对话菜单恢复“删除”，删除前必须二次确认；存在活动任务时会拒绝删除。
- 完成的对话删除时会同步清理 WorkMate 自身管理的任务与审查记录，不操作 Codex 凭据或私有会话存储。

<!-- internal-release-notes:end -->

### Core ([v0.2.17](https://github.com/suoak/AionCore/releases/tag/v0.2.17))

- Reject conversation deletion while a runtime or task session is active.
- Delete the completed WorkMate execution aggregate transactionally before deleting its conversation.

---

## [2.3.0](https://github.com/suoak/AionUi/compare/v2.2.10...v2.3.0) (2026-09-14)

### Desktop

#### Features

- **agent-workflow:** provide a guided builder for linear agent and MCP tool workflows, reusable templates, structured inputs, and output schemas.
- **agent-workflow:** add executable run controls, live status, conversation bindings, revision provenance, node results, final output, cancellation, and explicit retry flows.
- **agent-center:** make create, inspect, edit, publish, unpublish, test, and improve a coherent lifecycle while keeping Skill Evolution as a separate product area.

#### Bug Fixes

- **agent-workflow:** preserve truthful cancellation and retry state, recover interrupted runs, validate required input, and avoid blocking workflow controls during tool execution.
- **markdown:** preserve incomplete streamed Markdown, malformed-link prose, ragged table cells, safe URLs, and local artifact links without changing settled document rendering.
- **i18n:** keep workflow creation, run inspection, and navigation complete across all supported languages.

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 智能体中心新增可执行工作流：支持向导式创建、智能体与工具节点、输入输出约束、模板复用和试运行。
- 工作流运行过程可查看实时状态、节点结果、最终输出和版本来源，并支持取消及风险确认后的重试。
- 完善智能体创建、编辑、发布、撤销发布、试用和持续改进闭环；技能进化保持独立入口和独立业务流程。
- 提升流式回复稳定性，避免不完整格式、异常链接或不规则表格导致内容丢失，同时保持本地文件链接可用。
- 桌面端后端组件和文档工具已升级到经过跨平台验证的稳定版本。

<!-- internal-release-notes:end -->

### Core ([v0.2.12](https://github.com/suoak/AionCore/releases/tag/v0.2.12))

- **agent-workflow:** persist workflow contracts and run state; execute agent and MCP tool nodes with input/output validation.
- **agent-workflow:** record conversation, revision, retry, cancellation, recovery, and final-output state for reliable inspection.
- **agent-center:** support unpublishing and tolerate individual invalid assistant metadata without failing the entire list.
- **team:** report whether confirmed runtime configuration changes were durably persisted.
- **branding:** consume the independently published suoak aionrs runtime packages.

### Office CLI ([v1.0.165](https://github.com/suoak/OfficeCLI/releases/tag/v1.0.165))

- Improve resident-process startup, canonical pipe identity, and SDK reliability across Windows, macOS, and Linux.
- Keep WorkMate-owned installer, SDK, skill, and release links under the independent suoak distribution.

---

## [2.2.10](https://github.com/suoak/AionUi/compare/v2.2.9...v2.2.10) (2026-09-05)

### Features

- **skill-evolution:** Phase 3 UI — gate score / settings / team ACL (#148)

### Bug Fixes

- **agent-center:** stop endless loading / list failure from unstable Message.useMessage deps (#150). Agent Center and skill evolution remain separate modules; toasts show Core error detail when available.

### 中文摘要

- **修复智能体中心**：列表/详情不再因 Message toast 依赖抖动而一直「加载中」后失败；错误提示展示服务端原因，可重试。技能进化仍是独立模块。
- 技能进化：启发式门控分数与信号、门控设置（含自动应用中文警告）、经验库私有/团队筛选与团队徽章。
- 桌面端后端组件升级到 v0.2.10（技能进化 Phase 3）。
- 固定到 Core v0.2.10；不捆绑 KnowHub；经验库仍不注入日常对话。

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复智能体中心：列表与详情不再长时间「加载中」后失败；可查看原因并重试。
- 技能进化：启发式门控分数与信号、门控设置（自动应用有明确中文提示）、经验库支持私有/团队可见。
- 桌面端后端组件升级到 v0.2.10（技能进化 Phase 3）。
- 固定到 Core v0.2.10。不捆绑知识库产品；经验库不注入日常对话。

<!-- internal-release-notes:end -->

### Core ([v0.2.10](https://github.com/suoak/AionCore/releases/tag/v0.2.10))

- Pin desktop to Core v0.2.10 (skill-evolution Phase 3 #116).
- Follow-up on main: agent-center list skips bad meta rows instead of failing the whole list (#118); ships in a subsequent Core patch if needed.

## [2.2.9](https://github.com/suoak/AionUi/compare/v2.2.8...v2.2.9) (2026-09-05)

### Desktop

#### Features

- **agent-center:** ChatGPT-style detail hub + try→improve→publish loop (#146)
- **skill-evolution:** Phase 2 UI — 智能提炼 / 经验库 / apply (#145)
- **skill-evolution:** MVP UI 提案审核 + 从会话提炼 (#144)
- **skill-evolution:** assistant 筛选、拒绝后再提炼、apply 下一步 toast（随 #146）

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 智能体中心：详情页改进闭环（根据试跑改进指令 / 从会话提炼技能 / 重新发布）；向导进度与发布 pin 摘要更清晰。
- 技能进化：从会话智能提炼 SKILL.md → 人审 → 写入 Skills Hub / pin；经验库越用越丰富（不注入日常对话）。
- 桌面端后端组件升级到 v0.2.9（技能进化 MVP+P2+质量环）。
- 固定到 Core v0.2.9；OfficeCLI v1.0.164。不捆绑 KnowHub。

<!-- internal-release-notes:end -->

### Core ([v0.2.9](https://github.com/suoak/AionCore/releases/tag/v0.2.9))

- Pin desktop to Core v0.2.9 (skill-evolution #112/#113/#114).
- **skill-evolution:** schema/API, LLM evolve + apply/pin, prior rejected notes on re-evolve.

---

## [2.2.8](https://github.com/suoak/AionUi/compare/v2.2.7...v2.2.8) (2026-09-05)

### Desktop

#### Features

- **agent-center:** 智能体中心 MVP UI + ChatGPT-style create→指令→能力→试跑→发布 workflow (#138–#139)
- **agent-center:** Skills/MCP selectable capability pickers (#140)
- **agent-center:** model / permission / thought defaults on 能力配置 (#141)
- **agent-center:** ChatGPT-style conversation starters（推荐开场白）on 指令 step (#142)
- **presentation:** pin OfficeCLI industry themes through **v1.0.164** (#136–#137)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 新增「智能体中心」：ChatGPT 风格创建→写指令→选能力→试跑→发布共享；支持对话开场白、Skills/MCP 白名单、模型/权限/思考默认值。
- 桌面端后端组件升级到 v0.2.8（智能体中心 Core API、试跑 preview_mode、ACP/CLI 针脚）。
- 文档工具保持 OfficeCLI v1.0.164（含行业主题包）。
- 固定到 Core v0.2.8；OfficeCLI v1.0.164。不捆绑 KnowHub。

<!-- internal-release-notes:end -->

### Core ([v0.2.8](https://github.com/suoak/AionCore/releases/tag/v0.2.8))

- Pin desktop to Core v0.2.8 (Agent Center #109/#110, ACP/CLI pins #108, industry theme skill docs #107).
- **agent-center:** MVP model/API/routes + try-run `preview_mode`.
- **acp,cli-version:** bump registry pins and verified CLI floors.
- **skill:** industry theme pack ids + strips.

---

## [2.2.7](https://github.com/suoak/AionUi/compare/v2.2.6...v2.2.7) (2026-09-04)

### Desktop

#### Features

- **presentation:** Deck uplift P0–P2 — catalog growth via OfficeCLI **v1.0.162** (**14 themes / 225 layouts**, catalog 1.5.2)
- **presentation:** Same-role layout alternatives + Studio packing mirror waves (#120–#123, #125, #127, #132)
- **presentation:** Inspector per-slot visible toggles; polish pending/error media UX (#124, #126)
- **presentation:** Prefer DeckSpec `candidates[]` chips; WorkMate theme strips + theme-remap (#130–#133)
- **presentation:** Candidate wireframe compare (side-by-side / sequential) + long-deck scaffold packing (`showKicker` / `focusIndex`) (#134)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面端后端组件升级到 v0.2.7（内置 presentation skill：长稿 scaffold、版式查询、主题 remap、线框候选对比）。
- 文档工具升级到 OfficeCLI v1.0.162：约 14 主题 / 225 版式（catalog 1.5.2）。
- Presentation Studio：候选版式 chips、主题条、theme-remap、线框对比、槽位可见性与 packing 对齐 CLI。
- 固定到 Core v0.2.7；OfficeCLI v1.0.162。

<!-- internal-release-notes:end -->

### Core ([v0.2.7](https://github.com/suoak/AionCore/releases/tag/v0.2.7))

- Pin desktop to Core v0.2.7 (ships workmate-presentation skill updates #99–#104).
- **skill:** layout switch/image fill, richer roles, layout-query, post-gen prompts, brand themes/theme-remap, long-deck scaffold + wireframe compare.

---

## [2.2.6](https://github.com/suoak/AionUi/compare/v2.2.5...v2.2.6) (2026-09-02)

### Desktop

#### Features

- **notification:** Name the conversation in turn-completed notifications (#116)
- **conversation:** Distinguish waiting-for-user state in sidebar and notify (#117)
- **explorer:** Tab-scoped refresh with repo rediscovery and Collapse All (linked worktrees / SCM) (#118)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面端后端组件升级到 v0.2.6。
- Track B：会话通知显示对话名称；侧边栏区分等待用户确认状态并通知。
- 资源管理器：按标签页刷新时重新发现仓库，支持 Collapse All；配对 Core 工作树 SCM 枚举。
- 固定到 Core v0.2.6；OfficeCLI 仍为 v1.0.154。

<!-- internal-release-notes:end -->

### Core ([v0.2.6](https://github.com/suoak/AionCore/releases/tag/v0.2.6))

- Pin desktop to Core v0.2.6 (WorkMate backend; six architecture packages and checksums are published).
- **conversation:** route @@ to session-message skill + capabilities fallback (#96).
- **scm:** enumerate linked worktrees during discovery (#97).

---

## [2.2.5](https://github.com/suoak/AionUi/compare/v2.2.4...v2.2.5) (2026-09-02)

### Desktop

#### Features

- **presentation:** Outline gate, stronger Inspector layout controls, and theme swatches in Presentation Studio (#113)
- **presentation:** Expand catalog to 6 themes / 26 layouts via OfficeCLI 1.0.154
- **chat:** Prefer opening chat HTTP(S) links in the system default browser when `openChatLinksInDefaultBrowser` is enabled (#114)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面端后端组件升级到 v0.2.5，内置文档工具升级到 v1.0.154（6 主题 / 26 版式）。
- 演示工作台增强大纲确认、Inspector 版式控件与主题色块预览。
- 新增设置项：可选择在系统默认浏览器中打开对话内的 HTTP(S) 链接。
- 固定到 Core v0.2.5。

<!-- internal-release-notes:end -->

### Core ([v0.2.5](https://github.com/suoak/AionCore/releases/tag/v0.2.5))

- Pin desktop to Core v0.2.5 (WorkMate backend; six architecture packages and checksums are published).
- **skills:** enforce zip extraction limits.
- **presentation:** outline confirmation before filling in the presentation skill.

---

## [2.2.4](https://github.com/suoak/AionUi/compare/v2.2.3...v2.2.4) (2026-08-31)

### Desktop

#### Features

- **presentation:** add the native conversation presentation studio (#111)
- **image:** support custom image-generation models (#110)
- **i18n:** improve locale-aware desktop rendering (#108)

#### Bug Fixes

- **agent:** preserve runtime configuration state (#109)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面端后端组件升级到 v0.2.4，内置文档工具升级到 v1.0.153。
- 新增对话内原生演示工作台，支持语义化页面编辑、主题与版式切换、讲者备注、校验和可编辑演示文件导出。
- 支持使用自定义图片生成模型填充演示媒体槽，并保留失败重试与旧图片保护。
- 改进多语言、RTL、日期和数字格式显示。
- 修复模型、模式和运行时重启后的配置状态丢失问题。

<!-- internal-release-notes:end -->

### Core ([v0.2.4](https://github.com/suoak/AionCore/releases/tag/v0.2.4))

#### Features

- **presentation:** add native deck orchestration, validation, rendering jobs, cancellation, and the two-stage presentation skill.

#### Performance

- **office:** bound preview port probes across platforms.

---

## [2.2.3](https://github.com/suoak/AionUi/compare/v2.2.2...v2.2.3) (2026-08-30)

### Desktop

#### Features

- **runtime:** restart ordinary conversations and refresh available ACP models
- **team:** restart teammate runtimes and persist teammate model selections
- **team:** interrupt an active teammate turn and send replacement instructions
- **team:** clear teammate context, including members whose names contain spaces
- **team:** read queued mailbox messages reliably with oldest-first pagination
- **team:** inject and refresh each assistant's enabled MCP servers

#### Bug Fixes

- **team:** keep runtime actions synchronized with server readiness and stuck-processing state
- **chat:** preserve strict mid-turn delivery, `@@` mentions, and the draft queue

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面端固定到 AionCore v0.2.3。
- 支持重启普通会话与团队成员运行时，并刷新可用模型。
- 团队成员的模型选择可持久保存。
- 可中断队员当前回合并发送替换指令，不丢失已排队工作。
- 支持清空队员上下文，并增强邮箱消息投递与 MCP 刷新可靠性。
- 保留回复中插入消息、`@@` 引用与草稿队列。

<!-- internal-release-notes:end -->

### Core ([v0.2.3](https://github.com/suoak/AionCore/releases/tag/v0.2.3))

- Pin desktop to AionCore v0.2.3 (WorkMate backend; six architecture packages and checksums are published).

---

## [2.2.2](https://github.com/suoak/AionUi/compare/v2.2.1...v2.2.2) (2026-08-29)

### Desktop

#### Features

- **chat:** mid-turn send while the assistant is still streaming
- **chat:** compose actions and draft queue
- **branding:** ThemedLogo for agent and runtime badges
- **preview:** LocalImageView keeps the sandbox local-file read root

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面端固定到 AionCore v0.2.2。
- 支持在助手回复过程中插入消息。
- 发送框增加草稿队列与撰写操作。
- 助手徽标使用主题化图标。
- 本地图片预览继续使用沙箱读取根路径。

<!-- internal-release-notes:end -->

### Core ([v0.2.2](https://github.com/suoak/AionCore/releases/tag/v0.2.2))

- Pin desktop to AionCore v0.2.2 (WorkMate backend; GitHub Release publishes from suoak/AionCore).

---

## [2.2.1](https://github.com/suoak/AionUi/compare/v2.2.0...v2.2.1) (2026-08-29)

### Desktop

#### Features

- **preview:** math formula rendering in the markdown viewer (KaTeX via react-markdown)

#### Bug Fixes

- **ci:** CHANGELOG oxfmt, WorkMateSelect types, MessageText senderName hoist, i18n key types
- **tests:** align AcpChat local-image root and AionrsSendBox send-path tests with WorkMate wiring

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面端固定到 AionCore v0.2.1。
- Markdown 预览支持数学公式（KaTeX）。
- 修复若干 CI 与单测，不引入团队协作大功能。

<!-- internal-release-notes:end -->

### Core ([v0.2.1](https://github.com/suoak/AionCore/releases/tag/v0.2.1))

- Pin desktop to AionCore v0.2.1 (WorkMate backend; GitHub Release publishes from suoak/AionCore).

---

## [2.2.0](https://github.com/suoak/AionUi/compare/v2.1.85...v2.2.0) (2026-08-29)

### Desktop

#### Features

- **sidebar:** archive-first conversation UI and archived settings page with group load-more
- **settings:** font family and font weight selection in Appearance
- **preview:** maximize toggle and tab context-menu actions
- **chat:** `@@` conversation mentions and cross-conversation delivery UI
- **conversation:** empty-input start with assistant empty state, and pin the plan above the send box
- **explorer:** refresh a root via backend remount, plus new file/dir and drag-to-transfer
- **auth:** silently refresh WebUI session on 401
- **theme:** structured token channel and custom-theme guide

#### Bug Fixes

- **webui:** stop bridge websocket reconnect storm on repeated failures
- **guid:** stop turning "no model picked" into a silent pick
- **conversation:** make empty conversation titles clickable to rename
- **markdown:** align table header with body rows

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 侧边栏改为归档优先，并新增归档页与分组加载更多。
- 外观设置支持选择字体和字重。
- 预览面板支持最大化，标签页可使用右键菜单操作。
- 支持用 @@ 提及其他对话并跨对话投递消息。
- 允许空输入开始对话，计划条固定在发送框上方。
- 资源管理器支持刷新挂载、新建文件或文件夹，以及拖拽移动。
- WebUI 在登录过期时会静默刷新会话，并避免 websocket 反复重连。
- 斜杠命令 Tab 确认、Mermaid 缩放和 WaveDrom 时序图沿用此前已合入能力。

<!-- internal-release-notes:end -->

### Core ([v0.2.0](https://github.com/suoak/AionCore/releases/tag/v0.2.0))

- Pin desktop to AionCore v0.2.0 (WorkMate backend; GitHub Release publishes from suoak/AionCore).

---

## [2.1.85](https://github.com/suoak/AionUi/compare/v2.1.84...v2.1.85) (2026-08-26)

### Desktop

#### Features

- **updater:** download optional updates in the background and present a compact ready-to-restart prompt

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 应用发现可选更新后会在后台下载安装包，并以小型进度提示展示下载状态，不再打断当前工作。
- 安装包准备完成后会提醒用户重启升级；用户可以稍后处理，应用不会在普通退出时自动安装。
- 强制更新仍保留前台流程，下载取消、重试和并发检查状态更加稳定。

<!-- internal-release-notes:end -->

### Core ([v0.1.86](https://github.com/suoak/AionCore/releases/tag/v0.1.86))

#### Bug Fixes

- **runtime:** update the pinned Grok Build package to 1.0.10

---

## [2.1.84](https://github.com/suoak/AionUi/compare/v2.1.83...v2.1.84) (2026-08-25)

### Desktop

#### Bug Fixes

- **conversation:** preserve chronological message order after reopening MCP-assisted conversations
- **updater:** preserve the explicit download and install flow for application updates

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复使用 MCP 工具的对话在切换到其他对话后重新打开时，消息、工具调用和回复可能顺序错乱的问题。
- 正常历史记录现在始终以数据库为准；仅在完整历史中的助手和工具消息整体缺失时，才使用运行日志进行保守恢复。
- 修复应用更新过程中下载与安装步骤衔接异常的问题，保留明确的下载和安装流程。

<!-- internal-release-notes:end -->

---

## [2.1.83](https://github.com/suoak/AionUi/compare/v2.1.82...v2.1.83) (2026-08-24)

### Desktop

#### Features

- **preview:** bundle the matching OfficeCLI v1.0.150 binary in Windows, macOS, and Linux desktop packages
- **preview:** validate bundled OfficeCLI manifests and checksums before activating the managed runtime

#### Bug Fixes

- **preview:** show a WorkMate repair flow when the bundled OfficeCLI binary is missing or damaged

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 桌面安装包现在内置对应平台和架构的 Office 文档处理组件，断网环境下也可以直接创建和预览 DOCX、XLSX 与 PPTX 文件。
- 启动时会校验内置组件的版本和完整性；文件缺失或损坏时会提示修复或重新安装 CSBU WorkMate，不会误用系统中的同名程序，也不会影响正常聊天。

<!-- internal-release-notes:end -->

### Core ([v0.1.85](https://github.com/suoak/AionCore/releases/tag/v0.1.85))

#### Features

- **office:** support the CSBU WorkMate managed OfficeCLI runtime with fail-closed validation

#### Bug Fixes

- **office:** disable external fallback, online installation, and independent upgrades in bundled mode
- **skills:** use the branded OfficeCLI distribution for built-in document workflows

---

## [2.1.82](https://github.com/suoak/AionUi/compare/v2.1.80...v2.1.82) (2026-08-24)

### Desktop

#### Features

- **markdown:** add safe Mermaid pan and zoom, WaveDrom timing diagrams, and reusable full-screen diagram inspection
- **markdown:** render chat KaTeX formulas once in Shadow DOM and preserve heading typography for inline markup
- **layout:** add a resizable desktop sidebar with snap-to-collapse behavior
- **chat:** accept slash commands with Tab and prevent the Enter key send race
- **acp:** render relative images returned by agents

#### Bug Fixes

- **trajectory:** handle unavailable timing and token metrics without crashing the conversation view
- **desktop:** stop renderer launch-failure reload storms and improve uncaught-error attribution
- **security:** block path traversal while inlining HTML preview resources
- **web-host:** preserve upload bytes, select the real LAN address, and avoid leaking build-only environment flags to agents
- **explorer:** remove the duplicate desktop toggle

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 数学公式预览更加稳定，聊天中的公式只渲染一次，并保持标题内公式与文字的字号一致。
- Mermaid 流程图支持平移、缩放、适配视图和全屏查看；新增 WaveDrom 时序图预览，长图表更便于检查。
- 桌面侧栏可以拖动调整宽度并快速收起，斜杠命令支持 Tab 补全，消息发送与相对图片显示更加可靠。
- 修复打开对话轨迹时部分耗时或 Token 指标不可用导致的页面异常，并加固预览路径、启动恢复和 Web 访问稳定性。

<!-- internal-release-notes:end -->

### Core ([v0.1.84](https://github.com/suoak/AionCore/releases/tag/v0.1.84))

#### Bug Fixes

- **auth:** harden CSRF checks for tool hooks and provider status requests
- **runtime:** improve graceful shutdown, Windows backend launching, and PATH diagnostics
- **session:** preserve hidden messages, developer instructions, presets, titles, and ACP error details
- **dependencies:** consume the published aionrs v0.2.21 tool and provider baseline

---

## [2.1.81](https://github.com/suoak/AionUi/compare/v2.1.80...v2.1.81) (2026-08-24)

### Desktop

#### Bug Fixes

- **trajectory:** handle unavailable timing and token metrics without crashing the conversation view (#92)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复打开“查看对话轨迹”时因部分耗时或令牌统计暂不可用而导致页面异常的问题；不可用指标现在会安全显示，不影响轨迹查看和正常聊天。

<!-- internal-release-notes:end -->

---

## [2.1.80](https://github.com/suoak/AionUi/compare/v2.1.79...v2.1.80) (2026-08-23)

### Desktop

#### Features

- **conversation:** add the semantic Trajectory 2.0 workspace with overview, virtualized records, filtering, raw-event mode, and record inspection (#90)
- **core:** bundle AionCore v0.1.83 with journal-backed trajectory APIs and hardened multimodal attachment delivery

#### Bug Fixes

- **usage:** show the configured CSBU WorkMate brand instead of the legacy backend identifier in recent sessions (#89)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- “最近会话”现在统一展示 CSBU WorkMate 品牌，不再显示旧的后端标识。
- 全新轨迹视图按轮次、步骤和工具执行组织信息，合并无效的逐词与宿主事件，并支持搜索、筛选、详情检查和实时增量。
- 加固图片附件检测、降级与图像工具结果，异常附件会给出明确结果，不影响正常聊天。

<!-- internal-release-notes:end -->

---

## [2.1.79](https://github.com/suoak/AionUi/compare/v2.1.78...v2.1.79) (2026-08-21)

### Desktop

#### Bug Fixes

- **conversation:** hide applied sends from the draft box (#87)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 已经发送成功并出现在会话记录中的消息，不再留在草稿箱的最近列表里。

<!-- internal-release-notes:end -->

---

## [2.1.78](https://github.com/suoak/AionUi/compare/v2.1.77...v2.1.78) (2026-08-21)

### Desktop

#### Features

- **conversation:** split queue pending and recent statuses (#83)

#### Bug Fixes

- **preview:** open UTF-16 JSON and map encoding errors (#85)
- **conversation:** i18n trajectory tool enforcement labels (#84)
- **conversation:** hide applied drafts and honor input capabilities (#81)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 对话队列区分待处理与最近状态，失败的排队消息可按原幂等键重试。
- JSON 等文本预览支持 UTF-16 文件，正在写入的文件会提示稍后重试。
- 工具轨迹的管控等级改为本地化显示。
- 已经发送成功的对话消息不再留在草稿箱中。

<!-- internal-release-notes:end -->

### Core ([v0.1.82](https://github.com/suoak/AionCore/releases/tag/v0.1.82))

#### Bug Fixes

- **file:** decode UTF-16 and UTF-8 BOM text and retry Windows locked reads

---

## [2.1.77](https://github.com/suoak/AionUi/compare/v2.1.76...v2.1.77) (2026-08-20)

### Desktop

#### Features

- **conversation:** react to persisted capability changes and preserve queued input modes (#79)

#### Bug Fixes

- **usage:** display the CSBU WorkMate brand for the internal agent and CSV exports (#77)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 用量统计中的内置 Agent 统一显示为 CSBU WorkMate，导出的统计名称保持一致。
- 对话输入模式会随服务端能力即时更新，排队迁移保留 Followup、Steer 和 Inject 的原始语义。
- 取消操作会等待会话、模型与工具任务全部收敛，并强化了异常重启后的输入和工具恢复。

<!-- internal-release-notes:end -->

### Core ([v0.1.81](https://github.com/suoak/AionCore/releases/tag/v0.1.81))

#### Features

- **conversation:** persist capability snapshots, dispatch native Codex steer, and converge cancellation strictly
- **journal:** recover stale tools and checkpoint input projections incrementally
- **tools:** consume structured cancellable tool events from aionrs v0.2.19

#### Bug Fixes

- **journal:** rebuild invalid projection cursors safely
- **session:** correlate steer responses and map closed-turn races to stable errors

---

## [2.1.76](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.75...v2.1.76) (2026-08-20)

### Desktop

#### Features

- **conversation:** project server queue, cancellation state, and correlated tool execution phases (#75)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 对话输入队列改由服务端状态驱动，重启后仍可恢复排队顺序、取消和失败状态。
- 工具轨迹新增执行阶段、管控等级和关联标识，便于定位拒绝、取消与执行结果。
- 历史退役运行时继续保持只读兼容，不再提供安装或修复入口。

<!-- internal-release-notes:end -->

### Core ([v0.1.80](https://github.com/suoak/AionCore/releases/tag/v0.1.80))

#### Features

- **conversation:** harden journal recovery, fork boundaries, and typed cancellation events
- **journal:** persist append cursors and runtime epochs for incremental recovery
- **tools:** correlate native execution phases with trajectory events

#### Bug Fixes

- **journal:** validate cursor ownership before indexed recovery

---

## [2.1.75](https://github.com/suoak/AionUi/compare/v2.1.74...v2.1.75) (2026-08-19)

### Desktop

#### Features

- **conversation:** expose durable input modes, lifecycle states, retry actions, and native injection
- **usage:** label historical DeepSeek Harness records as a retired runtime without an install action

#### Bug Fixes

- **conversation:** preserve model selection and editor focus across conversation workflows
- **conversation:** remain compatible with clients that do not expose the capability bridge

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 对话输入现由服务端持久化排队，应用重启后仍会按原顺序恢复；失败项可使用原幂等键安全重试。
- 内置 Agent 在忙碌时可按能力选择 Followup 或 Inject，并展示排队、派发、接受、应用、取消和失败状态。
- DeepSeek Harness 不再作为可安装 Agent 展示；旧会话和用量记录统一标记为“已退役运行时”。
- 工具轨迹会展示宿主管控等级；外部 Agent 的观察模式不会误显示为已被强制策略保护。

<!-- internal-release-notes:end -->

### Core ([v0.1.79](https://github.com/suoak/AionCore/releases/tag/v0.1.79))

#### Features

- **conversation:** recover durable input queues after restart and apply native aionrs injection
- **conversation:** report typed input and cancellation lifecycle states

#### Bug Fixes

- **agent:** preserve terminal usage and completion state across runtime paths

---

## [2.1.74](https://github.com/suoak/AionUi/compare/v2.1.73...v2.1.74) (2026-08-18)

### Desktop

#### Features

- **ui:** project persistent inputs and runtime capabilities (#71)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 输入队列改为由服务端持久化，应用重启后仍可恢复待发送内容和原有顺序。
- 输入框会根据会话能力显示可用模式，轨迹面板会显示工具管控级别和关联执行信息。
- 移除不可用的预览运行时安装入口，历史记录仍可识别并显示为已退役运行时。

<!-- internal-release-notes:end -->

### Core ([v0.1.78](https://github.com/suoak/AionCore/releases/tag/v0.1.78))

#### Features

- **conversation:** add journal-backed persistent input queues and capability contracts
- **conversation:** retire the DeepSeek Harness runtime while preserving historical session compatibility
- **journal:** shard append locks and maintain incremental sequence cursors
- **tools:** expose enforcement levels for native, approval-gate, and observe-only execution

#### Bug Fixes

- **conversation:** preserve team ownership and retired-runtime gates before queue persistence
- **deps:** update aionrs to v0.2.15 and h2 to the patched 0.4.16 release

---

## [2.1.73](https://github.com/suoak/AionUi/compare/v2.1.72...v2.1.73) (2026-08-17)

### Desktop

#### Features

- **conversation:** add trajectory panel and journal host policies (#69)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 对话页新增轨迹面板，可查看会话占用、工具配对、审批策略和压缩保留策略。
- 可在对话内设置审批策略（询问/从不）和压缩保留条数，策略会写入会话记录。
- 重新打开历史对话时，会用会话记录补全消息并合并分页内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.77](https://github.com/suoak/AionCore/releases/tag/v0.1.77))

#### Features

- **conversation:** retire the DeepSeek Harness preview agent and persist journaled host approval/keep-N policies
- **conversation:** expose reconstructible transcript metadata on `/transcript`

---

## [2.1.72](https://github.com/suoak/AionUi/compare/v2.1.71...v2.1.72) (2026-08-17)

### Desktop

#### Bug Fixes

- **chat:** first-turn user bubble dupes and WorkMate usage channel (#66)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复新开对话时用户消息显示两次的问题。
- 用量统计的渠道改为显示 WorkMate，不再显示内部名称 aionui。
- 用量按发给模型的完整请求统计，并避免把已命中缓存的输入重复算进消耗。

<!-- internal-release-notes:end -->

---

## [2.1.71](https://github.com/suoak/AionUi/compare/v2.1.70...v2.1.71) (2026-08-17)

### Desktop

#### Bug Fixes

- **chat:** first-turn user bubble dupes and WorkMate usage channel (#66)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复新开对话时用户消息显示两次的问题。
- 用量统计的渠道改为显示 WorkMate，不再显示内部名称 aionui。
- 用量按发给模型的完整请求统计，并避免把已命中缓存的输入重复算进消耗。

<!-- internal-release-notes:end -->

---

## [2.1.70](https://github.com/suoak/AionUi/compare/v2.1.69...v2.1.70) (2026-08-17)

### Desktop

#### Bug Fixes

- **usage:** keep local stats when backend ledger is empty (#64)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复 Grok 对话完成后用量统计仍为空的问题。
- 用量页在后端账本为空时会保留本机已有记录，避免把真实消耗盖掉。

<!-- internal-release-notes:end -->

### Core ([v0.1.76](https://github.com/suoak/AionCore/releases/tag/v0.1.76))

#### Bug Fixes

- **acp:** record Grok turn_completed usage into the ledger

---

## [2.1.69](https://github.com/suoak/AionUi/compare/v2.1.68...v2.1.69) (2026-08-17)

### Desktop

#### Features

- **usage:** add token usage stats and model trends (#62)

#### Bug Fixes

- **agent:** enable DeepSeek Harness install-and-check (#62)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 新增用量统计，可查看 token 消耗、每日趋势，并按模型、Agent、助手和渠道拆分。
- 修复 DeepSeek Harness 预览版无法点击安装并检测的问题。
- 用量会统计桌面对话、团队、定时任务以及飞书等消息渠道的消耗。
- 保持 CSBU WorkMate 品牌和内网更新通道，未引入停更或外部推广内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.75](https://github.com/suoak/AionCore/releases/tag/v0.1.75))

#### Features

- **usage:** persist completed-turn spend across all sources

---

## [2.1.68](https://github.com/suoak/AionUi/compare/v2.1.67...v2.1.68) (2026-08-16)

### Desktop

#### Bug Fixes

- **core:** pin AionCore v0.1.74 so existing 2.1.62 databases survive the 038/039 renumber

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复从旧版本升级到新版时，本地数据初始化失败、提示迁移状态异常的问题。已有会话和本地数据会保留，无需重装或重置。
- 支持将会话分叉为新对话，切换工作模式时会显示“待生效”而不是立即切换。
- 新增飞书之外的 Slack 和 Discord 通道配置。
- 预览支持保存、Mermaid 缩放，以及 PDF/Office 文档下载。
- 源码管理面板支持多仓库切换；会话列表可标记未读。
- 新版本创建的本地数据在旧版本打开时会给出明确提示。
- 复制按钮会复制整轮回复；资源管理器可复制相对或绝对路径。
- 保持 CSBU WorkMate 品牌和内网更新通道，未引入停更或外部推广内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.74](https://github.com/suoak/AionCore/releases/tag/v0.1.74))

- **db:** remap branded 038/039 collisions so 0.1.70 databases can open

---

## [2.1.67](https://github.com/suoak/AionUi/compare/v2.1.66...v2.1.67) (2026-08-16)

### Desktop

#### Bug Fixes

- **core:** pin AionCore v0.1.73 so merged migrations no longer collide on a fresh database

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 支持将会话分叉为新对话，切换工作模式时会显示“待生效”而不是立即切换。
- 新增飞书之外的 Slack 和 Discord 通道配置。
- 预览支持保存、Mermaid 缩放，以及 PDF/Office 文档下载。
- 源码管理面板支持多仓库切换；会话列表可标记未读。
- 新版本创建的本地数据在旧版本打开时会给出明确提示。
- 复制按钮会复制整轮回复；资源管理器可复制相对或绝对路径。
- 保持 CSBU WorkMate 品牌和内网更新通道，未引入停更或外部推广内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.73](https://github.com/suoak/AionCore/releases/tag/v0.1.73))

- **db:** renumber merged upstream migrations 038/039 so they no longer collide with branded history

---

## [2.1.66](https://github.com/suoak/AionUi/compare/v2.1.65...v2.1.66) (2026-08-16)

### Desktop

#### Bug Fixes

- **preview:** keep mermaid wheel tests on the WorkMate markdown class

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 支持将会话分叉为新对话，切换工作模式时会显示“待生效”而不是立即切换。
- 新增飞书之外的 Slack 和 Discord 通道配置。
- 预览支持保存、Mermaid 缩放，以及 PDF/Office 文档下载。
- 源码管理面板支持多仓库切换；会话列表可标记未读。
- 新版本创建的本地数据在旧版本打开时会给出明确提示。
- 复制按钮会复制整轮回复；资源管理器可复制相对或绝对路径。
- 保持 CSBU WorkMate 品牌和内网更新通道，未引入停更或外部推广内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.72](https://github.com/suoak/AionCore/releases/tag/v0.1.72))

- Retains the session-fork, channel, and Claude 2.1.233 runtime fixes prepared for `2.1.63`.

---

## [2.1.65](https://github.com/suoak/AionUi/compare/v2.1.64...v2.1.65) (2026-08-16)

### Desktop

#### Bug Fixes

- **settings:** restore system-settings diagnostic logs after the upstream sync

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 支持将会话分叉为新对话，切换工作模式时会显示“待生效”而不是立即切换。
- 新增飞书之外的 Slack 和 Discord 通道配置。
- 预览支持保存、Mermaid 缩放，以及 PDF/Office 文档下载。
- 源码管理面板支持多仓库切换；会话列表可标记未读。
- 新版本创建的本地数据在旧版本打开时会给出明确提示。
- 复制按钮会复制整轮回复；资源管理器可复制相对或绝对路径。
- 保持 CSBU WorkMate 品牌和内网更新通道，未引入停更或外部推广内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.72](https://github.com/suoak/AionCore/releases/tag/v0.1.72))

- Retains the session-fork, channel, and Claude 2.1.233 runtime fixes prepared for `2.1.63`.

---

## [2.1.64](https://github.com/suoak/AionUi/compare/v2.1.63...v2.1.64) (2026-08-16)

### Desktop

#### Bug Fixes

- **style:** format crash-recovery modal so the production tag can pass Code Quality

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 支持将会话分叉为新对话，切换工作模式时会显示“待生效”而不是立即切换。
- 新增飞书之外的 Slack 和 Discord 通道配置。
- 预览支持保存、Mermaid 缩放，以及 PDF/Office 文档下载。
- 源码管理面板支持多仓库切换；会话列表可标记未读。
- 新版本创建的本地数据在旧版本打开时会给出明确提示。
- 复制按钮会复制整轮回复；资源管理器可复制相对或绝对路径。
- 保持 CSBU WorkMate 品牌和内网更新通道，未引入停更或外部推广内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.72](https://github.com/suoak/AionCore/releases/tag/v0.1.72))

- Retains the session-fork, channel, and Claude 2.1.233 runtime fixes prepared for `2.1.63`.

---

## [2.1.63](https://github.com/suoak/AionUi/compare/v2.1.62...v2.1.63) (2026-08-16)

### Desktop

#### Features

- **conversation:** surface session fork and deferred mode-switch pending state
- **channel:** add Slack and Discord configuration UI
- **preview:** add save, mermaid pan/zoom, and Office download improvements
- **scm:** add Changes panel with multi-repo switching
- **sidebar:** allow marking a conversation as unread
- **startup:** dedicated dialog for a database created by a newer app
- **chat:** copy the whole AI turn, not just the last text segment
- **explorer:** add copy relative/absolute path actions

#### Bug Fixes

- **preview:** download PDF, DOCX, XLSX, and PPTX
- **explorer:** stop the loadMore loop and re-subscribe rejected watches
- **theme:** parse custom CSS via postcss and keep branded community themes
- **security:** prevent path traversal in image generation MCP tool
- **update:** reject downgrade offers in update check
- **chat:** keep branded update sources and WorkMate identity after the upstream sync
- **branding:** keep WorkMate components, crash recovery, and branded download source after the upstream sync

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 支持将会话分叉为新对话，切换工作模式时会显示“待生效”而不是立即切换。
- 新增飞书之外的 Slack 和 Discord 通道配置。
- 预览支持保存、Mermaid 缩放，以及 PDF/Office 文档下载。
- 源码管理面板支持多仓库切换；会话列表可标记未读。
- 新版本创建的本地数据在旧版本打开时会给出明确提示。
- 复制按钮会复制整轮回复；资源管理器可复制相对或绝对路径。
- 保持 CSBU WorkMate 品牌和内网更新通道，未引入停更或外部推广内容。

<!-- internal-release-notes:end -->

### Core ([v0.1.72](https://github.com/suoak/AionCore/releases/tag/v0.1.72))

#### Features

- **aionrs:** update the branded runtime dependency to v0.2.14
- **conversation:** support forking aionrs conversations
- **session:** report a deferred mode switch as pending instead of observed
- **channel:** add Slack Socket Mode and Discord Gateway plugins
- **db:** dedicated startup stage for a database created by a newer app
- **sidebar:** add user_order ordering base and sidebar grouping API

#### Bug Fixes

- restore direct CLI Team MCP capabilities
- **session:** retry claude session-title generation with timeout and observability
- **antigravity:** parse TSV output from `agy models`
- **conversation:** tell the client when a turn is cancelled before its agent exists
- **cli-version:** deliver the version-drift notice, and stop it reading as an error
- **agent:** stop the idle scanner from killing agents with live background tasks
- **runtime:** bump verified ACP registry pins and CLI versions
- **cli:** bump verified Claude Code to 2.1.233

---

## [2.1.62](https://github.com/suoak/AionUi/compare/v2.1.61...v2.1.62) (2026-08-15)

### Desktop

#### Features

- **chat:** load full retained tool output in the conversation UI (#49)
- **chat:** consume the AionCore journal transcript as chat history (#50)
- **chat:** reconstruct messages from journal content and declared limits (#52)
- **chat:** honor compacted journal tool results (#53)
- **conversation:** surface session fork and deferred mode-switch pending state
- **channel:** add Slack and Discord configuration UI
- **preview:** add save, mermaid pan/zoom, and Office download improvements
- **scm:** add Changes panel with multi-repo switching
- **sidebar:** add unread marking and keep branded community themes

#### Bug Fixes

- **chat:** tolerate missing ACP tool titles and isolate render crashes (#51)
- **chat:** do not join Windows absolute paths onto the workspace (#54)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 会话历史改为以服务端日志为准，刷新后仍能恢复完整对话和工具结果。
- 超大工具输出可在界面中查看全文，过旧的结果会显示摘要。
- 修复工具卡片缺少标题时可能白屏的问题。
- 修复 Windows 下本地文件路径被错误拼接导致无法打开的问题。

<!-- internal-release-notes:end -->

### Core ([v0.1.70](https://github.com/suoak/AionCore/releases/tag/v0.1.70))

#### Features

- **conversation:** derive a host transcript from the canonical journal
- **conversation:** host tool pre/post-execute pipeline around agent results
- **agent:** drive lifecycle from declared handshake behavior policy
- **conversation:** compact older tool results and replay surface tokens
- **conversation:** fail-closed approval audit and model-visible journal invariant

---

## [2.1.61](https://github.com/suoak/AionUi/compare/v2.1.60...v2.1.61) (2026-08-14)

### Desktop

#### Features

- **agents:** add the DeepSeek Harness Preview integration with provider-driven model selection (#47)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 新增 DeepSeek Harness 预览 Agent，可使用已配置的 DeepSeek 服务及其启用模型。
- 支持在 Agent 设置页显式安装运行组件，并展示安装进度和健康状态。
- 切换模型时会重建 Agent 内部会话，界面会提前提示相关影响。

<!-- internal-release-notes:end -->

### Core ([v0.1.69](https://github.com/suoak/AionCore/releases/tag/v0.1.69))

#### Features

- **runtime:** add a versioned DeepSeek Harness installer
- **agents:** add the DeepSeek Harness Preview agent with provider-driven model selection
- **conversation:** govern large tool output with scoped spill storage
- **conversation:** add a canonical event journal and replay projection

---

## [2.1.60](https://github.com/suoak/AionUi/compare/v2.1.59...v2.1.60) (2026-08-11)

### Desktop

#### Bug Fixes

- **browser:** make the built-in browser MCP reliable, offline-ready, and clearly named (#43)
- **tray:** initialize the selected language before creating the native tray menu (#44)
- **models:** prefill the default CSBU API request address in the add-model form (#45)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 优化应用内浏览器工具，统一名称并解决首次使用可能连接失败的问题。
- 修复中文界面下托盘右键菜单仍显示英文的问题。
- 添加模型时，默认选择 CSBU API 后会自动填写请求地址。

<!-- internal-release-notes:end -->

---

## [2.1.59](https://github.com/suoak/AionUi/compare/v2.1.58...v2.1.59) (2026-08-10)

### Desktop

#### Features

- **branding:** refresh the application icon across desktop, mobile, and PWA assets (#39)
- **updater:** prefer the signed CSBU intranet update feed with a GitHub fallback (#40)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 全面更新应用图标，在桌面端、移动端和网页端提供更清晰统一的品牌视觉。
- 正式版本优先使用内网自动更新服务；内网服务暂不可用时继续使用原有更新通道。

<!-- internal-release-notes:end -->

---

## [2.1.58](https://github.com/suoak/AionUi/compare/v2.1.57...v2.1.58) (2026-08-10)

### Desktop

#### Bug Fixes

- **grok:** preserve encoded artifact paths when opening generated images (#35)
- **tray:** synchronize native menu labels with the selected application language (#36)
- **update:** keep release notes available and provide a localized fallback (#37)

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 修复 Grok 生成图片无法打开的问题，并更新 Grok 运行组件。
- 托盘右键菜单现在会跟随应用语言显示。
- 改进更新说明的加载、保留和缺省提示。

<!-- internal-release-notes:end -->

### Core ([v0.1.68](https://github.com/suoak/AionCore/releases/tag/v0.1.68))

#### Bug Fixes

- **grok:** update the managed package version to 1.0.0

---

## [2.1.57](https://github.com/suoak/AionUi/compare/v2.1.56...v2.1.57) (2026-08-10)

### Desktop

#### Features

- **browser:** add token-protected agent browser control and browser data management
- **conversation:** add conversation forks, question prompts, terminal output cards, and message anchors
- **preview:** adopt preview v2 with refresh tracking, larger-file safeguards, and browser tabs
- **scm:** add source-control status and repository actions in the workspace
- **team:** add team activity feeds, controls, and task status views

#### Bug Fixes

- **image:** restrict image generation file access to the active workspace
- **branding:** preserve CSBU WorkMate update sources, application identity, storage prefixes, and localized product names
- **messages:** retain local file aliases while integrating upstream message and retry behavior

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 新增浏览器协作、会话分叉、终端输出、源码管理和团队活动能力。
- 升级文件预览体验，并加强大文件、图片访问和浏览器控制安全性。
- 保留现有品牌、更新通道、模型配置及本地功能兼容性。

<!-- internal-release-notes:end -->

### Core ([v0.1.67](https://github.com/suoak/AionCore/releases/tag/v0.1.67))

#### Features

- **skills:** preserve the CSBU WorkMate workspace skill path
- **scm:** add repository monitoring and source-control operations
- **session:** support user-installed Claude and Codex with shared version-drift handling

#### Bug Fixes

- **project:** preserve real-case absolute workspace paths
- **runtime:** update the branded aionrs dependency to v0.2.13

---

## [2.1.56](https://github.com/suoak/AionUi/compare/v2.1.55...v2.1.56) (2026-08-10)

### Desktop

#### Features

- **updater:** improve update guidance and release policy (#32)
- **about:** refine the product attribution as developed and maintained by the Cybersecurity Operations Management Department (#32)

#### Upstream Sync

- **browser:** add agent-controlled in-app browsing through a token-protected, single-target CDP bridge
- **conversation:** add message-level conversation forks, first-class questions, terminal output cards, and detached command handling
- **preview:** adopt reference-based preview I/O, refresh/watch signaling, file-size gates, stable tab identity, and browser tabs
- **scm:** add multi-repository source-control discovery and changes panels
- **team:** add the activity board and task/mailbox activity feed
- **security:** reject image-generation workspace path traversal and clear browser session data through the main-process bridge

#### 内网更新说明

<!-- internal-release-notes:start -->

**由运营管理部提供**

- 优化版本更新提示、更新策略和更新入口。
- 明确产品由网络安全运营管理部开发和维护。

<!-- internal-release-notes:end -->

---

## [2.1.55](https://github.com/suoak/AionUi/compare/v2.1.54...v2.1.55) (2026-08-09)

### Desktop

#### Bug Fixes

- **update:** restore the visible update entry and global update notification flow (#30)

---

## [2.1.54](https://github.com/suoak/AionUi/compare/v2.1.53...v2.1.54) (2026-08-09)

### Desktop

#### Features

- **lark:** add beginner-friendly Lark Assistant setup and managed CLI updates (#24)
- **models:** add CSBU API and 锐擎 API presets, and rename the generic entry to New API 网关 (#26)
- **about:** add formal producer attribution for 网络安全运营管理部 (#27)

#### Bug Fixes

- **office:** use the `suoak/OfficeCLI` installer consistently across desktop, backend, and web guidance (#28)
- **explorer:** hide `.csbu-workmate` and legacy `.aionrs` internal workspace directories (#25)

### Core ([v0.1.66](https://github.com/suoak/AionCore/releases/tag/v0.1.66))

#### Features

- **skills:** migrate managed workspace skills to `.csbu-workmate/skills` while preserving legacy compatibility

#### Runtime

- bundle `suoak/aionrs` v0.2.12 with branded project-skill discovery and legacy fallback

---

## [2.1.53](https://github.com/suoak/AionUi/compare/v2.1.52...v2.1.53) (2026-08-08)

### Desktop

#### Bug Fixes

- **ci:** harden Windows installer smoke tests (#21)
- **ci:** isolate Windows installer smoke validation (#22)

### Core ([v0.1.65](https://github.com/suoak/AionCore/releases/tag/v0.1.65))

#### Bug Fixes

- **aionrs:** improve provider recovery

---

## [2.1.52](https://github.com/suoak/AionUi/compare/v2.1.51...v2.1.52) (2026-08-07)

### Desktop

#### Features

- **updater:** add Ed25519-verified automatic updates through GitHub Releases (#19)

#### Bug Fixes

- **renderer:** support previewing and downloading generated images outside the workspace (#18)

---

## [2.1.51](https://github.com/suoak/AionUi/compare/v2.1.50...v2.1.51) (2026-08-05)

### Desktop

#### Bug Fixes

- **team:** use the current CSBU WorkMate brand icon when creating teams (#16)

### Core ([v0.1.64](https://github.com/suoak/AionCore/releases/tag/v0.1.64))

#### Bug Fixes

- **conversation:** use CSBU WorkMate branded automatic workspace names while accepting legacy Aionrs paths

#### Runtime

- bundle `suoak/aionrs` v0.2.10 with bounded rate-limit retries and PowerShell UTF-8 handling

---

## [2.1.50](https://github.com/suoak/AionUi/compare/v2.1.49...v2.1.50) (2026-08-04)

### Desktop

#### Features

- **conversation:** tag agent-derived conversation titles for automatic naming
- **preview:** migrate PDF and Office preview loading to managed file references
- **conversation:** add a message anchor rail with search entry
- **explorer:** add reveal-in-folder support on desktop
- **update:** make manual update checks CDN-authoritative

#### Bug Fixes

- **desktop:** improve crash recovery and Windows installer reliability
- **build:** preserve correct Windows executable metadata
- **chat:** render Codex image-generation output
- **renderer:** require a second confirmation before rebuilding the database
- **skills:** prioritize the Lark integration in official skills
- **branding:** normalize upstream startup copy for CSBU WorkMate
- **runtime:** reconcile self-healed installation failures before alerting
- **office-preview:** degrade gracefully when file watching is unavailable

### Core ([v0.1.63](https://github.com/suoak/AionCore/releases/tag/v0.1.63))

#### Bug Fixes

- **office:** discover OfficeCLI installed under the legacy Windows Programs directory
- **office:** retain bounded installer diagnostics when automatic installation fails

---

## [2.1.49](https://github.com/suoak/AionUi/compare/v2.1.48...v2.1.49) (2026-08-03)

### Desktop

#### Bug Fixes

- **build:** restore Electron 37 compatibility after Electron 42 broke native-module rebuilds on macOS and Linux ARM64

### Core ([v0.1.60](https://github.com/suoak/AionCore/releases/tag/v0.1.60))

- Retains the Lark Work Assistant and Agent stability fixes introduced with the `2.1.48` source release.

---

## [2.1.48](https://github.com/suoak/AionUi/compare/v2.1.47...v2.1.48) (2026-08-03)

### Desktop

#### Bug Fixes

- **agent:** enforce bounded tool-output transport and prevent renderer teardown races from crashing conversations
- **preview:** open generated Grok and Codex image/file references through managed local-file links
- **desktop:** enable close-to-tray by default, hide the dormant desktop-pet module, and persist local crash diagnostics
- **branding:** use the current WorkMate assistant icon and remove the legacy AionUi theme screenshot

#### Build System

- **desktop:** update Electron to 42.7.1

### Core ([v0.1.60](https://github.com/suoak/AionCore/releases/tag/v0.1.60))

#### Features

- **assistant:** add the default-enabled Lark Work Assistant backed by the progressive `lark` skill

#### Bug Fixes

- **acp:** cap oversized tool and permission payloads before desktop streaming
- **grok:** preserve generated-image file references while removing inline base64 payloads
- **codex:** trust WorkMate-provisioned temporary workspaces while retaining warnings for user projects
- **process:** improve subprocess-exit diagnostics

#### Runtime

- update the bundled Codex CLI to 0.145.0

---

## [2.1.47](https://github.com/suoak/AionUi/compare/v2.1.46...v2.1.47) (2026-08-02)

### Desktop

#### Features

- **skills:** add CSBU SkillHub as the official online skill source
- **skills:** support browsing, installation, source display and manual updates
- **skills:** preserve installed copies when SkillHub or remote skills are unavailable

### Core ([v0.1.59](https://github.com/suoak/AionCore/releases/tag/v0.1.59))

#### Features

- **skills:** add fixed CSBU SkillHub registry integration
- **skills:** validate downloaded packages, manifests, file sizes and SHA-256 hashes
- **skills:** persist per-user registry provenance and update state

#### Bug Fixes

- **db:** export the skill registry installation model
- **skills:** keep installation handlers sendable
- **skills:** satisfy strict route Clippy checks

---

## [2.1.46](https://github.com/iOfficeAI/AionUi/compare/v2.1.45...v2.1.46) (2026-08-03)

### Desktop

#### Features

- **update:** make manual update check CDN-authoritative (#3830)
- **conversation:** add a message anchor rail with a search entry point (#3824)
- **explorer:** add reveal-in-folder context menu (Electron only) (#3820)

#### Bug Fixes

- **startup:** stop misreporting slow backend startup as broken installation (#3831)
- **runtime:** reconcile self-healed install-integrity failures before alerting (#3828)
- **guid:** stop a CLI agent's first turn from using the aionrs provider model (#3827)
- **conversation:** make Antigravity conversations usable in the UI (#3812)
- **preview:** restore multi-tab when opening files from explorer (#3821)
- **office-preview:** degrade gracefully on FILE_WATCH_UNAVAILABLE (#3819)

### Core ([v0.1.57](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.57))

#### Features

- **agent:** add Antigravity (agy CLI) as a direct-CLI agent (#741)
- **fs:** add /api/fs/reveal endpoint (resolve pe-ref + show in folder) (#754)
- **session:** make background work visible — live progress cards and out-of-turn delivery (#758)

#### Bug Fixes

- **conversation:** apply a cancel that arrives while the agent is still building (#747)
- **db:** widen migration-030 pre-repair gate to any pre-030 start point (#756)
- **file-watch:** degrade gracefully when watcher init fails instead of killing backend (#751)
- **file:** strip verbatim \\?\ prefix from non-browse path outputs (#736)
- **process:** reap tool subprocesses that left the process group (#753)
- **runtime:** retry transient bundled-node activation copy and reclassify persistent I/O failures (#760)
- **server:** emit AIONCORE_READY marker once serving begins (#761)

---

## [2.1.45](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.44...v2.1.45) (2026-08-01)

### Desktop

#### Bug Fixes

- **branding:** update WorkMate agent identity
- **settings:** stabilize Windows system page

### Core ([v0.1.56](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.56))

#### Features

- **project:** hide OS-junk and VCS-internal noise from listings (#727)

#### Bug Fixes

- **agents:** persist the catalog the availability probe already fetched (#735)
- **ai-agent:** token usage for the direct-CLI backends (claude / codex) (#733)
- **conversation:** request plaintext thinking from claude, drop blank thought cards (#731)
- **project/monitor:** attribute watched-subdir events to parent so tree reflects directory delete/rename (#734)
- **session:** settle cancelled workflows and stop per-turn pump state leaking across turns (#732)
- **team:** derive team capability from probed MCP transports, not a stored veto (#725)

---

## [2.1.44](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.43...v2.1.44) (2026-07-30)

### Desktop

#### Features

- **skills:** add file browser to detail page (#3683)
- **search:** filename search + chat-ref (#3784)

#### Bug Fixes

- **preview:** restore file rendering for Explorer opens (#3786)
- **tray:** honor close-to-tray on custom title-bar close (#3717)

### Core ([v0.1.55](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.55))

#### Features

- **agents:** add omp (Oh My Pi) builtin ACP agent (#717)
- **project:** fs/search filename search vertical (#720)

#### Bug Fixes

- **auth:** make legacy-app-to-AionPro data adoption a one-shot event (#716)
- **db:** pre-migration repair for migration-030 startup-blocking CHECK failures (#724)
- prevent silent encryption-key rotation on migration upgrade (ELECTRON-3T0) (#722)
- **project:** add temporary fs/resolve command for preview file paths (#723)
- **session:** carry tool input on permission events so the approval card shows what is being approved (#715)

---

## [2.1.43](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.42...v2.1.43) (2026-07-29)

### Desktop

#### Features

- **conversation:** restore agent-reported context usage indicator for ACP conversations (#3772)
- **explorer:** sort tree children directories-first (#3775)
- **explorer:** project-scoped Explorer replacing workspace tree (#3763)
- **team:** thread teammate warmup status and trigger to model selector
- **team:** add warmup click-to-wake tooltip copy for all locales
- **team:** add manual warmup entry to AcpModelSelector read-only pill

#### Bug Fixes

- **pet:** source enable switch initial state from authoritative value (#3777)
- **conversation:** persist ThoughtDisplay elapsed timer across conversation switches (#3774)
- **webui:** implement dialog.showOpen so file and folder pickers work (#3766)

#### Refactoring

- **webui:** reduce redundant API refetch and drop dead front-end fs accessors (#3768)

#### Styling

- **team:** apply oxfmt formatting to warmup selector changes

### Core ([v0.1.54](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.54))

#### Features

- multi-account user scope isolation (#669)
- **project:** Project Explorer backend (runtime, WS monitor, HTTP) (#701)
- **scripts:** carry aionrs changelog into the bump PR (#703)

#### Refactoring

- **acp:** upgrade agent-client-protocol SDK 0.11.1 -> 2.0.0 (#708)

---

## [2.1.42](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.41...v2.1.42) (2026-07-28)

### Desktop

#### Features

- **skills:** explain delete scope in skill delete confirm dialogs (#3761)
- **assistant:** show quick-chat button on enabled tab rows (#3748)
- **tray:** left-click tray icon toggles show/hide on Windows/Linux (#3726)
- **permissions:** submit permission decision in one click for one-off options (#3686)

#### Bug Fixes

- **startup:** skip mkdir for pre-existing backend startup directories (#3759)
- **i18n:** soften empty-turn needs-auth copy and add token-limit tip (#3751)
- **conversation:** wrap long unbroken url/path in user message bubble (#3727)

### Core ([v0.1.53](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.53))

#### Features

- **agents:** add MiMo Code builtin ACP agent (#700)

#### Bug Fixes

- **acp:** tolerate CodeBuddy dialect and stop misreporting empty turns as needs-auth (#692)
- **ai-agent:** resolve cron full-auto mode to backend-native YOLO (ELECTRON-3RQ) (#699)
- **session:** force-kill direct-CLI turns on UserCancelTimeout (#702)
- **session:** preserve codex's real error when systemError precedes the terminal (#694)
- **team:** converge run-scoped wakes into a run at the enqueue choke-point (#690)
- **team:** dispatch native slash commands as bare command turns (#696)

---

## [2.1.41](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.40...v2.1.41) (2026-07-24)

### Desktop

#### Features

- **notification:** notify on agent turn completion when window is unfocused (desktop) (#3715)
- **shortcuts:** add common UI bindings (#3675)

#### Bug Fixes

- **team:** extend ITeamRunEvent.source with system_lifecycle (#3721)

### Core ([v0.1.52](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.52))

#### Features

- **project:** wire project-bind side branch into owner creation (#676)

#### Bug Fixes

- **agent:** unify CLI probe pipeline with classified failures and adaptive slow-probe recheck (#678)
- **channel:** quiet WeChat poll log noise with state-transition logging and exponential backoff (#683)
- **process:** allow whitespace in workspace cwd segments (#674)
- **session:** restore codex slash commands + recover dead resume anchors on the direct-CLI path (#679)
- **team:** converge system/lifecycle wakes into a team run (#680)

---

## [2.1.40](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.39...v2.1.40) (2026-07-23)

### Desktop

#### Features

- **session-port:** CSBU WorkMate frontend support for the direct-CLI claude/codex session path (#3572)
- **assistants:** support reordering enabled assistants (#3696)
- **permissions:** redesign request panel (#3676)
- **team:** dormant teammate UI with lazy warmup and per-member retry-start (#3712)
- **desktop:** support image avatars for custom agents (#3667)
- **cron:** add scheduled-task action to history (#3674)
- **team:** show running state in sidebar (#3666)

#### Bug Fixes

- **i18n:** add discoverability hints to input placeholders (#3658)
- **chat:** restore ACP file change panels (#3665)
- **chat:** bound HorizontalFileList to conversation width to prevent overflow (#3659)
- **update:** allow minimizing active downloads (#3663)

### Core ([v0.1.51](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.51))

#### Features

- **project:** add project-bind foundation (db + csbu-workmate-project) (#672)
- **session-port:** route claude/codex through the direct-CLI SessionAgentTask (#609)
- **team:** leader-only warmup with lazy teammate wakeup and per-member attach (#670)

#### Bug Fixes

- **acp:** harden grok startup environment and npx recovery (#662)
- **cron:** use host timezone for conversation cron (#652)
- **skills:** repair butler cron and doc drift (2026-07-22 audit) (#664)
- **system:** release keep-awake on shutdown (#666)

---

## [2.1.39](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.38...v2.1.39) (2026-07-21)

### Desktop

#### Features

- **settings:** configure model capabilities (#3639)
- **settings:** promote Kimi/Moonshot placement in platform and agent lists (#3629)
- **feedback:** route-aware module preselection and ask-the-butler chip on error surfaces (#3626)
- **github:** automated issue/PR/discussion triage to module owners (#3631)
- **github:** post claim invitation when an issue is labeled bonus (#3649)

#### Bug Fixes

- **startup:** stop false "local data repair failed" alarm from concurrent startup (#3650)
- **conversation:** show sign-in hint for empty ACP turns needing auth (#3644)
- **workspace:** stable file tree — expand state, search, preview panel (#3642)
- **agent-settings:** hide launch path for npx agents and fix repair-panel status banner (#3641)
- **settings:** keep agent repair panel mounted during background revalidation (#3624)
- **preview:** render distinct heading texts in markdown preview (#3630)
- **chat:** restore arrow-up icon on send buttons (#3627)
- **github:** never auto-assign bonus-labeled issues in triage workflow (#3647)
- **github:** use English-only module dropdown with exact-match triage parsing (#3636)

### Core ([v0.1.50](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.50))

#### Features

- **assets:** update Kimi logo to official brand mark (#646)
- **provider:** add per-model capability settings

#### Bug Fixes

- **acp:** bound config RPC timeout and release lease without tearing down connection (#654)
- **agent:** reflect auth failures from real turns into agent availability (#655)
- **agent:** reject and clear launch-path override for npx-bridged agents (#651)
- **agent:** surface sign-in hint on empty ACP turns from auth-gated agents (#653)
- **ai-agent:** enable official kimi k2.7 code image input
- **conversation:** rebuild aionrs sessions from persisted runtime permission (#661)
- **db:** prevent duplicate migration versions
- **provider:** preserve automatic vision detection
- **startup:** make concurrent aioncore startup safe over one data directory (#657)
- **ci:** validate migrations against latest release

---

## [2.1.38](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.37...v2.1.38) (2026-07-20)

### Desktop

#### Features

- **guid:** task-oriented default prompts with refined suggestion styling (#3622)
- **guid:** expand assistant more dropdown into responsive multi-column panel (#3621)
- **settings:** add agent and assistant search (#3616)

#### Bug Fixes

- **system:** let backend own keep-awake blocker (#3620)
- **installer:** run arch check before registry mutation (#3619)
- **team:** treat idle-stopped session as recoverable, not a draft-box block (#3618)
- **settings:** hide agent search on mobile (#3617)

### Core ([v0.1.49](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.49))

#### Features

- **agents:** sync ACP Registry integrations (#637)
- **ai-agent:** use responses api for gpt-5.6
- **config:** add conversation rename command (#638)
- **idle:** extend idle-cleanup timeouts and make them env-configurable (#643)

#### Bug Fixes

- **ai-agent:** ignore max token limits for csbu-workmate requests
- **system:** apply keep-awake client preference (#642)
- **team:** broadcast Stopped status on idle-cleanup team reclaim (#640)

---

## [2.1.37](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.36...v2.1.37) (2026-07-18)

### Desktop

#### Bug Fixes

- **renderer:** keep team elapsed timer continuous across remount (#3612)
- **bridge:** accept void-param invokes after JSON serialization (#3611)

---

## [2.1.36](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.35...v2.1.36) (2026-07-17)

### Desktop

#### Features

- **ui:** standardize drag-to-reorder UX for team tabs and pinned conversations (#3606)
- **ui:** add search to skills/MCP submenus and assistant default selects (#3605)
- **skills:** skill detail page with assistant attachment (#3604)
- **skills:** add batch delete for custom skills (#3600)
- **cron:** add queue protection and custom schedules (#3552)

#### Styling

- **skills:** soften batch-mode selected card state (#3603)

### Core ([v0.1.48](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.48))

#### Features

- **agents:** add Pi coding agent as builtin ACP agent (#618)
- **ai-agent:** route image attachments by model capability
- **aionrs:** inline image attachments for Aion CLI
- **team:** add CLI fallback collaboration transport (#629)

#### Bug Fixes

- **acp:** confirm legacy mode/model on ACK instead of awaiting observed update (#635)
- **agents:** honor login PATH and validate builtin CLIs (#622)
- **ai-agent:** pin image-capable aionrs revision
- **assistant:** canonicalize rule file storage (#625)
- **assistant:** stop legacy override sync from clobbering user toggles (#634)

#### Code Refactoring

- **runtime:** remove legacy Bun runtime support (#623)

---

## [2.1.35](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.34...v2.1.35) (2026-07-14)

### Desktop

#### Bug Fixes

- **renderer:** restrict message file marker parsing (#3590)
- **conversation:** handle busy send conflicts (#3589)
- **packaging:** verify bundled resources from manifest (#3587)
- **feedback:** attach team route context
- **startup:** classify assistant bootstrap failures (#3583)

### Core ([v0.1.47](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.47))

#### Features

- **cron:** deduplicate and protect scheduled executions (#601)
- **diagnostics:** expand feedback runtime evidence (#612)

#### Bug Fixes

- **assistant:** skip dirty assistant bootstrap records (#615)
- **managed-resources:** emit bundled resource manifest (#617)

---

## [2.1.34](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.33...v2.1.34) (2026-07-13)

### Desktop

#### Bug Fixes

- **team:** show accepted team work as processing (#3576)
- **conversation:** prevent queue drain from racing backend idle state (#3571)

### Core ([v0.1.46](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.46))

#### Bug Fixes

- **acp:** normalize Codex full-access mode (#608)
- **butler:** correct three breaking field mismatches + update rule to CLI model (#607)

---

## [2.1.33](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.32...v2.1.33) (2026-07-11)

### Desktop

#### Bug Fixes

- **build:** align Codex installer verifier (#3561)

---

## [2.1.32](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.31...v2.1.32) (2026-07-10)

### Desktop

#### Bug Fixes

- **i18n:** update Russian localization (#3541)

#### Features

- **i18n:** add French locale (#2731)
- **guid:** move mobile home input controls into a + action sheet (#3554)
- **team:** add manual teammate management (#3532)
- **conversation:** rework model selector into a two-level menu (#3550)
- **conversation:** rework message queue into a send draft box (#3547)

#### Refactoring

- **conversation:** fold draft box help into the mode toggle (#3553)

### Core ([v0.1.45](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.45))

#### Features

- **ai-agent:** adapt to aionrs v0.2.2 config changes
- **cli:** add agent-facing config and diagnose commands (#595)

#### Bug Fixes

- **ai-agent:** cap provider health check tokens
- **ai-agent:** set default aionrs thinking cli args
- **model_fetcher:** extract first key from multi-line api_key for HTTP requests (#593)
- **runtime:** update Claude ACP package (#599)
- **runtime:** update managed Codex ACP package (#598)
- stop defaulting aionrs max tokens

---

## [2.1.31](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.30...v2.1.31) (2026-07-08)

### Desktop

#### Bug Fixes

- **installer:** harden Windows failure reporting and self-lock handling (#3533)
- prepare backend startup directories (#3536)
- **settings:** avoid Arco tooltip crash in skills page (#3535)

#### Features

- **feedback:** attach core diagnostics to reports (#3529)
- **settings:** assistant editor and settings UI polish (#3528)

### Core ([v0.1.44](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.44))

#### Features

- **agent:** use aionrs runtime env API (#586)
- **ai-agent:** surface upstream 429 body in AgentSendError detail (#591)
- **system:** add feedback diagnostics report (#585)

#### Bug Fixes

- **agent:** preserve ACP error cause detail (#581)
- **skills:** correct csbu-workmate-config butler skill drift (2026-07) (#584)
- use provider and model protocol to determine llm request

---

## [2.1.30](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.29...v2.1.30) (2026-07-06)

### Desktop

#### Bug Fixes

- wrong OpenAI SDK param name, throttle cleanup leak, missing alt text (#3512)
- **installer:** harden Windows NSIS update failure handling (#3523)

#### Features

- **guid:** add slash command menu (#3524)
- **assistant:** add thought level defaults to assistant UI (#3522)
- **settings:** add inline link to model config when no image model is available
- **settings:** default to the Agents tab when opening settings

#### Refactoring

- **settings:** describe skill origins per tab instead of per-card badges
- **settings:** split skills/tools entries and unify page header paradigm

#### Styling

- **settings:** match agent availability filter to assistant home tabs

### Core ([v0.1.43](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.43))

#### Features

- **assistant:** persist thought-level defaults (#574)

#### Bug Fixes

- **agent:** project available commands in management rows (#579)
- **assistant:** filter generated assistants by installed agents (#578)
- **cron:** enforce full-auto mode for scheduled tasks (#576)

---

## [2.1.29](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.28...v2.1.29) (2026-07-03)

### Desktop

#### Bug Fixes

- **assistant:** use management catalog for editor engines (#3511)
- **cron:** improve scheduled task conversation history (#3510)
- show unchecked agents and rotate frontend logs by message date (#3507)
- **assistant:** return to My Assistants after duplicating/creating

#### Features

- **assistant:** promote assistants to a top-level sidebar entry
- **assistant:** unify selection-list ordering, keep CLI agents on top
- **assistant:** rebuild management page into My / Official tabs
- **assistant:** reword official read-only banner and make copy link inline
- **assistant:** custom-empty state, return-to-official on save, field polish

#### Refactoring

- **layout:** move conversation search into the titlebar toolbar

#### Styling

- **assistant:** apply oxfmt formatting to assistant home components

### Core ([v0.1.42](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.42))

#### Bug Fixes

- **agent:** align unchecked availability with team runtime selection (#571)
- **agent:** avoid full availability refresh on reads (#566)
- **cron:** preserve existing conversation jobs across lifecycle changes (#572)
- **mcp:** support aionrs config path subcommand with legacy fallback (#568)
- preserve ACP config catalogs on resume (#570)
- preserve Linux GLIBC baselines (#573)

#### Features

- **assistant:** 官方助手默认关闭 + 固定顺序 + 一次性重置迁移 (#567)

---

## [2.1.28](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.27...v2.1.28) (2026-07-02)

### Desktop

#### Bug Fixes

- **i18n:** resolve main locale gaps (#3503)
- **startup:** confirm corrupted database rebuild (#3502)
- **team:** pass capabilities to team chat send box (#3501)
- **runtime:** coordinate foreground leases and runtime ensure (#3497)
- **cron:** lock team cron task editing (#3496)
- **desktop:** support dated frontend log layout (#3495)
- **assistant:** render empty avatars consistently (#3493)
- **cron:** support team context job navigation (#3492)
- **acp:** dedupe runtime option requests (#3490)
- **assistant:** correct engine section badge tone to warning
- **cron:** sync manual task assistant selection (#3485)
- **desktop:** wait for macOS update install readiness (#3484)

#### Features

- **i18n:** add Persian (fa-IR) locale support (#3284)
- **i18n:** add complete Spanish (es-ES) translation (#3402)
- **conversation:** keep batch-selection panel pinned while scrolling
- **conversation:** keep project folder header sticky while scrolling
- **conversation:** reveal active conversation by expanding its section and folder
- **conversation:** surface session skills in slash command menu

### Core ([v0.1.41](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.41))

#### Bug Fixes

- **assistant:** normalize avatar storage and identity (#558)
- **conversation:** derive assistant runtime type from metadata (#555)
- **conversation:** partition temp workspaces and logs by date (#560)
- **cron:** apply custom assistant rules in scheduled runs (#495)
- **cron:** lock team cron execution mode (#562)
- **cron:** route skill scheduling through helper (#553)
- **database:** require explicit corrupted database recovery (#563)
- resolve ACP backends from metadata (#559)
- **runtime:** harden managed Node command resolution (#565)
- **runtime:** protect active ACP tasks from idle cleanup (#561)
- **skill:** raise import size limits (#564)
- **skills:** correct CSBU WorkMate Butler skill drift against current backend (#557)

---

## [2.1.27](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.26...v2.1.27) (2026-06-30)

### Desktop

#### Bug Fixes

- **team:** reconcile stale run state (#3480)
- **cron:** preserve scheduled task conversations (#3479)
- **cron:** restore scheduled conversations to history (#3478)
- **mcp:** isolate backend cwd for stdio tools (#3476)
- **agent:** show ACP model descriptions (#3463)

### Core ([v0.1.40](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.40))

#### Features

- **team:** add run state snapshot endpoint (#549)

#### Bug Fixes

- **acp:** preserve selectors for partial config snapshots (#548)
- **cron:** restore create command heading (#547)
- **cron:** run jobs through conversation service (#546)
- **skills:** repair butler endpoint drift + add cron scheduling (#550)
- **windows:** handle runtime process lifecycle

---

## [2.1.26](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.25...v2.1.26) (2026-06-29)

### Desktop

#### Bug Fixes

- **agent:** tighten repair save and test flow (#3470)
- **guid:** remember last selected assistant (#3468)
- **assistant:** prefer runtime config options for defaults (#3466)
- **conversation:** restore team chat full width (#3464)
- **fs:** pass workspace roots to local fs routes (#3451)

#### Styling

- **settings:** clean up assistant card more-button

### Core ([v0.1.39](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.39))

#### Bug Fixes

- **agent:** adapt aionrs compat API (#528)
- **agent:** guard internal Aion CLI command overrides (#538)
- **app:** reuse conversation service for channel messages (#531)
- **assistant:** preserve builtin override selections (#535)
- **file:** trust local workspace roots for fs routes (#527)

---

## [2.1.25](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.24...v2.1.25) (2026-06-26)

### Desktop

#### Features

- **assistant:** add TalkToButler entry-point infrastructure
- **cron:** add create-via-chat path to scheduled tasks page
- **cron:** use TalkToButlerButton for create + align button styles
- **feedback:** add "solve via chat" to bug report
- **settings:** wire "via chat" into create/add flows
- **web-host:** remove single-chat team upgrade path (#3441)

#### Bug Fixes

- **avatar:** prevent local avatar path rendering (#3439)
- **conversation:** make chat width fluid (#3436)
- **cron:** consume create-via-chat prefill only once per navigation
- **desktop:** classify agent metadata cache repair failures (#3450)
- **guid:** improve dark-mode contrast for inactive agent selector labels (#3430)
- **guid:** load runtime catalog from agent metadata (#3440)
- **guid:** remove static codex runtime catalog (#3443)
- **guid:** resolve assistant skill defaults from config (#3445)
- **guid:** stop showing stale Codex model fallback (#3432)
- **installer:** verify bundled resources (#3444)
- **linux:** align desktop icon name (#3449)
- **settings:** clarify custom agent acp requirement (#3448)

#### Refactoring

- **cron:** hide conversation header entry when no scheduled task exists

### Core ([v0.1.38](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.38))

#### Features

- remove single-chat team upgrade path (#524)

#### Bug Fixes

- **agent:** expose runtime catalogs from metadata (#523)
- **assistant:** expose auto-inject skills and preserve assistant rules (#525)
- repair invalid UTF-8 agent metadata cache fields (#526)
- **skills:** sync CSBU WorkMate Butler skills + rule with current backend (#520)

---

## [2.1.24](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.23...v2.1.24) (2026-06-25)

### Desktop

#### Features

- **agent:** connection testing and assistant availability surfacing (phase 2) (#3395)
- **conversation:** add cursor message pagination (#3422)

#### Bug Fixes

- **conversation:** localize structured agent errors (#3426)
- **desktop:** repair legacy database handoff startup (#3423)
- **release:** restore mac zip artifacts (#3415)
- **settings:** prevent capabilities tab flicker (#3414)

### Core ([v0.1.37](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.37))

#### Features

- **agent:** detect availability via session/new probe and assistant-first identity (#500)
- **conversation:** add cursor pagination for messages (#515)

#### Bug Fixes

- **agent:** classify ACP and provider errors (#518)
- **aionrs:** adapt runtime guard config (#510)
- **conversation:** recover dead ACP turns after agent process loss (#514)
- **db:** repair legacy handoff schema drift (#516)
- validate skill frontmatter as yaml (#512)

---

## [2.1.23](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.22...v2.1.23) (2026-06-23)

### Desktop

#### Features

- **webui:** add browser notifications for permission requests and turn completion (#3401)

#### Bug Fixes

- **preview:** correct OfficeCLI repo slug casing and de-DE install hint (#3399)

### Core ([v0.1.36](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.36))

#### Bug Fixes

- **deps:** update quinn-proto for RustSec advisory (#508)
- load skills in custom workspaces (#506)
- **agent:** support aionrs 0.1.31 (#503)

---

## [2.1.22](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.21...v2.1.22) (2026-06-22)

### Desktop

#### Features

- **acp:** preserve redacted raw error in CSBU_WORKMATE_INTERNAL_ERROR fallback (#3393)

#### Bug Fixes

- **markdown:** support local file hash line links (#3396)
- **conversation:** localize OpenClaw Gateway startup error (#3392)
- **mcp:** guard message calls against use-after-unmount crash (#3376)
- **preview:** improve file diffs and local file links (#3379)
- **installer:** harden win arm64 install (#3387)

### Core ([v0.1.34](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.34))

#### Bug Fixes

- **agent:** expose aionrs mode config option (#501)
- **agent:** surface OpenClaw Gateway unreachable errors (#498)
- **aionrs:** classify engine errors structurally (#494)
- **aionrs:** drop malformed tool-call events (#486)
- **channel:** reuse stored credentials when re-enabling a plugin (#458)

---

## [2.1.21](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.20...v2.1.21) (2026-06-18)

### Desktop

#### Features

- **i18n:** add German (de-DE) locale (#3370)

#### Bug Fixes

- **preview:** restore local html and selected file reopen (#3369)
- **preview:** build valid file:// URL for PDF preview on Windows (#3366)
- **i18n:** wire pt-BR into language pickers and main-process loader (#3361)

### Core ([v0.1.32](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.32))

#### Features

- **team:** centralize team MCP prompt governance ([#490](https://github.com/iOfficeAI/AionCore/issues/490))

#### Bug Fixes

- **acp:** recover dead ACP connections ([#487](https://github.com/iOfficeAI/AionCore/issues/487))
- **conversation:** upsert streaming tool calls (AIO-30) ([#484](https://github.com/iOfficeAI/AionCore/issues/484))

#### Documentation

- **skills:** add cross-platform notes so Windows users translate shell examples ([#489](https://github.com/iOfficeAI/AionCore/issues/489))

---

## [2.1.20](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.19...v2.1.20) (2026-06-17)

### Desktop

#### Features

- **agent:** combine header model thinking selector (#3358)
- **update:** add singleton update notification (#3351)
- **team:** handle queued team runtime metadata (#3349)

#### Bug Fixes

- **team:** wait for solo turn before handoff queue drain (#3353)
- **assistant:** remove leftover gap above assistant list (#3344)

### Core ([v0.1.31](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.31))

#### Features

- **assistant:** add built-in CSBU WorkMate self-management assistant ([#474](https://github.com/iOfficeAI/AionCore/issues/474))
- **assistant:** expand CSBU WorkMate assistant into a butler with remote-access ([#481](https://github.com/iOfficeAI/AionCore/issues/481))
- enforce TeamRun ownership for agent turns ([#483](https://github.com/iOfficeAI/AionCore/issues/483))
- **team:** support queued team_send_message semantics ([#479](https://github.com/iOfficeAI/AionCore/issues/479))

#### Bug Fixes

- **acp:** persist runtime model and mode into assistant preferences ([#482](https://github.com/iOfficeAI/AionCore/issues/482))
- harden ACP image path handling ([#477](https://github.com/iOfficeAI/AionCore/issues/477))
- **team:** retry handoff turns after runtime release ([#480](https://github.com/iOfficeAI/AionCore/issues/480))

---

## [2.1.19](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.18...v2.1.19) (2026-06-15)

### Desktop

#### Features

- **team:** support slot-scoped stop controls (#3334)
- **desktop:** report installation integrity diagnostics (#3333)
- **update:** use CDN metadata for stable auto updates (#3244)
- **acp:** add observed config option selectors (#3324)
- **layout:** make sider wordmark a back-to-chat control in settings (#3320)
- **preview:** actionable server-side install guidance for officecli errors in web mode (#3310)

#### Bug Fixes

- align team workspace display fallback (#3340)
- **team:** prefer assistant avatars in team chats (#3338)
- repair assistant cron and guid metadata flows (#3336)
- **assistant:** remove star office ui remnants (#3329)
- **startup:** hydrate windows path for cli detection (#3308)
- **docker:** install libicu so officecli preview works on Linux server deployments (#3323)
- **agents:** keep disabled custom agents visible in settings (#3319)
- **stt:** keep recording when streaming fails before it establishes (#3317)

### Core ([v0.1.30](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.30))

#### Features

- **acp:** use observed config options for preferences ([#468](https://github.com/iOfficeAI/AionCore/issues/468))
- align team shared workspace resolution ([#475](https://github.com/iOfficeAI/AionCore/issues/475))
- **team:** support slot-scoped team pause and wake flow ([#472](https://github.com/iOfficeAI/AionCore/issues/472))

#### Bug Fixes

- **agent:** send non-empty clientInfo in ACP initialize handshake ([#471](https://github.com/iOfficeAI/AionCore/issues/471))
- **agent:** wait for task shutdown during clear ([#446](https://github.com/iOfficeAI/AionCore/issues/446))
- **assistant:** remove star office helper remnants ([#470](https://github.com/iOfficeAI/AionCore/issues/470))
- **office:** fetch officecli installer from official mirror before GitHub ([#463](https://github.com/iOfficeAI/AionCore/issues/463))
- preserve assistant snapshot and skill wiring for cron ([#473](https://github.com/iOfficeAI/AionCore/issues/473))
- **shell:** reveal file via FileManager1 D-Bus on Linux ([#466](https://github.com/iOfficeAI/AionCore/issues/466))

---

## [2.1.18](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.17...v2.1.18) (2026-06-12)

### Desktop

#### Features

- **stt:** streaming voice input with live transcript (#3291)
- **assistant:** deliver phase-1 governance settings (#3277)
- stabilize team mode conversation runtime (#3309)

#### Bug Fixes

- **updater:** wait for backend shutdown before install (#3270)
- **windows-installer:** recover from long-path uninstall failures (#3296)
- **macos:** add audio-input entitlement so microphone works (#3294)
- **preview:** drop bare trailing slash from office watch proxy url (#3287)
- **workspace:** float directory picker above team/cron create modals
- **workspace:** enable clickable folder picker in webui

#### Styling

- **titlebar:** nudge feedback icon up to align with neighbors
- **markdown:** tighten desktop paragraph spacing
- **markdown:** tighten desktop chat body line-height
- **conversation:** show AI copy/timestamp row only at turn end
- **display:** tighten factory default font sizes and zoom

### Core ([v0.1.29](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.29))

#### Features

- converge team mode runtime architecture ([#464](https://github.com/iOfficeAI/AionCore/issues/464))
- **stt:** streaming transcription proxy over websocket ([#455](https://github.com/iOfficeAI/AionCore/issues/455))

#### Bug Fixes

- **agent:** validate managed ACP platform binaries ([#462](https://github.com/iOfficeAI/AionCore/issues/462))
- **cron:** retry busy jobs from runtime state ([#459](https://github.com/iOfficeAI/AionCore/issues/459))
- isolate ACP cancel turn completion ([#461](https://github.com/iOfficeAI/AionCore/issues/461))
- **office:** probe star-office preferred_url host as given ([#456](https://github.com/iOfficeAI/AionCore/issues/456))

#### Refactoring

- **assistant:** finalize unified governance storage ([#449](https://github.com/iOfficeAI/AionCore/issues/449))

---

## [2.1.17](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.16...v2.1.17) (2026-06-11)

### Desktop

#### Features

- **settings:** voice input settings revamp and home page mic button (#3283)
- **titlebar:** add global feedback/report entry to toolbar
- **theme:** add Follow System theme mode to gallery (#3282)
- **settings:** support multi-select models when adding a model platform

#### Bug Fixes

- **webui:** normalize Windows verbatim paths from directory picker (#3286)
- **model-selector:** keep sticky platform title above scrolling items
- **settings:** allow editing Base URL when editing a model platform
- **stt:** send multipart request matching backend /api/stt contract (#3274)

#### Styling

- **model-selector:** sticky platform group titles in scrollable dropdown

### Core ([v0.1.28](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.28))

#### Bug Fixes

- **auth:** allow same-origin framing on office preview proxy routes ([#454](https://github.com/iOfficeAI/AionCore/issues/454))
- **file:** strip Windows verbatim prefix from /api/fs/browse paths ([#453](https://github.com/iOfficeAI/AionCore/issues/453))
- **stt:** STT compatibility fixes for Groq Whisper and CSBU WorkMate web frontend ([#400](https://github.com/iOfficeAI/AionCore/issues/400))
- **stt:** treat blank base_url as unset and log malformed config ([#448](https://github.com/iOfficeAI/AionCore/issues/448))

---

## [2.1.16](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.15...v2.1.16) (2026-06-10)

### Desktop

#### Bug Fixes

- **preview:** point OfficeCLI install help to official releases (#3264)
- **http:** read error response body once to avoid double consumption (#3262)
- **ci:** handle empty release prefix check (#3263)

### Core ([v0.1.27](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.27))

#### Bug Fixes

- **ai-agent:** auto approve team mcp permissions ([#447](https://github.com/iOfficeAI/AionCore/issues/447))
- **ai-agent:** trim stderr buffer at UTF-8 char boundary ([#443](https://github.com/iOfficeAI/AionCore/issues/443))
- **office:** resolve officecli shim from node_modules/.bin after npm prefix install ([#440](https://github.com/iOfficeAI/AionCore/issues/440))
- **office:** restore OfficeCLI installer resolution ([#444](https://github.com/iOfficeAI/AionCore/issues/444))

---

## [2.1.15](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.14...v2.1.15) (2026-06-09)

### Desktop

#### Features

- enforce agent runtime policy and turn-aware UI state (#3253)
- render localized ACP empty-turn info tips (#3251)
- **conversation:** hide all conversation export UI entries
- make log directory configurable (#3233)

#### Bug Fixes

- **conversation:** align header model label with selector (#3257)
- **sendbox:** stop button glow clipped by mobile panel corner
- **login:** move mobile language selector to its own row to avoid logo overlap
- **desktop:** pass parent pid to bundled backend (#3250)

### Core ([v0.1.26](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.26))

#### Features

- enforce agent runtime policy and turn-aware state ([#436](https://github.com/iOfficeAI/AionCore/issues/436))

#### Bug Fixes

- **app:** use process synchronize access for parent watcher ([#438](https://github.com/iOfficeAI/AionCore/issues/438))
- **acp:** preserve confirmed model selection ([#437](https://github.com/iOfficeAI/AionCore/issues/437))
- **app:** stop backend when desktop exits ([#433](https://github.com/iOfficeAI/AionCore/issues/433))

---

## [2.1.14](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.13...v2.1.14) (2026-06-08)

### Desktop

#### Bug Fixes

- **bootstrap:** block wrong macOS package architecture at startup (#3232)

### Core ([v0.1.24](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.24))

#### Bug Fixes

- **acp:** prefer config options catalogs ([#425](https://github.com/iOfficeAI/AionCore/issues/425))
- expose managed resource preparation failure details ([#430](https://github.com/iOfficeAI/AionCore/issues/430))
- handle Hermes yolo fallback correctly ([#428](https://github.com/iOfficeAI/AionCore/issues/428))
- harden managed ACP bundle preparation and builtin CLI availability ([#426](https://github.com/iOfficeAI/AionCore/issues/426))
- scope bundled ACP output under tool directories ([#431](https://github.com/iOfficeAI/AionCore/issues/431))
- **shell:** support UNC paths in Windows terminal ([#411](https://github.com/iOfficeAI/AionCore/issues/411))
- validate managed ACP packages via real entrypoints ([#429](https://github.com/iOfficeAI/AionCore/issues/429))

#### Refactoring

- **app:** organize CLI command boundaries ([#423](https://github.com/iOfficeAI/AionCore/issues/423))

---

## [2.1.13](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.12...v2.1.13) (2026-06-07)

### Desktop

#### Features

- **appearance:** configurable font sizes & display→appearance rename (#3223)
- **theme:** unify theme system into a single Theme concept (#3219)

#### Bug Fixes

- **messages:** keep message list scrollbar flush to window edge (#3226)
- **preview:** default zoom to 100% and hide snapshot/history entry (#3222)
- **bootstrap:** preserve backend startup error codes (#3218)
- **runtime:** validate packaged node runtime layout (#3221)
- **runtime:** align installation integrity dialogs (#3220)
- **realtime:** canonicalize boundary errors (#3217)

#### Refactoring

- stabilize conversation runtime view contract (#3224)

### Core ([v0.1.23](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.23))

#### Features

- **cli:** canonicalize CLI and bootstrap boundary errors ([#417](https://github.com/iOfficeAI/AionCore/issues/417))

#### Bug Fixes

- **error:** canonicalize boundary errors ([#415](https://github.com/iOfficeAI/AionCore/issues/415))
- **runtime:** report bundled resource installation failures ([#420](https://github.com/iOfficeAI/AionCore/issues/420))
- **team:** inherit workspace for spawned agents ([#413](https://github.com/iOfficeAI/AionCore/issues/413))

#### Refactoring

- centralize agent runtime session context building ([#419](https://github.com/iOfficeAI/AionCore/issues/419))
- centralize runtime turn lifecycle ([#421](https://github.com/iOfficeAI/AionCore/issues/421))

---

## [2.1.12](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.11...v2.1.12) (2026-06-05)

### Desktop

#### Features

- **i18n:** add Brazilian Portuguese (pt-BR) translation (#3209)
- **preview:** native Streamdown markdown rendering + full theming (#3204)

#### Bug Fixes

- **conversation:** align workspace path availability handling (#3207)
- **preview:** dedupe @codemirror/language so markdown source highlight survives (#3206)

### Core ([v0.1.22](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.22))

#### Bug Fixes

- **acp:** stabilize mode and model source of truth ([#409](https://github.com/iOfficeAI/AionCore/issues/409))
- **conversation:** align workspace path availability handling ([#410](https://github.com/iOfficeAI/AionCore/issues/410))
- **file:** lazy load browse roots ([#406](https://github.com/iOfficeAI/AionCore/issues/406))
- prepare managed acp tools locally without cdn ([#408](https://github.com/iOfficeAI/AionCore/issues/408))

#### Refactoring

- **error:** finish ApiError phase3 ([#398](https://github.com/iOfficeAI/AionCore/issues/398))

---

## [2.1.11](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.10...v2.1.11) (2026-06-04)

### Desktop

#### Features

- **preview:** unify code viewing & editing on CodeMirror 6 (#3194)
- **preview:** unify code view font and fix view-mode/line-height regressions (#3185)
- **workspace:** VSCode-style file tree icons + smoother preview browsing (#3181)
- add managed acp artifact mirror workflow (#3182)

#### Bug Fixes

- **web-host:** use aioncore reported backend port (#3193)
- **settings:** apply UI scale only on slider release (#3190)

### Core ([v0.1.20](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.20))

#### Bug Fixes

- **app:** bind backend before startup services ([#397](https://github.com/iOfficeAI/AionCore/issues/397))
- stabilize agent runtime terminal lifecycle ([#396](https://github.com/iOfficeAI/AionCore/pull/396))

#### Refactoring

- **error:** ACP error classification ([#393](https://github.com/iOfficeAI/AionCore/issues/393))
- **error:** migrate phase2 service errors ([#395](https://github.com/iOfficeAI/AionCore/issues/395))

---

## [2.1.10](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.9...v2.1.10) (2026-06-02)

### Desktop

#### Bug Fixes

- **runtime:** show runtime-specific MCP missing command hints (#3167)
- **startup:** add health polling diagnostics (#3168)
- **acp:** show model switch feedback
- **acp:** avoid duplicate runtime sync requests
- **acp:** wait for warmup before runtime sync
- **sentry:** split incomplete install diagnostics (#3164)
- normalize workspace path error handling (#3158)
- **acp:** fix model state sync after session recovery (#3162)
- **desktop:** persist close-to-tray setting (#3150)

### Core ([v0.1.19](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.19))

#### Bug Fixes

- **aionui-ai-agent:** classify aionrs API connection errors ([#389](https://github.com/iOfficeAI/AionCore/issues/389))
- classify missing MCP launcher runtimes ([#387](https://github.com/iOfficeAI/AionCore/issues/387))
- enforce workspace path whitespace errors across create and runtime ([#381](https://github.com/iOfficeAI/AionCore/issues/381))
- **startup:** add startup phase diagnostics ([#388](https://github.com/iOfficeAI/AionCore/issues/388))

---

## [2.1.9](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.8...v2.1.9) (2026-06-01)

### Desktop

#### Bug Fixes

- **web-host:** skip fetch-blocked backend ports (#3146)
- **i18n:** clarify incomplete installation recovery (#3145)
- **conversation:** map 409 already-processing to CONVERSATION_BUSY (#3142)
- **i18n:** localize MCP check strings (#3141)

#### Features

- Allow importing skill folders and zip archives (#3144)

### Core ([v0.1.18](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.18))

#### Bug Fixes

- **agent:** classify Bedrock 'model identifier is invalid' as model-not-found (AIO-12) ([#377](https://github.com/iOfficeAI/AionCore/issues/377))
- **agent:** preserve process-group cleanup after leader exit ([#369](https://github.com/iOfficeAI/AionCore/issues/369))
- **agent:** tighten send_error classifier (AIO-87, AIO-89, AIO-90) ([#375](https://github.com/iOfficeAI/AionCore/issues/375))
- **aionui-ai-agent:** strip HTML body from sanitized error detail (AIO-13) ([#380](https://github.com/iOfficeAI/AionCore/issues/380))
- recover deleted conversation workspaces ([#379](https://github.com/iOfficeAI/AionCore/issues/379))

---

## [2.1.8](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.7...v2.1.8) (2026-05-30)

### Desktop

#### Bug Fixes

- **desktop:** improve incomplete backend install diagnostics (#3121)
- **web-host:** enrich backend health timeout diagnostics (#3120)
- **feedback:** preserve structured live error tips (#3116)

### Core ([v0.1.17](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.17))

#### Bug Fixes

- **agent:** make codex sandbox sync non-fatal ([#370](https://github.com/iOfficeAI/AionCore/issues/370))

---

## [2.1.7](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.6...v2.1.7) (2026-05-29)

### Desktop

#### Features

- **mcp:** move MCP management to conversation scope (#3109)

#### Bug Fixes

- **feedback:** tag agent error reports (#3113)
- **conversation:** render structured agent errors (#3093)
- **web-host:** reuse backend port after crash restart (#3111)
- **webui:** auto-open local url on startup (#3110)
- **startup:** ignore cancelled backend startup (#3108)
- **mcp:** validate json imports (#3106)
- **team:** avoid sidebar confirmation fan-out (#3105)
- **web-host:** add health timeout diagnostics (#3102)
- **settings:** avoid blue switch during image generation loading (#3091)

### Core ([v0.1.16](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.16))

#### Features

- **agent:** classify structured agent send errors ([#356](https://github.com/iOfficeAI/AionCore/issues/356))
- **mcp:** support session scoped MCP injection ([#363](https://github.com/iOfficeAI/AionCore/issues/363))

#### Bug Fixes

- channel reply stream cold start ([#366](https://github.com/iOfficeAI/AionCore/issues/366))
- **mcp:** clean up stdio test process trees ([#368](https://github.com/iOfficeAI/AionCore/issues/368))

---

## [2.1.6](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.5...v2.1.6) (2026-05-28)

### Desktop

#### Bug Fixes

- **model-selector:** trust backend current model and persist preferences (#3084)
- **build:** align bundled aioncore target arch (#3092)
- **settings:** use provider health check probe (#3090)
- **settings:** use health check error message (#3080)
- **backend:** handle incomplete bundled aioncore installs (#3078)

#### Performance

- lazy-load full tool message content (#3086)
- improve message startup latency (#3082)

### Core ([v0.1.15](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.15))

#### Bug Fixes

- **agent:** add provider health check probe ([#358](https://github.com/iOfficeAI/AionCore/issues/358))

---

## [2.1.5](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.4...v2.1.5) (2026-05-27)

### Desktop

#### Features

- **settings:** use backend MCP settings source (#3069)
- **settings:** rename capabilities tab + collapse speech/image-gen when disabled
- **settings:** clarify builtin assistant readonly state in editor
- **update:** add install warning on downloaded state in UpdateModal
- **tools:** allowlist image-gen models and document supported set

#### Bug Fixes

- **acp:** surface raw send errors (#3067)
- **guid:** use startsWith('custom:') to detect preset agent on New Chat reset
- **guid:** preserve CLI agent selection on New Chat, only reset preset agents
- **guid:** restore last selected agent on initial render without flash
- **guid:** include user skills in action-row Skills count
- **update:** polish downloaded state — remove desc text, drop icon from warning
- **startup:** show incompatible backend runtime (#3062)
- **image-gen:** strip response_format from gpt-image requests + remove double-save
- **tools:** use Form.Item tooltip prop for image model help icon
- **tools:** align help icon vertically with image model label
- **sendbox:** map workspace file paths for mentions (#3060)
- **settings:** route provider health check via aionrs (#3058)
- **settings:** localize sentence terminator on builtin readonly banner
- **electron:** tolerate pending backend startup (#3057)
- recover pending permission prompts (#3059)
- preserve timezone for scheduled tasks (#3056)

### Core ([v0.1.14](https://github.com/iOfficeAI/AionCore/releases/tag/v0.1.14))

#### Bug Fixes

- preserve cron timezone on legacy schedule updates ([#344](https://github.com/iOfficeAI/AionCore/issues/344))
- **startup:** add backend readiness diagnostics ([#346](https://github.com/iOfficeAI/AionCore/issues/346))

#### Refactoring

- four-layer architecture (connect / conv / biz) ([#349](https://github.com/iOfficeAI/AionCore/issues/349))

---

## [2.1.4](https://github.com/CSBU/CSBU-WorkMate/compare/v2.1.3...v2.1.4) (2026-05-27)

### Desktop

#### Bug Fixes

- **messages:** ignore non-renderable stream events (#3053)
- **messages:** stabilize stream scrolling and initial loading (#3042)

---
