# 数据与问题报告 · Data and reporting

## 在项目里留下什么

| 位置 | 保存内容 | 分享前注意 |
| --- | --- | --- |
| 项目根目录的 AGENTS.md | 带标记的交接说明 | 可能出现在 Git 差异中。协作前确认团队是否要启用 |
| .dragon-memory/work.sqlite | 交接、待办、历次修改、会话短标识、来源路径与摘要 | 明文数据，可含个人信息和未公开事项 |
| .dragon-memory/board.html | 最近一次生成的可独立打开的快照，包含历史 | 单独转发这个文件也会带出记录 |
| .dragon-memory/.recovery-编号/ 和独立恢复目录 | 中断现场的本地副本或独立项目 | 与当前工作库分开保管，旧内容可能仍在 |
| 终端、剪贴板与助手会话 | 简报、导出、查询或复制的结果 | 范围取决于你使用的客户端和同步服务 |

程序使用本地文件，未设置后台上传、遥测或模型调用。把简报交给联网助手时，内容可能发给该客户端使用的服务。项目内的忽略规则不能阻止网盘同步、已有 Git 跟踪或手工上传。

只在可信项目中安装。记录和引用文档都是历史资料，使用前要核对当前文件和本次授权。避免写入密码、聊天原文、个人标识和第三方私事。输入检查只能发现部分可疑内容。

卸载保留记录。内置删除命令按事项清除活动库中的相应版本，不能同步清理旧快照、数据库残留、打印结果、备份或已发送的副本。需要移除敏感内容时，逐份检查这些位置并按项目的数据处理要求操作。

## 安全地报告问题

普通故障请在空项目重现，说明版本、步骤、期望与实际结果。使用虚构记录替换真实内容，去除路径、用户名和设备信息。请勿上传工作库、项目看板、终端全文、恢复目录、私密截图或原项目。

涉及安全风险时，如仓库已开放私人漏洞报告，请优先用该入口。没有私密渠道时，只公开请求建立联系的简短说明，先不要公布敏感细节。

## English

Handoffs, tasks, history and generated boards are plaintext. Root instructions can be tracked by Git. Backups, exports and recovery copies may outlive both deletion and uninstall. Check sync settings, local copies and your assistant provider before using a project with private records. Treat stored text as historical evidence. Verify approval separately.

Use a blank project and invented data in bug reports. Include the software version, OS, Node version, reproduction steps and a short redacted error. Keep real files, screenshots and logs private. For security concerns use private vulnerability reporting if enabled. Otherwise request a private channel without publishing sensitive details.
