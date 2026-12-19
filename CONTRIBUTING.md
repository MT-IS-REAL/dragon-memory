# 参与开发 · Contributing

## 复现问题

在空目录创建虚构项目，记录版本、期望、实际结果，以及能复现问题的最短步骤。省略账号、绝对路径、聊天内容与工作库。敏感问题见[数据与问题报告](SECURITY.md)。

## 开发检查

使用近期 Node.js 24.x，测试夹具需要 24.4 或更高版本。无需安装运行时依赖。在干净的源码目录执行以下命令。安装包用户只需把第一条的 `--source` 改成 `--bundle`，并跳过最后一条 Git 检查。

```sh
node --no-warnings test/check-release.mjs --source
node --no-warnings --test --test-concurrency=1 test/core.test.mjs test/recovery.test.mjs
node --no-warnings test/demo.mjs
git diff --exit-code -- Demo.html
```

- 第一条核对文件清单、许可、文档链接、启动器、演示标记和示例截图。请在干净目录运行，其他文件也会触发提示。人工审阅仍需核对示例、截图和将要提交的差异。
- 用例只在临时目录安装，覆盖旧指引、跨会话交接、并发修改、来源变化、等待条件、卸载和中断恢复。Windows 专用项在其他系统跳过，文件夹选择返回值由测试模拟。
- Demo.html 由虚构记录生成。请勿用真实看板替换。更新截图时审阅图片内容和元数据后，更新校验脚本里的图片摘要。
- 额外的浏览器测试需要自行备好的 Playwright 和 Edge。运行 `node --no-warnings test/ui.mjs`。可用 `DM_BROWSER` 指定本机已有的通道。测试使用离线页面和模拟剪贴板。

源码中的 GitHub Actions 配置在 push 和 pull request 时用 Windows 和 Ubuntu 运行上述命令。工作流仅申请读取仓库内容权限，没有发布步骤。浏览器交互和实际系统选窗另行验收。

## 校验压缩包

把 ZIP 和对应的 `.zip.sha256` 放在同一个目录，在该目录运行以下任一组命令。PowerShell 返回 True 或 sha256sum 返回 OK 表示文件与摘要一致。请从可信渠道核对摘要来源。

```powershell
$zip = 'dragon-memory-0.1.0-beta.1.zip'
(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -eq ((Get-Content -LiteralPath ($zip + '.sha256') -Raw) -split '\s+')[0]
```

```sh
sha256sum -c dragon-memory-0.1.0-beta.1.zip.sha256
```

## 维护者打包

仅源码仓库包含打包工具。使用 Git、Node.js 和 Python 3.10 或更高版本的标准库。在独立仓库核对 `release-files.json` 和提交内容，确保版本号、变更记录、示例和文档一致。先运行测试，再从干净提交生成文件。

```sh
python -I -B -S tools/package.py ../release-output
```

工具从当前提交逐个读取文件，保留 Windows 启动器的 CRLF，生成用户 ZIP、带开发配置的源码 ZIP 和对应的 SHA-256 文件。两包都会重新解压并核对。输出目录须位于仓库外，已有同名文件时停止。工具不包含发布、建仓或打标签步骤。

发布前从用户包验证新装、更新、卸载后重装、异常恢复和看板。发现问题时保留旧包和可用项目副本，修正版本再构建。数据格式有变化时需写明迁移和恢复方法。

## English

Use a clean checkout with a recent Node 24.x release. Run the four commands above for source checks, temporary-project tests and a reproducible fictional demo. Edge and Playwright are optional for the offline UI suite. Simulated folder choices do not cover native desktop interaction.

Reproduce issues with invented records. Describe your changes, checks and any remaining gaps. Review the [privacy notes](SECURITY.md) before posting a report. Changes to the installer or data format should describe recovery for existing projects.

Maintainers can run the Python command above in a clean standalone Git repository. It builds and verifies a user ZIP and a source snapshot with SHA-256 sidecars. It never pushes changes.
