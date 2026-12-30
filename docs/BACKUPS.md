# QualiVision project recovery and upgrades

## Before publishing

1. Ask existing users to finish drafts, wait for **Saved locally**, export JSON for each project and keep original recordings and attachments outside browser storage. Leave the old site available if the origin is changing. A new domain, port, browser profile or storage prefix cannot automatically read the previous library.
2. Preserve the production origin, the Pages build flag and storage namespace. Test against a copy in a separate browser profile. Verify project IDs, task counts, marks, coder tracks, reports, clusters, materials and playback. Test both an inline library and an IndexedDB pointer. Never use a real research project as a test fixture.
3. Run `npm test`, `npm run build` and `npm run build:pages`. Publish the matching assets and HTML together. Close tabs running the old build. Avoid writing from an old build after migration because it does not understand version history.
4. Verify the pre-upgrade snapshot in Version history. Restore one version in a test profile, then restore the version immediately before that operation. Keep the previous build available for investigation. If rollback is necessary, use a separate profile and a compatible exported JSON. Never clear the original storage.

## What is protected

A project retains its existing schema and IDs. The versioned library envelope tracks the writer version and journals by project ID. A new release first validates the original data and checks migrations in memory. The first successful write stages pre-upgrade versions, changed project states, a previous-library recovery copy and the live library in one IndexedDB transaction. The original localStorage key switches only after commit and a second stale-tab check. Web Locks serialize cooperating writers where available. No merging is attempted. Local media keeps its existing storage keys.

Each retained version records the parent, source when restored, time, app and schema, modified areas, counts and browser or migration actor. Changed coder tracks carry pair, task, stream and side labels. A label is not a verified identity. Real AI transcript review records the model, interaction, operation version, recording, decision and accepted material ID if any. Declined text, API keys and OAuth tokens are not added to history. The optional research-session log remains separate. These local records are editable and are not a tamper-proof audit service. A future server should assign authenticated actor IDs and enforce permissions and revision checks.

On a storage error, export current work before leaving, free space elsewhere and retry. If a library is unreadable, local saving stops. Download the original library if offered and individual project JSON files from the recovery copy. The library JSON is for troubleshooting, not a single-project import. Browser eviction, device loss or clearing site data can destroy local history. Export history regularly. History and remote copies may include removed participants, private notes and transcripts. Apply the study’s retention rules to every copy.

## Google Sheets

### Current verification limit

The native Sheets save/read-back and conflict protection flows have been exercised online. Listing Google revisions worked, but direct in-app downloading of an older native Sheets revision failed in the tested browser. Do not rely on this as a verified one-click historical restore. The UI provides an Open Google version history link and an Open downloaded version input for XLSX files. Parsing a real Google-exported current workbook has been verified; a complete restore of an older Google revision still requires verification.

### Google Cloud 配置

1. 在[Google Cloud 控制台](https://console.cloud.google.com/apis/library/drive.googleapis.com)选择或新建一个项目，启用 [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com) 和 [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)。正式发布后请沿用同一个 Cloud 项目，避免失去对已有文件及应用专属属性的访问。
2. 在 [Google Auth Platform](https://console.cloud.google.com/auth/overview) 填写应用名称、支持邮箱和开发者联系方式。仅供组织内部使用时可按组织条件选择 Internal。允许外部 Google 账号时选 External，测试期间在 Audience → Test users 加入测试者，正式开放前按控制台要求完成发布和必要的验证。
3. Data Access 只添加 `https://www.googleapis.com/auth/drive.file`。这个权限可用于 Sheets 和 Drive 两个 API。无需全盘权限、Firebase 或服务账号。
4. 在 [Clients](https://console.cloud.google.com/auth/clients) 新建 OAuth 客户端，类型选 Web application。Authorized JavaScript origins 每行填一个来源。当前本机工作区填 `http://127.0.0.1:5187`。若通过 localhost 打开，则添加 `http://localhost` 和实际端口对应的来源，例如 `http://localhost:5187`。默认开发端口为 5173，只有实际使用时才添加对应来源。请保留当前工作区的地址，换主机名或端口会切换浏览器本地存储。线上版填 `https://shiyihe-neko.github.io`，不要附加 `/qualivision-studio/`。当前使用弹窗授权，Authorized redirect URIs 留空。此 Pages 域名下的其他站点与本应用共用浏览器来源，敏感项目宜使用独立可信域名。更换域名前先导出本地项目。
5. 在项目根目录的 `.env.local` 增加以下一行，用真实的 Web Client ID 替换示例值。仅使用公开的 Client ID。Client Secret、访问令牌和服务账号密钥都不应放入前端。

```dotenv
VITE_GOOGLE_CLIENT_ID=YOUR_WEB_CLIENT_ID.apps.googleusercontent.com
```

重启开发服务。发布 GitHub Pages 时在同一个目录执行 `npm run build:pages` 并发布新生成的 `dist-pages/`。CI 也可以直接向构建进程传入同名环境变量。未设置 ID 时，应用隐藏 Google Sheets 入口并保留所有本地功能。

### 费用与配额

[Sheets REST API](https://developers.google.com/workspace/sheets/api/limits) 免费。每个 Cloud 项目每分钟读写各 300 次，每个用户在同一项目内每分钟读写各 60 次。超额会限流。[Drive API](https://developers.google.com/workspace/drive/api/guides/quotas) 使用默认 Standard Tier 时没有 API 费用。无需开通 Scaled Tier。表格占用所有者的 Google 存储空间，额外存储、其他 Google 服务和 AI 模型费用另算。

### 使用与恢复

- 进入 **Version history → Google Sheets → Connect Google Sheets**，确认账号后选择 **Enable autosave**。应用在用户的云盘中按项目 ID 查找或创建一份原生 Google 表格。Drive API 管理文件、查找和历史版本，实际项目数据通过 Sheets API 读写。旧的 JSON 云端备份仍可读取，应用不会自动删除或改写它们。
- 启用后立即检查，之后约每分钟提交有变更的工作表。每次保存先读取现有数据，然后用一次 batchUpdate 提交变更，再回读核对。关闭前等待 **Saved to Sheets** 或点 **Save now**。断网时本地继续保存，恢复网络后会尝试补传。切换项目、重新加载、恢复或授权过期后需要重新连接并启用。Disconnect 只清除本次会话。浏览器在关闭时无法继续上传。
- 点 **Open spreadsheet** 查看数据。Participants 保存参与者，Tasks 保存任务，Codebook 保存编码本，Coding 通过 evidenceId 关联 Clips。Datasets 描述量表和匹配字段，Measures 按 _datasetId 记录得分等数值。Notes 和 AI reviews 等表会在项目有对应数据时出现。请保留原始记录文件和二进制附件。
- 可编辑姓名、笔记、得分等普通值。不要改动系统表名、列名、ID、Version、以 `@qv:` 开头的结构化值或隐藏的 _Text 长文本分段。公式与额外分析请放在新建且不与系统表重名的标签页。应用不会写入这些自定义标签页。
- 表格修改后，在应用里选择 **Refresh → Review → Restore this version** 读回本地，原本地版本仍可恢复。检测到双方修改时自动上传会暂停。选择 **Review sheet** 查看云端，或明确选择 **Save local as next version** 使用本地状态。更新前的检查无法锁住其他设备，避免同时编辑。这里没有多人实时合并。
- 新浏览器可选 **Restore from Google Sheets**。在 **Earlier versions** 查看 Google 返回的历史记录。原生表格通过 Drive 历史导出接口读取指定版本，无需固定版本。若历史列表不完整、浏览器无法下载或导出失败，可在 Google Sheets 的 **文件 → 版本历史记录** 里恢复，再在应用中读取。恢复旧版只更新本地，需重新连接并启用保存才会更新云端。只有旧 JSON 备份可能要求先永久保留再读取早期版本。
- 发布前用测试账号和样例项目验证首次连接、保存、改名、表格修改后读回、恢复、断网、授权过期、冲突和无授权时的本地升级。确认多次保存只对应一个表格 ID。

[OAuth client](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) · [Test users](https://developers.google.com/workspace/guides/configure-oauth-consent) · [Sheets scopes](https://developers.google.com/workspace/sheets/api/scopes) · [Revision download](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/download)

### 原件和换电脑

- 项目 JSON 包含文件标识和文件名或相对路径。浏览器在本机 IndexedDB 缓存导入的原件。仅启用 Sheets 自动保存时，应用会保留已有的 Drive 链接，新录音、视频、图片和 PDF 留在本机。文件名和相对路径可能包含身份信息。
- 在 **Version history → Google Sheets** 启用自动保存，点 **Upload originals**，核对账号后点 **Upload to Drive**。应用把本项目当前可读取的原件复制到用户的 `QualiVision · 项目名 · Originals` 文件夹，使用现有的 `drive.file` 授权。按项目和文件标识复用已上传的副本，同一文件重新导入生成新标识时可能再占用空间。新增或替换文件后需再次主动上传。上传过程中保持网页打开，等待 Sheets 保存成功。断开后重试会复用传完的文件，未传完的单个文件可能需要重新上传。
- **Originals** 表只记录路径、类型、文件标识，以及已上传文件的 Drive 链接、大小和版本标识。不要手动编辑这些字段。应用不会自动公开、共享或删除云端原件。共享表格不会自动授予附件权限。删除参与者时请按研究要求单独处理 Drive 副本、历史版本和本地缓存。
- 换电脑时，在开始页或新建项目窗口选择 **Restore from Google Sheets**，通过同一应用和 Google 账号连接，点 **Review**。默认将缺失的云端原件下载到新浏览器，首次使用需要网络和足够的本机存储。也可以取消下载先恢复项目，稍后在 **Version history → Google Sheets → Review → Get missing files only** 仅取回当前项目缺失的原件，保留新的本地编码。
- 本地文件缺失时，在 **Version history → Locate folder** 选取原始文件夹，核对路径后批量重连。浏览器不会直接读取硬盘路径，无法唯一匹配的文件需逐个重连。重连只更新本机缓存。表格的版本历史只能还原当时的引用，无法找回已被永久删除或替换的原件。请独立保留原始文件。
- 上线前用两个干净浏览器分别上传和恢复样例录屏、图片、PDF。核对播放、批注和任务位置，再测试拒绝授权、存储空间不足、断网重试和原件被移动或删除。

### 研究原始数据与报告

- 保存整个项目。切换分析时使用的编码方案不会删除另一套记录。Coding 里的 relation 记录同组主编码与备选编码的顺序，各自通过 evidenceId 指向 Clips 的时间范围。Coding tracks 保留命名轨道、双方标记和任务审核状态。Coding plans、Code revisions、Clip events 和 AI reviews 分别保留方案、版本及相关决策。旧项目按原有规则迁移，旧轨道合并为新编码本后可能需要重新审核。
- Materials 保存已导入的文本、来源关联和文本标注，Transcripts 保存转写。可单独添加 TXT、Markdown、SRT、VTT 和脚本文件。Python、R、JavaScript、TypeScript、SQL 与 Shell 脚本按纯文本保存，应用不会运行这些文件。文件夹扫描不会自动读取源代码正文。连接 Sheets 前检查文本中是否有密钥或身份信息。Measures 保存解析后的参与者或任务数据，包括零值和缺失值。保留原始表格以备核对格式。媒体、图片和 PDF 原件需另行保留。
- 图表在浏览器中计算。Add to report 让报告引用分析配置，Report preview 按当前项目重算，并临时生成用于导出的图表和证据索引。修改数据后请复核自己撰写的文字。已保存的聚类分组保留原成员。已下载的 HTML、Word 和 PDF 保留导出时的结果。
- 原有报告快照和手工引用的证据保留原样。自定义 SQL 和高级 Vega-Lite 使用 Add snapshot，避免在打开导入的项目时自动执行自定义查询或图表代码。这些快照会占用存储空间。
