# T3 Code 项目结构与功能导览

> 本文面向第一次阅读 T3 Code 源码的开发者，帮助你快速理解项目的整体职责、运行方式、核心数据流和代码入口。
>
> 阅读建议是先看“整体架构”和“核心概念”，再根据要修改的功能进入对应的 `apps` 或 `packages` 目录。

## 1. 项目是什么

T3 Code 是一个面向 Coding Agent 的控制台和远程控制平面。它不直接实现某一个 AI Agent，而是负责把本机已经安装并登录的 Agent 接入一个统一界面。

它主要解决以下问题：

- 在一个界面中使用 Claude Code、Codex、Cursor、OpenCode、Grok、Kiro、Pi、Muse Code、fx 以及 ACP Agent。
- 让 Agent 在真正拥有代码、凭据和终端权限的机器上运行。
- 通过 Web、桌面端和移动端查看同一组项目、线程、运行状态和审批请求。
- 为每个线程提供 Git worktree、diff、checkpoint、恢复、提交和 Pull Request 工作流。
- 支持本地网络、远程环境、Tailscale 和 T3 Connect 等连接方式。
- 通过 WebSocket 和类型化 RPC 实时同步线程、终端、文件、Git 和 Agent 状态。

一句话理解：

> **T3 Code = 服务端负责运行 Agent 和管理工作区，多个客户端负责展示和控制服务端。**

## 2. 总体架构

```text
┌──────────────────────────────────────────────────────────┐
│                    客户端层                              │
│  Web 浏览器       Desktop Electron       Mobile Expo     │
└──────────────┬───────────────┬───────────────┬───────────┘
               │               │               │
               └───────────────┴───────────────┘
                         类型化 RPC / WebSocket
                                  │
┌─────────────────────────────────▼────────────────────────┐
│                    apps/server                           │
│  HTTP / WebSocket / RPC / 认证 / 环境 / 项目 / 线程       │
│  Agent Provider / Terminal / Git / Checkpoint / 数据库    │
└──────────────┬──────────────────┬────────────────────────┘
               │                  │
       Provider Adapter       Source Control Adapter
               │                  │
┌──────────────▼──────┐  ┌───────▼─────────────────────────┐
│ Claude / Codex 等    │  │ GitHub / GitLab / Bitbucket 等   │
│ Agent CLI 或 ACP     │  │ Issue Tracker / Pull Request     │
└──────────────────────┘  └─────────────────────────────────┘
```

### 2.1 最重要的边界

| 模块 | 负责什么 |
| --- | --- |
| `apps/server` | 拥有真实环境。负责 Agent 进程、终端、Git、项目文件、数据库、认证和所有副作用。 |
| `packages/client-runtime` | 负责客户端连接、重连、缓存、订阅和跨端领域状态。 |
| `packages/contracts` | 定义客户端和服务端之间的类型化通信协议。 |
| `apps/web` | 浏览器界面和 Web 平台能力。 |
| `apps/desktop` | Electron 外壳、桌面系统能力、本地服务端托管和 IPC。 |
| `apps/mobile` | React Native / Expo 移动端界面和移动平台能力。 |
| `packages/provider-*` | 把不同 Agent 的协议和差异封装成统一 Provider 接口。 |
| `packages/source-control-*` | 把 GitHub、GitLab 等代码托管平台封装成统一的源码管理接口。 |
| `packages/shared` | Web、服务端、桌面端和移动端都能使用的通用类型与工具。 |

服务端是环境的权威来源。客户端的本地状态用于展示和交互，不能代替服务端的文件系统、Provider 凭据或机器状态。

## 3. 仓库目录地图

```text
.
├── apps/
│   ├── server/             # T3 服务端、CLI、Agent 编排、Git、数据库
│   ├── web/                # React + Vite Web 客户端
│   ├── desktop/            # Electron 桌面端
│   ├── mobile/             # Expo + React Native 移动端
│   └── marketing/          # t3.codes 营销站点
├── packages/
│   ├── contracts/          # RPC 和持久化领域协议
│   ├── client-runtime/     # 跨 Web、桌面、移动端的连接与状态运行时
│   ├── shared/             # 跨平台通用工具、类型和文案
│   ├── provider-core/      # Provider 抽象和服务端 Provider 基础能力
│   ├── provider-acp/       # ACP Agent 适配
│   ├── provider-*-*/       # 各类 Agent 的具体 Provider
│   ├── effect-acp/         # Effect 风格的 ACP 能力
│   ├── effect-codex-app-server/ # Codex App Server 协议支持
│   ├── source-control-core/ # 源码托管平台抽象
│   ├── source-control-*/   # GitHub、GitLab 等具体实现
│   ├── secret-provider-*/  # 密钥来源和密钥提供商
│   ├── ssh/                # SSH 连接和隧道
│   └── tailscale/          # Tailscale 相关能力
├── docs/
│   ├── user/               # 面向用户的使用文档
│   ├── operations/         # 开发、发布和运维文档
│   └── internals/          # 架构、协议、性能和内部实现文档
├── scripts/                # 开发、构建、场景测试、发布和检查脚本
├── native/                 # Rust 原生模块，例如 resource-monitor
├── evals/                  # Agent 文本和模型行为相关评估
├── oxlint-plugin-t3code/   # T3 Code 自定义 lint 规则
├── .repos/                 # 只读的外部参考仓库
├── package.json            # monorepo 根脚本
├── pnpm-workspace.yaml     # workspace、依赖版本和补丁配置
├── vite.config.ts         # 统一测试和构建配置
└── t3.json                # T3 项目和开发运行配置
```

`.repos/` 是外部参考代码，不属于 T3 Code 的业务实现。不要直接修改其中的文件，也不要把它当作普通业务包引用。

## 4. 服务端 `apps/server`

服务端是整个系统的核心。它运行在拥有项目目录和 Agent CLI 的机器上。

### 4.1 服务端主要职责

- 启动 HTTP 服务和 WebSocket 服务。
- 管理环境、项目、工作区和线程。
- 启动、停止、恢复和监控 Agent Provider。
- 管理 Agent 的会话、模型、权限模式和交互模式。
- 管理终端和后台 Shell。
- 执行 Git 操作、创建 worktree、生成 diff 和保存 checkpoint。
- 持久化线程、运行、事件、投影、命令收据和 outbox effect。
- 提供认证、配对、远程访问、Relay、MCP、Guest Link 和资源访问。
- 管理 Pull Request、Issue Tracker、预览页面和附件。
- 收集使用量、遥测、日志和运行时诊断数据。

### 4.2 关键入口

| 文件或目录 | 作用 |
| --- | --- |
| `apps/server/src/bin.ts` | 可执行文件入口，处理 CLI 和打包后的启动方式。 |
| `apps/server/src/binMain.ts` | CLI 命令分发和服务端启动入口。 |
| `apps/server/src/entrypoint.ts` | 判断当前进程是否为真正的启动入口。 |
| `apps/server/src/server.ts` | 服务端核心组装入口。 |
| `apps/server/src/http.ts` | HTTP 路由和 HTTP 层能力。 |
| `apps/server/src/ws.ts` | WebSocket 连接、会话和消息处理。 |
| `apps/server/src/orchestration-v2/` | 新版线程和 Agent 编排系统。 |
| `apps/server/src/provider/` | Provider 注册、启动、事件和运行时管理。 |
| `apps/server/src/persistence/` | SQLite 和持久化初始化。 |
| `apps/server/src/git/` | Git、worktree 和仓库操作。 |
| `apps/server/src/checkpointing/` | checkpoint 保存、diff、恢复和回滚。 |
| `apps/server/src/terminal/` | PTY、终端会话和终端输出。 |
| `apps/server/src/auth/` | 配对、认证、会话和权限。 |
| `apps/server/src/relay/`、`apps/server/src/cloud/` | 远程访问、Relay 和云相关能力。 |
| `apps/server/src/mcp/` | MCP 服务和外部 Agent 接入。 |
| `apps/server/src/project/`、`apps/server/src/workspace/` | 项目、工作区和文件系统相关业务。 |
| `apps/server/src/sourceControl/` | 代码托管平台和 Pull Request 业务。 |

### 4.3 服务端编排模型

服务端的线程执行采用“命令、事件、投影、效果”的模型。

```text
客户端 RPC 命令
      │
      ▼
Orchestrator
  根据当前状态决定事件，不执行外部 I/O
      │
      ▼
EventSink
  在一个数据库事务中提交事件、投影、命令收据和 outbox effect
      │
      ▼
EffectWorker
  提交成功后执行外部副作用
      │
      ├── 启动或停止 Provider
      ├── 捕获 checkpoint
      ├── 计算 diff
      ├── 同步 Pull Request
      └── 生成后续命令
```

因此，一个 RPC 命令成功只代表“用户意图已经提交”，不代表 Agent、checkpoint 或 Pull Request 后续操作已经完成。客户端应该以服务端推送的状态为准。

### 4.4 一次 Agent 运行的大致过程

1. 客户端创建或选择一个 `Thread`。
2. 服务端根据项目和 worktree 找到实际工作目录。
3. 服务端根据 Provider instance 创建或恢复 Provider session。
4. 客户端发送用户消息、附件、模型和权限策略。
5. `Orchestrator` 检查当前线程状态并决定事件。
6. `EventSink` 持久化运行意图和 outbox effect。
7. `EffectWorker` 调用具体 Provider adapter。
8. Provider 的流式事件被转换成 T3 Code 的统一事件。
9. 服务端更新线程投影并通过 WebSocket 推送给客户端。
10. Provider turn 结束后，服务端继续处理 checkpoint、diff 和其他收尾任务。
11. 客户端根据持久化的 settlement 状态显示最终结果。

## 5. 核心领域概念

| 概念 | 含义 |
| --- | --- |
| Environment | 一个运行中的服务端，以及它拥有的机器、凭据、工作区和状态。 |
| Client | 连接到 Environment 的 Web、桌面或移动端客户端。 |
| Project | 服务端上的一个项目记录，指向一个工作区目录。 |
| Workspace root | 项目的基础文件系统目录。 |
| Worktree | 一个独立的 Git checkout，线程可以在其中工作。 |
| Thread | 持久化的 Agent 对话和工作历史。Provider 进程退出后仍然存在。 |
| Turn | 用户发送一次请求到 Agent 完成一次 Provider 运行的周期。 |
| Provider | T3 Code 控制的 Agent 运行时，例如 Claude Code 或 Codex。 |
| Provider driver | 某一类 Provider 的具体集成实现。 |
| Provider instance | 一个配置好的 Provider 实例。多个实例可以使用同一个 driver。 |
| Session | 附着在线程上的 Provider 运行会话。 |
| Runtime mode | 线程使用的权限策略，例如是否自动批准工具调用。 |
| Interaction mode | Agent 的工作方式，例如普通执行或规划。 |
| Checkpoint | 保存的工作区状态，用于 diff、恢复和回滚。 |
| Command | 请求改变领域状态的命令。 |
| Event | 命令产生的、可持久化的事实。 |
| Projection | 由事件更新的当前状态读模型。 |
| Outbox effect | 已经提交但等待执行的外部副作用意图。 |

### 5.1 Thread、Turn 和 Checkpoint 的关系

一个 Thread 可以包含多个 Turn。一个 Turn 的 Provider 运行完成，并不代表 checkpoint、diff 或 Pull Request 同步已经完成。

```text
Thread
 ├── Turn 1
 │    ├── 用户消息
 │    ├── Provider 事件
 │    ├── 工具调用
 │    └── checkpoint / diff 收尾
 ├── Turn 2
 │    ├── 用户消息
 │    └── Provider 运行
 └── 当前持久化状态
```

Checkpoint 使用隐藏 Git ref 保存工作区快照，不会为了保存快照而向用户当前分支增加提交。

## 6. Provider 系统

Provider 系统把不同 Agent 的协议差异隔离在适配层中。编排代码和客户端应该读取统一的能力描述，而不应该把大量逻辑写成针对某个 Provider 名称的分支。

### 6.1 相关包

| 包 | 作用 |
| --- | --- |
| `packages/provider-core` | Provider driver、adapter、session、模型目录、认证、错误和服务端运行时抽象。 |
| `packages/provider-acp` | ACP 协议适配、ACP session、MCP over ACP、终端和交互表单。 |
| `packages/provider-acp-registry` | ACP Provider 注册和发现。 |
| `packages/effect-acp` | Effect 风格的 ACP 基础能力。 |
| `packages/effect-codex-app-server` | Codex App Server 协议支持。 |
| `packages/provider-cursor` | Cursor Agent 集成。 |
| `packages/provider-opencode` | OpenCode 集成。 |
| `packages/provider-grok` | Grok Build 集成。 |
| `packages/provider-kiro` | Kiro 集成。 |
| `packages/provider-pi` | Pi 集成。 |
| `packages/provider-muse` | Muse Code 集成。 |
| `packages/provider-fx` | fx 集成。 |
| `apps/server/src/provider/` | 服务端 Provider 注册、进程生命周期、事件日志、模型和具体 Provider 入口。 |

Claude、Codex 等部分 Provider 的 SDK 依赖直接位于服务端包中，因为它们需要在拥有用户 CLI、凭据和工作区的环境内运行。

### 6.2 Provider 的调用路径

```text
ThreadCommandExecutor
        │
        ▼
ProviderAdapterRegistry
        │
        ▼
ProviderAdapter / Driver
        │
        ├── 原生 SDK
        ├── Agent CLI
        └── ACP 协议
        │
        ▼
统一 Provider 事件
        │
        ▼
ProviderEventIngestor → Thread Projection → 客户端订阅
```

## 7. 客户端运行时 `packages/client-runtime`

`client-runtime` 是 Web、桌面端和移动端共享的客户端领域层。它的目的不是提供 UI，而是避免不同客户端各自实现一套连接重试、缓存和线程状态逻辑。

### 7.1 主要职责

- 管理一个或多个 Environment 连接。
- 维护 WebSocket 和 RPC session。
- 处理连接重试、退避、认证刷新和网络状态变化。
- 管理项目、线程、终端、Git、Provider、设备和预览等状态。
- 管理订阅生命周期和缓存生命周期。
- 合并服务端快照、增量事件和 replay cursor。
- 提供客户端 mutation、权限和操作状态。
- 让多个客户端保持一致的领域状态模型。

### 7.2 关键目录

| 目录 | 作用 |
| --- | --- |
| `packages/client-runtime/src/connection/` | Environment 注册、连接 supervisor、重连和 session。 |
| `packages/client-runtime/src/rpc/` | RPC 客户端和命令调用。 |
| `packages/client-runtime/src/state/` | 线程、项目、终端、Git、Provider、设备等状态模块。 |
| `packages/client-runtime/src/operations/` | 跨端共用的领域操作。 |
| `packages/client-runtime/src/authorization/` | 认证、授权和访问状态。 |
| `packages/client-runtime/src/platform/` | Web、桌面和移动端提供的平台能力接口。 |
| `packages/client-runtime/src/relay/` | Relay 和远程连接相关状态。 |

### 7.3 连接模型

每个 Environment 有自己的连接注册范围。一个连接断开时，缓存和注册关系通常保留，便于恢复连接和离线查看。用户明确移除 Environment 时，才会清理对应凭据、缓存和草稿。

传输层连接正常并不代表所有数据都已经同步。线程订阅、Shell 订阅和初始服务端配置各自拥有同步状态，界面需要区分“Socket 已连接”和“具体数据已完成同步”。

## 8. 通信协议 `packages/contracts`

`packages/contracts` 是客户端和服务端之间的类型化边界。

它主要包含：

- RPC 请求和响应结构。
- WebSocket session 和订阅协议。
- 线程、项目、Provider、终端、Git、设备、预览等领域数据结构。
- 设置和 Relay 相关协议。
- Effect Schema 定义和解码逻辑。

修改跨服务端和客户端传输的数据时，通常应该先检查这里。这样 Web、桌面端、移动端和服务端能够共享同一份协议定义。

主要入口：

- `packages/contracts/src/index.ts`
- `packages/contracts/src/settings.ts`
- `packages/contracts/src/relay.ts`

## 9. Web 客户端 `apps/web`

Web 客户端是主要的交互界面之一，使用 React、Vite、TanStack Router 和共享的 `client-runtime`。

### 9.1 主要功能

- 项目、环境和线程列表。
- Thread 对话和流式 Agent 输出。
- 用户问题、审批和权限确认。
- 模型选择、Provider 切换和 Agent handoff。
- 文件浏览、文件引用、Markdown、代码高亮和 diff 展示。
- 终端查看和输入。
- Git 状态、checkpoint、diff、commit 和 Pull Request。
- Issue、Pull Request、Review 和评论。
- 预览页面、浏览器控制和附件。
- 设置、主题、语言、快捷键和命令面板。
- 远程环境、Relay、配对和连接管理。

### 9.2 关键入口

| 文件或目录 | 作用 |
| --- | --- |
| `apps/web/src/main.tsx` | React 应用启动入口。 |
| `apps/web/src/appInit.tsx` | Web 应用服务、连接和初始化逻辑。 |
| `apps/web/src/AppRoot.tsx` | 根组件和路由应用壳。 |
| `apps/web/src/routes/` | 页面路由和路由级功能。 |
| `apps/web/src/components/` | 可复用 UI 和业务组件。 |
| `apps/web/src/features/` | 按功能组织的业务模块。 |
| `apps/web/src/i18n/` | 多语言资源和运行时。 |
| `apps/web/src/state/` | Web 侧 UI 状态和展示状态。 |
| `apps/web/src/rpc/` | Web 侧 RPC 调用封装。 |
| `apps/web/src/main.tsx` | Vite/React 启动和认证外壳加载。 |

查看 Web 功能时，建议先从路由进入，再追踪页面使用的 `client-runtime` state 和 RPC operation。

## 10. 桌面端 `apps/desktop`

桌面端是 Electron 应用。它既可以作为普通客户端连接远程环境，也可以托管本地服务端。

### 10.1 主要功能

- 创建和管理 Electron 窗口。
- 托管本地 T3 服务端。
- 连接远程环境、SSH 环境和 WSL 环境。
- 处理桌面级 IPC、通知、菜单和系统托盘能力。
- 管理自动更新、版本和发布通道。
- 管理 macOS、Windows、Linux 平台差异。
- 支持系统密钥存储、Passkey、浏览器预览和浏览器凭据导入。
- 提供窗口截图、无障碍和系统级集成。

### 10.2 关键目录

| 目录 | 作用 |
| --- | --- |
| `apps/desktop/src/main.ts` | Electron 主进程启动和 Effect Layer 组装。 |
| `apps/desktop/src/app/` | 桌面应用生命周期、环境、状态和 CLI。 |
| `apps/desktop/src/backend/` | 本地服务端、远程服务端和后端池管理。 |
| `apps/desktop/src/electron/` | Electron 窗口、菜单、协议和系统集成。 |
| `apps/desktop/src/ipc/` | 主进程和渲染进程之间的 IPC。 |
| `apps/desktop/src/preview/` | 浏览器预览、CDP、Loopback Tunnel 和 Passkey。 |
| `apps/desktop/src/wsl/` | WSL 服务端和 WSL 环境。 |
| `apps/desktop/src/ssh/` | SSH 环境和密码提示。 |
| `apps/desktop/src/updates/` | 更新检查和安装。 |
| `apps/desktop/src/snapShot/` | 桌面截图和窗口捕获。 |

桌面端主进程会通过 Effect Layer 组合 Electron、桌面环境、服务端、SSH、WSL、预览和更新等能力。原生模块应尽量放在隔离的子进程或 worker 中，避免启动阶段直接加载容易崩溃或阻塞的模块。

## 11. 移动端 `apps/mobile`

移动端使用 Expo 和 React Native，定位是远程控制客户端。它通常连接到已经运行在电脑或服务器上的 T3 Environment。

### 11.1 主要功能

- 连接和切换多个远程 Environment。
- 查看项目、线程、Agent 输出和运行状态。
- 处理 Agent 的问题、审批和用户输入。
- 查看文件、diff、checkpoint、Pull Request 和 Review。
- 查看和操作终端。
- 接收后台活动和通知。
- 使用移动平台的安全存储、网络、通知、相机、分享和深链接能力。

### 11.2 关键目录

| 目录 | 作用 |
| --- | --- |
| `apps/mobile/index.ts` | Expo 入口。 |
| `apps/mobile/src/features/` | 按功能划分的页面和业务模块。 |
| `apps/mobile/src/features/threads/` | 线程详情、消息、审批和 Agent 交互。 |
| `apps/mobile/src/features/connection/` | Environment 连接和远程环境管理。 |
| `apps/mobile/src/features/settings/` | 设置页面。 |
| `apps/mobile/src/features/terminal/` | 移动终端。 |
| `apps/mobile/src/features/pull-requests/` | Pull Request 和 Review。 |
| `apps/mobile/src/state/` | 移动端状态。 |
| `apps/mobile/src/connection/` | 移动端连接适配。 |
| `apps/mobile/src/native/` | Native 平台适配。 |
| `apps/mobile/modules/` | 自定义 Native Module。 |

自定义 Native Module 包括：

- `t3-highlights`：代码高亮能力。
- `t3-review-diff`：Review diff 能力。
- `t3-source-text`：源文本处理。
- `t3-terminal`：终端能力。

## 12. 通用基础包

### 12.1 `packages/shared`

跨端共享的基础工具包，包含：

- Git、路径、Shell、URL 和远程连接工具。
- Markdown、文件预览、图片、视频和附件处理。
- Thread 搜索、链接、转录和文本处理。
- Provider、模型、工具活动和终端输出的通用表示。
- 主题、颜色、语言方向和国际化相关工具。
- Relay、认证、DPOP、遥测和可观测性辅助函数。
- 共享文案和格式化逻辑。

这个包应保持运行时依赖简单，适合被多个平台复用。

### 12.2 Source Control 包

源码托管功能分成抽象层和平台实现层。

| 包 | 作用 |
| --- | --- |
| `source-control-core` | Source Control Host、Provider、Pull Request、Issue Tracker 等抽象。 |
| `source-control-definitions` | 平台注册和定义。 |
| `source-control-github` | GitHub 实现。 |
| `source-control-gitlab` | GitLab 实现。 |
| `source-control-bitbucket` | Bitbucket 实现。 |
| `source-control-forgejo` | Forgejo 实现。 |
| `source-control-azure-devops` | Azure DevOps 实现。 |
| `source-control-gitcafe` | GitCafe 实现。 |
| `source-control-cursor-origin` | Cursor Origin 实现。 |
| `source-control-tanstack-source` | TanStack Source 实现。 |
| `source-control-testing` | 测试用 fake host 和 driver。 |

服务端负责实际 Git 和网络操作，客户端负责展示和触发操作。

### 12.3 Secret Provider 包

Secret Provider 用于统一不同密钥来源，例如：

- `secret-provider-core`
- `secret-provider-definitions`
- `secret-provider-onepassword`

它们用于把密钥发现、读取和交互过程从具体业务和客户端 UI 中隔离出来。

### 12.4 `packages/ssh` 和 `packages/tailscale`

- `packages/ssh` 提供 SSH 配置、认证、命令和隧道。
- `packages/tailscale` 提供 Tailscale 状态和网络访问能力。

它们为远程 Environment、远程服务端和跨设备访问提供基础设施。

## 13. 数据和状态如何流动

### 13.1 客户端读取服务端状态

```text
Server Projection / Query
          │
          ▼
WebSocket Subscription
          │
          ▼
packages/client-runtime
          │
          ├── 缓存和 replay cursor
          ├── 领域状态
          └── 连接状态
          │
          ▼
Web / Desktop / Mobile UI
```

客户端的订阅通常包含三类信息：

1. 初始快照。
2. 从 replay cursor 开始的增量更新。
3. 订阅结束或连接切换时的缓存处理。

线程详情的订阅生命周期和缓存生命周期是分开的。页面卸载后，短期缓存可以继续保留，便于返回线程时快速显示。

### 13.2 客户端修改服务端状态

```text
用户操作
  │
  ▼
Client Operation / RPC Command
  │
  ▼
Server 权限检查
  │
  ▼
Orchestrator 决定事件
  │
  ▼
事务提交
  │
  ├── Projection 更新
  ├── Command Receipt
  └── Outbox Effect
  │
  ▼
EffectWorker 执行外部操作
  │
  ▼
新的事件和状态推送给客户端
```

客户端重试不应该盲目重复 mutation。操作本身需要依靠服务端的幂等机制和 command receipt 保证一致性。

## 14. 认证和远程访问

T3 Code 的远程访问需要区分多个层次：

- **Environment**：真正拥有项目和 Agent 的服务端环境。
- **Client**：连接环境的 Web、桌面或移动端。
- **Pairing**：首次连接时建立可信关系。
- **HTTP authorization**：HTTP 请求使用的当前授权凭据。
- **WebSocket session**：Socket 升级时完成认证并建立会话。
- **Relay / T3 Connect**：无法直接访问环境时的中转连接。
- **SSH / Tailscale**：通过网络或隧道访问远程机器。
- **Guest Link**：受限共享某些线程或资源。
- **MCP**：让外部 Agent 或工具调用 T3 Code 能力。

认证 Socket 并不代表拥有所有 RPC 方法的权限。具体 mutation 仍然需要服务端授权和作用域检查。

开发环境默认使用单源代理，Web 应通过 `/api`、`/ws`、`/oauth` 和 `/.well-known` 访问服务端。开发时不要把 `VITE_HTTP_URL` 或 `VITE_WS_URL` 固定成 localhost，因为这样会破坏远程浏览器访问。

## 15. Git、Worktree 和 Review 工作流

T3 Code 把 Agent 对话和 Git 工作流结合在一起。

典型流程如下：

1. 用户在项目中创建 Thread。
2. Thread 可以使用项目主工作区，也可以使用独立 worktree。
3. Agent 在对应工作目录中修改文件。
4. 服务端通过 Git 获取变更和文件 diff。
5. Turn 完成后捕获 checkpoint。
6. 用户查看 diff、评论和 Review 状态。
7. 用户可以恢复 checkpoint、回滚或继续对话。
8. 用户提交 commit、推送分支并创建 Pull Request。
9. Source Control adapter 负责与 GitHub、GitLab 等平台通信。

恢复 checkpoint 时，需要同时考虑文件系统状态和 Provider conversation 状态。如果 Provider 无法回滚自己的会话，服务端应该在修改文件系统前拒绝该操作。

## 16. 开发和运行入口

### 16.1 安装依赖

在仓库根目录执行：

```powershell
vp i
```

项目使用 Vite+ 提供的 `vp` 作为包管理器和任务运行器。workspace 包通过 `pnpm-workspace.yaml` 管理。

### 16.2 启动 Web 和服务端

```powershell
vp run dev
```

它会启动服务端和 Web 开发服务器，并在输出中打印配对 URL。首次使用浏览器访问时，应打开配对 URL 完成认证。

也可以单独启动：

```powershell
vp run dev:server
vp run dev:web
```

### 16.3 启动桌面端

```powershell
vp run dev:desktop
```

### 16.4 启动移动端

移动端位于 `apps/mobile`，常见命令包括：

```powershell
cd apps/mobile
vp run dev
```

原生运行和 EAS 构建脚本定义在 `apps/mobile/package.json` 中。Android 和 iOS 的原生目录通常由 Expo prebuild 生成，不应该把生成目录当作主要源码入口。

### 16.5 常用脚本

| 命令 | 作用 |
| --- | --- |
| `vp run dev` | 启动服务端和 Web。 |
| `vp run dev:server` | 只启动服务端。 |
| `vp run dev:web` | 只启动 Web。 |
| `vp run dev:desktop` | 启动桌面端。 |
| `vp run typecheck` | 执行 workspace 类型检查。 |
| `vp run check:changed` | 执行受影响文件的格式、lint、类型检查和测试。 |
| `vp test run <files>` | 执行指定测试文件。 |
| `vp run i18n:check` | 检查国际化资源。 |
| `vp run scenarios:prove` | 执行场景证明。 |
| `vp run build` | 构建 apps 下的应用。 |
| `vp run build:desktop` | 构建桌面端。 |
| `vp run mobile:install <ios\|android>` | 准备并安装移动端测试客户端。 |

## 17. 测试组织

项目测试大致分为以下几类：

- 单元测试：多数文件旁边的 `*.test.ts` 或 `*.test.tsx`。
- Web 浏览器测试：`*.browser.test.ts` 或 `*.browser.test.tsx`，使用真实 Chromium。
- 服务端集成测试：服务端模块和数据库、Provider、WebSocket 一起测试。
- 移动端测试：`apps/mobile` 中的 unit 和 React 测试。
- 场景测试：`scripts/scenarios/` 中的真实用户流程。
- 原生和发布测试：桌面端、移动端和 release smoke test。
- Evals：验证 Agent-facing 文案、MCP 工具描述和标题生成行为。

如果只是修改一个局部逻辑，优先运行对应测试文件和受影响包的类型检查。跨客户端或跨服务端协议的改动，需要同时关注 `contracts`、`client-runtime` 和所有客户端。

## 18. 按功能找代码

| 想了解的功能 | 建议入口 |
| --- | --- |
| Agent 如何启动 | `apps/server/src/provider/`、`packages/provider-core/` |
| Agent 如何产生线程消息 | `apps/server/src/orchestration-v2/`、`ProviderEventIngestor.ts` |
| Thread 如何保存 | `apps/server/src/persistence/`、`apps/server/src/orchestration-v2/` |
| 客户端如何连接 | `packages/client-runtime/src/connection/` |
| WebSocket 如何处理 | `apps/server/src/ws.ts`、`packages/client-runtime/src/rpc/` |
| RPC 协议在哪里定义 | `packages/contracts/` |
| Web 页面从哪里开始 | `apps/web/src/main.tsx`、`apps/web/src/AppRoot.tsx`、`apps/web/src/routes/` |
| 桌面端如何启动 | `apps/desktop/src/main.ts` |
| 移动端线程页面 | `apps/mobile/src/features/threads/` |
| 终端功能 | `apps/server/src/terminal/`、`apps/web/src/`、`apps/mobile/src/features/terminal/` |
| Git diff 和 checkpoint | `apps/server/src/checkpointing/`、`apps/server/src/git/` |
| Pull Request | `apps/server/src/sourceControl/`、`packages/source-control-core/` |
| 远程访问 | `apps/server/src/relay/`、`apps/server/src/peer/`、`packages/ssh/`、`packages/tailscale/` |
| MCP | `apps/server/src/mcp/`、`packages/client-runtime/src/mcpApps/` |
| 权限和认证 | `apps/server/src/auth/`、`packages/client-runtime/src/authorization/` |
| 多语言 | `apps/web/src/i18n/`、`apps/mobile/src/i18n/`、`apps/desktop/src/i18n/` |
| 性能和遥测 | `apps/server/src/observability/`、`apps/server/src/usage/`、桌面和客户端 telemetry 模块 |

## 19. 推荐阅读顺序

### 第一步：理解产品模型

1. `README.md`
2. `docs/internals/00_glossary.md`
3. `docs/internals/01_architecture.md`

重点理解 Environment、Project、Thread、Turn、Provider、Checkpoint 和 Client 的区别。

### 第二步：理解一次请求如何执行

1. `apps/server/src/orchestration-v2/`
2. `apps/server/src/provider/`
3. `apps/server/src/persistence/`
4. `packages/contracts/`
5. `packages/client-runtime/src/connection/`
6. `packages/client-runtime/src/state/threads.ts`

### 第三步：理解具体客户端

根据目标平台选择：

- Web：`apps/web/src/main.tsx` → `AppRoot.tsx` → `routes/` → `features/`
- Desktop：`apps/desktop/src/main.ts` → `app/` → `backend/` → `electron/`
- Mobile：`apps/mobile/index.ts` → `src/features/` → `src/state/` → `src/connection/`

### 第四步：理解扩展点

1. Provider：`packages/provider-core`、`packages/provider-acp` 和具体 Provider 包。
2. Source Control：`packages/source-control-core` 和平台实现包。
3. 远程连接：`packages/ssh`、`packages/tailscale`、服务端 `relay` 和 `peer`。
4. 外部工具：`apps/server/src/mcp/` 和相关 contracts。

## 20. 修改代码时的判断原则

- 只要涉及服务端和客户端通信，就先检查 `packages/contracts`。
- 只要涉及跨 Web、桌面端和移动端的连接或领域状态，就优先考虑 `packages/client-runtime`。
- Provider 的特殊行为应放在 Provider adapter 内，避免扩散到编排层和 UI。
- 外部 I/O 不应放进 Orchestrator 的状态决策和数据库事务中。
- 以服务端持久化状态为准，不要让客户端用本地时间或缓存推导线程最终状态。
- 涉及远程功能时，同时考虑本地、远程、Relay、SSH、Tailscale 和多设备连接。
- 涉及用户可见文字时，同时检查 Web、移动端、桌面端的翻译资源。
- 涉及客户端功能时，同时检查 Web、Desktop 和 Mobile 是否需要入口或能力适配。
- 修改原生能力时，优先确认是否应该放进独立进程、worker 或平台适配层。

## 21. 内部文档索引

| 文档 | 内容 |
| --- | --- |
| `docs/internals/00_glossary.md` | 领域术语。 |
| `docs/internals/01_architecture.md` | 系统边界、编排和 checkpoint 架构。 |
| `docs/internals/02_effect-services.md` | Effect 服务和错误处理。 |
| `docs/internals/03_providers.md` | Provider 和 ACP。 |
| `docs/internals/04_environment-auth.md` | 环境认证、MCP、Guest Link 和资源安全。 |
| `docs/internals/05_remote.md` | 远程路由、Peer Link 和预览。 |
| `docs/internals/06_t3-connect.md` | T3 Connect 和 Relay。 |
| `docs/internals/07_server-updates.md` | 服务端更新和崩溃恢复。 |
| `docs/internals/08_product-analytics.md` | 遥测和产品分析。 |
| `docs/internals/09_connection-runtime.md` | 客户端连接和同步运行时。 |
| `docs/internals/10_web-ui.md` | Web UI、样式和 React Compiler。 |
| `docs/internals/11_mobile-layout.md` | 移动端布局。 |
| `docs/internals/12_mobile-navigation.md` | 移动端导航。 |
| `docs/internals/13_mobile-development.md` | 移动端开发流程。 |
| `docs/internals/14_i18n.md` | 国际化。 |
| `docs/internals/15_testing.md` | 测试方式和场景测试。 |
| `docs/internals/16_performance-regressions.md` | 性能和数据传输预算。 |
| `docs/internals/17_scripts.md` | 仓库脚本和命令。 |
| `docs/operations/00_development.md` | 开发环境、启动、测试和构建。 |

---

如果你只想快速记住三件事，可以记住下面这三点：

1. `apps/server` 拥有真实环境并负责所有副作用。
2. `packages/contracts` 定义客户端和服务端的通信边界，`packages/client-runtime` 统一客户端连接和状态。
3. `apps/web`、`apps/desktop`、`apps/mobile` 是三种客户端表面，它们共享领域运行时，但各自负责平台 UI 和平台能力。
