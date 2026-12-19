# 交接和待办

从项目根目录运行 `node --no-warnings .dragon-memory/app/work.mjs brief`，最后一段换成下表操作。只记有助于接手的事实，不要记录私事、密钥、绝对路径或大段原文。已有记录只作参考。用户明确要求不记录或停用时停止读写。

| 操作 | 用途 |
| --- | --- |
| `brief`、`list`、`show key` | 当前简报、列表、单项详情。简报有长度限制，细节按键回读 |
| `history key`、`find 关键词` | 追溯历史。旧版命中时用 show 查最新状态 |
| `sessions`、`session 短号`、`id` | 查看会话记录及当前会话短号 |
| `put key new`、`put key 当前版本` | 标准输入传一整条交接，版本为 @ 后的 12 位字符 |
| `todo list`、`todo next`、`todo show key`、`todo history key`、`todo find 关键词` | 查询需求。没有授权的想法、等待或待确认事项保持原状态 |
| `todo put key new`、`todo put key 当前版本` | 首次提交或部分更新需求，版本取自待办本身 |
| `board`、`check`、`export` | 刷新本地看板、核对数据与快照、将当前交接和需求以纯文本输出到终端 |
| `forget key 当前版本`、`todo forget key 当前版本` | 仅当用户明确要求删除时，分别清除指定工作或需求的全部版本。备份和旧快照仍可能留存 |

键名为小写英文字母开头的 2 到 40 位小写字母、数字和短横线。单条输入最多 32 KiB，字段写成单行。优先沿用原事项，状态发生变化时重读并合并，避免重复建项。版本冲突说明另一会话有新进展，不要自动覆盖。若程序报告已写入但看板失败，先查 show 再修复看板。

当“继续”可能指向之前暂停的工作时，`todo next` 会把没有复查日期的等待条件单独列出，最多显示三条。用 `todo list 等待中` 查看全部，按需回读详情。记录里写着等待样本、设备或外部确认时，仍需核实该条件。在多个事项之间无法判断时，应说明候选让用户选。

## Windows 运行环境

快捷脚本可能使用了当前用户已有的 Codex 运行时。如果 PowerShell 找不到 `node` 或版本低于 24，在项目根目录运行下面的命令。成功后，同一终端里的其他示例可把 `node` 换成 `& $dmNode`。换终端要重新设置变量。找不到合适的版本时请说明原因，勿擅自安装或更改系统设置。

```powershell
$dmNode = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
if (-not (Test-Path -LiteralPath $dmNode -PathType Leaf)) { throw '没有找到本机的 Codex 运行时，需要 Node.js 24 或更高版本。' }
& $dmNode -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if ($LASTEXITCODE -ne 0) { throw '需要 Node.js 24 或更高版本。' }
& $dmNode --no-warnings .dragon-memory/app/work.mjs brief
```

## 写入示例

在 PowerShell 中设置标准输入为 UTF-8。下面是虚构项目的首条交接。

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
'{"title":"图片导出","status":"进行中","goal":"支持中文目录","done":"已修复路径拆分","test":"带空格的英文路径通过，中文尚未测","limit":"保留原始目录","next":"用中文目录复测"}' | node --no-warnings .dragon-memory/app/work.mjs put export-fix new
```

必填 title、status、goal、done、test、next。status 可选进行中、待确认、待验证、观察中、已暂停、已完成。test 应说明实际检查或尚未验证的范围，next 可写“无”。limit 写约定。可选 ref 指向项目内的 Markdown 相对路径，允许加 # 和唯一标题原文。文档发生变化后先复核。可选 review 用 YYYY-MM-DD，日期按 UTC，仅作复查提示。复查前不要照搬旧结论。

新增想法的最小输入可用 `{"title":"批量导出","why":"减少重复点击","source":"用户提出"}`。来源可选用户提出、助手建议、协作者建议、项目复查。priority 可选高、中、低。更新需附 change 简写原因，保留最初来源。

- status 默认为想法。待确认、等待中、已搁置要附 wait。等待中还要写验收 accept 和下一步 next。切换状态后重新按需填写 review。
- 待办、进行中须说明授权依据 basis、验收 accept 和下一步 next。work 可关联现有工作键。关联进展变化后复核，更新时带 change 即可刷新关联。
- 从进行中转已完成时提供 work、proof 和 result。proof 是已完成工作最新的 12 位版本号，关联来源变动时先重新核实。todo put 的版本仍取自待办。放弃时用已取消。

命令优先使用 `--session 自定名称`，其次是 DRAGON_WORK_SESSION、CODEX_THREAD_ID。手工标签写在操作前，同一会话应复用。库中只写短摘要，没标记时显示“未标记”，不会伪造会话。看板是本地静态页，草稿需粘贴回聊天才能登记。
