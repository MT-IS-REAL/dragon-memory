# 版本记录 · Changelog

## 0.1.0-beta.1

首个 MIT 测试版。主要面向希望在同一个项目里换会话接着工作的用户。

- 会话交接保留目标、进展、验证、约定和下一步。对同一旧版本的并发修改会提示重读。
- 待办可以关联工作，区分想法、待确认、进行中和等待条件。引用的 Markdown 依据有变化时会提示复核。
- 项目看板支持按会话筛选、回看早期进度和复制单项交接。解压后可直接打开虚构项目的离线演示。
- Windows 提供安装、检查、更新、恢复和卸载入口。遇到中断，先检查，再按提示续完原更新或恢复到独立副本。

**从预览版更新**　工作库格式保持不变。正常启用中的项目可用新包的 Update.cmd。遇到旧版中断锁先保留原现场。详见[更新中断时](README.md#更新中断时)。

**Known limits** · Project-local storage, Chinese UI and explicit handoffs. No automatic transcript capture or multi-project sync. A copy recovered outside the source project does not include source code or referenced documents.

See the [English guide](README.en.md) for installation, upgrades and recovery.
