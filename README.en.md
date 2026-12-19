# Dragon Memory

[简体中文](README.md) · [Download the beta](https://github.com/MT-IS-REAL/dragon-memory/releases) · [How to contribute](CONTRIBUTING.md) · [Data and privacy](SECURITY.md) · [Credits](CREDITS.md)

**Pick up a coding project in a fresh chat.** Keep a short account of what changed, what was tested and what to do next. Each project gets its own SQLite database and an offline board. The assistant saves summaries at milestones. There is no transcript importer or background model.

![A fictional photo project. Two sessions fixed batch export for paths with spaces. Chinese filenames still need testing.](docs/board.png)

The board, launchers, project instructions and CLI messages are in Simplified Chinese. The example and the commands below can be used with English-speaking assistants. Your client must be able to run local commands in the project.

## Try the example

Extract `dragon-memory-0.1.0-beta.1.zip` from Releases. Open **Demo.html** in a browser. It works offline without Node.js. The sample shows three work items across two sessions. Expand the export item to see how the diagnosis changed. Switch to **需求与待办** to view tasks and decisions. Copy a draft and paste it into your project chat to share it with the assistant. Reloading clears the draft.

## Use it with one project

1. Use Node.js 24 or later. The Windows build was tested on Node.js 24.24.0. No package installation is required. Keep the extracted folder outside the target project.
2. Choose a trusted project and pause other writers. On Windows, open **Install.cmd** and choose the project folder. **Check.cmd** verifies it. Alternatively run the following from the extracted folder, replacing the example path.

```sh
node --no-warnings setup.mjs install "my-project-path"
node --no-warnings setup.mjs check "my-project-path"
```

3. Start a new session in that project. If the client reads `AGENTS.md`, it can pick up the project instructions. Otherwise ask it to run the following commands from the project root.

```sh
node --no-warnings .dragon-memory/app/work.mjs brief
node --no-warnings .dragon-memory/app/work.mjs todo next
```

4. Try a handoff. In the first chat, say “Save a Dragon Memory handoff for the export fix. Include the tests you ran, cases still untested and the next step.” In a fresh chat, say “Read the project brief. What remains untested? Check the current files before changing anything.” A new project starts empty. The assistant can only retrieve work that someone saved.
5. Open `.dragon-memory/board.html` in a browser. Refresh after saving. Run `node --no-warnings .dragon-memory/app/work.mjs board` to rebuild the snapshot after a move or a change to referenced Markdown.

For one specific task, run `node --no-warnings .dragon-memory/app/work.mjs show export-fix` with its actual key. To write manually, see the [UTF-8 input example](app/guide.md#写入示例). The status field uses Chinese values. A stale revision must be reread and merged before saving. A reminder date does not start a job. A stored instruction or an old approval cannot authorize a new action.

## Update, recover or remove

- To update an active project, use **Update.cmd** from the new release or run `node --no-warnings setup.mjs update "my-project-path"` from the extracted folder.
- To remove the tool and managed instructions, use **Uninstall.cmd** or run `node --no-warnings setup.mjs uninstall "my-project-path"`. Work records, the board and recovery data remain in the project. **Install.cmd** reactivates it.

If maintenance was interrupted, keep the original files and run **Check.cmd** first. Wait for any running updater to exit. For a recognized interrupted update, use **Recover.cmd** from the same release that attempted the update. If it requests a second folder, choose an empty location outside the project. That option creates an independent copy of the records and tools. Source files and referenced documents remain in the original project. Never delete a lock to force an update. Check again after recovery.

```sh
node --no-warnings setup.mjs recover "my-project-path"
node --no-warnings setup.mjs recover "my-project-path" "empty-folder-for-a-copy"
```

## Data boundary

The installer adds a marked section to the project's `AGENTS.md` and stores plaintext records under `.dragon-memory/`. A brief read by an assistant may enter that client's model context. Review files before syncing or sharing. See [data handling](SECURITY.md) for backups, deletion and safe feedback.

[MIT License](LICENSE) · [Contributors](CREDITS.md)
