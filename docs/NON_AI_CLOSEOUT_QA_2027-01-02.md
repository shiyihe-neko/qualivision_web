# Non-AI closeout · 2027-01-02

> 同日后续更新：用户已明确授权 Cloud Run 正式来源/文件范围调整，后端正式启用已验收为 **Closed PASS**。见[独立接入验收](PRODUCTION_HISTORY_QA_2027-01-02.md)。下文保留本次原始验收时尚待授权的状态；前端仍未发布新版。

本轮仅处理用户截图中的三个剩余项。开发和浏览器验收均使用独立合成项目，没有打开、修改或同步真实研究项目；未推送仓库、未发布前端。已验收的人工分析、Sheets 往返、冲突、报告冻结等基线没有重做。

## 结果与关闭条件

| 项目 | 本轮结果 | 状态 |
| --- | --- | --- |
| F07/R01：2–3 GiB、至少 100 文件的原生文件夹备份及新浏览器配置恢复 | 2,685,577,835 bytes（约 2.501 GiB）、106 个原件。原生目录写入完成；跨全新 Chrome 配置恢复；项目完全一致；106 个原件 CRC 校验、磁盘 SHA-256 全量比对通过；视频实际播放；中断、同尺寸损坏、取消检查得到拦截 | Closed PASS；实际新项目入口的检查→确认→恢复→播放→全量缓存比对亦通过 |
| I02：任务计数和过宽影响预览 | 报告覆盖范围明确写 task types；分析仍以任务实例计数。旧外部列名正确解析；纯数值结果不再依赖无关编码定义；混合编码、完成状态筛选、时间边界仍被跟踪 | PASS |
| P01：Google 历史服务正式构建接入 | 修正发布脚本遗漏服务地址；独立命名空间使用同一生产配置，学校账号真实调用 Cloud Run，HTTP 200，预览 Google revision 13，505、0、Missing 原样呈现 | 代码及生产配置的本地集成 PASS；正式来源开放尚未授权，未上线 |

**生产开关未关闭为“已完成”：** Cloud Run 仍只允许 `http://127.0.0.1:5187` 与指定测试 Sheet。自动审批拒绝加入正式网页来源并解除单个测试 Sheet 限制，因为这是扩大生产访问范围。已发出具体授权问题；未改用 CLI、其他账户或间接方式执行。用户确认之前维持现有门禁。前端仍是原先已发布的 v0.7.77。

## 三轮走查与修复

| 轮次 | 走查内容 | 发现及处理 | 验证 |
| --- | --- | --- | --- |
| 1：分析与报告 | 两人、两类任务、四个任务实例；数值表与编码证据并存；旧配方使用原始列名 | 原来把 distinct task names 写成 tasks；旧数值列名可能解析失败并误依赖编码。改为 task types，并只在明确选中的表中解析旧列名，优先保留已有前缀及内置指标语义 | 界面显示 4 tasks；报告显示 2 task types；旧数值配方产生均值 2 的图表 |
| 2：影响边界 | 修改定义、外部单元格、缺失任务参与者、编码/外部混合分析 | 纯外部数值结果去掉无关代码、原件和文本依赖；补上没有任务的参与者实际参与数值分析时的依赖。纯数值图表不再误写 Coding coverage | 修改 Compare 定义只影响编码结果和引用：2 items / 2 findings；独立 Imported score 不在影响列表；外部数值改动仍触发复核；混合编码仍触发复核 |
| 3：恢复与外部服务 | 原生大目录、全新配置、取消、损坏、Google 历史 | 增加逐文件进度与取消；中断写入主动 abort，完整 manifest 最后写入。发现首次恢复入口缺少进度/确认，新增检查、取消、确认预览，防止后台恢复覆盖用户正在创建的项目。发布构建显式注入可信 HTTPS 服务地址 | 原生选择器测试；全量字节比对；恢复播放；Cloud Run 真实预览；正式来源 403 被如实保留为待授权 |

## F07 测试材料及边界

- 项目：`synthetic-f07-20270102`，标题 `SYNTHETIC ONLY · Large folder recovery`。
- 80 个 32 MiB 的确定性二进制完整性文件，24 个小完整性文件、一份 SRT、一段 12 秒无声合成测试视频；**完整性文件不冒充大视频或研究 outcome**。
- 三个专用、未登录的 Chrome 配置：Source TEST、Recovery TEST、Native Restore TEST。未安装扩展或改动浏览器安全开关。
- 所有材料位于 [`outputs/non-ai-closeout-20270102`](../../outputs/non-ai-closeout-20270102)。使用系统选择器选择这个专用目录，没有选择真实研究目录。
- writer 为生产 `writeDirectoryBackup`；reader 为生产 `readDirectoryBackup`；原件保存使用生产 IndexedDB 存储；恢复后使用实际 ProjectApp。
- 初次跨配置检查耗时 37.1 秒，缓存恢复 2.4 秒；另一次全量缓存校验 37.379 秒。Chrome 报告存储用量 2,685,844,171 bytes、该配置配额 13,423,262,411 bytes。时间只代表这台 Mac、这套文件和当前 Chrome。
- 浏览器实际报告为 Chrome 157。观察到标签页内存约 49–171 MB；**不是严格采样的进程峰值或多浏览器性能结论**。
- 完整备份与源项目 JSON 一致，106 个备份文件 SHA-256 全量一致；新配置中 106 个缓存文件的长度与 CRC 全量一致。
- 浏览器中选入“同尺寸改坏首个原件”的完整目录，被明确拒绝为 `Missing or damaged original: synthetic-recording.mp4`。
- 真实中断目录缺少 manifest，被正式恢复入口拒绝；取消检查后项目保持原状。
- 最后一轮使用第三个全新 Chrome 配置，打开**实际 ProjectStart 新项目页**。第一次检查时取消，仍显示空项目库；第二次检查完成后明确点击 Restore backup，再进入 Workspace。视频从 0 秒开始播放，脚本及编码关联保留。随后在同一独立命名空间打开只读校验面板，确认项目和 106 个缓存原件全部与源数据一致；没有使用该面板的导入或恢复按钮。
- Safari/Firefox 保存文件夹、超大单视频、低磁盘/低配额、进程崩溃及所有设备矩阵不属于这个有限关闭条件，不能据此宣称均已通过。

## Google 历史读取

- 独立 QA 命名空间 `live-sync-20261230`，测试项目 `sample-live-sheets-qa-20261230-01`。
- 学校账号重新连接成功；保持自动保存关闭。仅预览旧版本后返回，未执行历史恢复、未向 Sheet 写回。
- 测试 Sheet：`1fzOwB16yBR4oqK7ZceogV-KchJffGTxRqxlF5z3f-M4`。
- revision `13`，界面日期 2026-12-30 18:22:49 MST，3 participants / 8 tasks / 37 marks；O01 score 505 / errors 17，O02 score 0 / errors Missing。
- 观察到 Cloud Run 预检 HTTP 204、读取 HTTP 200，返回 XLSX。没有读取、输出或保存 OAuth 令牌。
- 正式来源 `https://shiyihe-neko.github.io` 的实际预检仍为 403。控制台门禁字段也核对为未变。
- 生产配置模拟测试覆盖精确来源、相似恶意域名拒绝、无令牌拒绝、Google 权限拒绝原样保留、33 MiB 流式输出、受限测试文件和错误端点构建失败。

## 代码范围

| 文件 | 修改目的 |
| --- | --- |
| `prototype/statisticsData.ts` | 旧列名解析；共享数值输入判断；无任务参与者的实际数值样本 |
| `prototype/analysisDependencies.ts` | 只跟踪实际数值来源；保留混合编码、筛选和时间依赖 |
| `prototype/reportChecks.ts`, `LiveReport.tsx`, `Analysis.tsx` | 实际计算、图表回放和数值范围说明保持一致；不改保存的旧配方和冻结报告 |
| `prototype/reporting.ts`, `FindingWorkspace.tsx` | 区分任务类型与任务实例，修正帮助文字 |
| `prototype/directoryBackup.ts`, `LocalBackup.tsx` | 流式检查、进度、取消、写入中断保护 |
| `prototype/FolderRestore.tsx`, `ProjectForm.tsx` | 新项目页首次恢复的检查与确认流程 |
| `scripts/studio-services.mjs`, `build-pages.mjs` | 发布构建显式注入公开服务配置；拒绝不安全、带凭证或异常路径的端点 |
| `tests/fixtures/*Closeout*`, `*largeBackup*`, `tests/browser/LargeBackupChecks.tsx`, QA scripts | 独立合成夹具、原生规模验收、可重复完整性比对；不进入生产入口 |

未增加项目 schema、依赖包、Google OAuth scope、服务账户角色或用户数据字段。旧项目照常迁移；冻结报告没有被重写。旧的 live dependency tokens 在将来加载新代码时可能出现一次复核提示，不会自动替研究者批准。

## 证据

- [原生备份 SHA-256 全量结果](../../outputs/non-ai-closeout-20270102/evidence/native-backup-integrity.json)
- [跨配置缓存校验](../../outputs/non-ai-closeout-20270102/evidence/f07-browser-result.json)
- [实际新项目入口恢复后的全量校验](../../outputs/non-ai-closeout-20270102/evidence/f07-native-entry-result.json)
- [正式入口恢复后视频、脚本和编码](../../outputs/non-ai-closeout-20270102/evidence/f07-native-workspace.png)
- [恢复及播放](../../outputs/non-ai-closeout-20270102/evidence/f07-recovery.png)
- [同尺寸损坏拒绝](../../outputs/non-ai-closeout-20270102/evidence/f07-damaged-rejected.png)
- [中断备份拒绝](../../outputs/non-ai-closeout-20270102/evidence/f07-incomplete-rejected.png)
- [正式恢复对话框取消](../../outputs/non-ai-closeout-20270102/evidence/f07-check-canceled.png)
- [任务类型、图表及数值范围](../../outputs/non-ai-closeout-20270102/evidence/report-scope-and-charts.jpg)
- [精确影响项](../../outputs/non-ai-closeout-20270102/evidence/impact-preview.txt)
- [Cloud Run 实际响应与预览](../../outputs/non-ai-closeout-20270102/evidence/production-history-read.json)
- [生产门禁保持不变](../../outputs/non-ai-closeout-20270102/evidence/cloud-gate-unchanged.json)
- [读取服务与发布配置测试](../../outputs/non-ai-closeout-20270102/evidence/service-tests.txt)
- [领域回归：656/656](../../outputs/non-ai-closeout-20270102/evidence/domain-tests.txt)、[TypeScript](../../outputs/non-ai-closeout-20270102/evidence/typecheck.txt)、[生产构建](../../outputs/non-ai-closeout-20270102/evidence/pages-build.txt)均通过。读取服务/发布配置为 6/6。构建保留已有大包提示，没有新增依赖。

## 剩余事项

1. P01 原先待授权事项已由同日后续验收关闭：后端正式来源与文件范围已启用，两个独立测试 Sheet 读取通过。前端正式页面新版验收仍随未来经授权的前端发布执行，不计为本轮已上线前端。
2. F05：真实 AI 提供者、媒体作业、质量/成本/延迟验证。现有草稿审查和内部参与记录不等于真实模型效果已通过。
3. 多人协作：协调写入服务/事务与并发验收。Sheets 顺序冲突解决不等于已实现可靠的实时多人编辑。
4. 两个 case study、5–10 人专家研究仍是研究执行事项；没有招募，工程测试也不代替贡献验证。更广设备、无障碍、超大视频和可选扩展保留为后续矩阵，不重新打开已验收基线。
