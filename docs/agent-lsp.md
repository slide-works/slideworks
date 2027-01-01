# C# language server for coding agents

Roslyn tells an agent about the errors in a `.cs` file without a build: compiler errors and analyzer errors (banned API,
SonarAnalyzer, Agoda.Analyzers), the ones that would fail the build. It does not replace the build or the tests, which
you still run with the scripts in `tools/agent/`. The allowed alternative for each rule is in
[house-rules.md](house-rules.md).

## Claude Code

### Set up once per machine

```bash
claude plugin marketplace add lahma/claude-roslyn-lsp
claude plugin install roslyn-adapter@claude-roslyn-lsp
claude plugin disable --scope user roslyn-adapter@claude-roslyn-lsp   # this repo's .claude/settings.json turns it on here
dnx claude-roslyn-lsp@1.4.0 --yes doctor --fix                         # downloads it now; otherwise the first session can fail to connect
```

It needs the .NET 10 SDK on `PATH`, in the version `global.json` asks for. Restart Claude Code afterwards. The `csharp-lsp` plugin is off in this repo
because its server, `csharp-ls`, does not report analyzer rules.

### Start the session inside the repo

The server opens the solution of the folder Claude Code was started in, and keeps it for the whole session. `cd` and
`--add-dir` do not move it. With several worktrees, start one session in each: a session's server refuses files in
another worktree.

### Getting the errors

- **You edited with Edit or Write in the main session:** errors come back by themselves. The first ones take about 30
  seconds, while the solution loads.
- **You are a subagent, or you wrote the file with a shell command:** nothing comes back by itself. Call
  `getDiagnostics` with the file's `path`, `scope: "file"` and `includeAnalyzers: true`. The tool may be deferred: find
  it with ToolSearch, `roslyn getDiagnostics`.
- **`status: "loading"`:** wait 15 seconds and call again.
- **A file you have just created:** an empty answer may only mean the server has not noticed the file yet. Wait 10 seconds
  and call again. If it is still empty, build that project once.

### Your session was started somewhere else

You cannot point the running server at this repo. Build the one project you edited after your first edit, so the
rules show up early:

```bash
dotnet build <repo>/src/<project> --no-dependencies
```

If you can choose how the session starts, start it inside the repo.

## If it does not work

- **`dnx` fails with "Failed to read NuGet.Config due to unauthorized access":** your `~/.nuget` belongs to another
  user. Set `DOTNET_CLI_HOME` to a folder you own, under `env` in `~/.claude/settings.json`.
- **Anything else:** run `dnx claude-roslyn-lsp@1.4.0 --yes doctor` inside the repo. It names the solution it would open.
- **Leave `CLAUDE_ROSLYN_LSP_SHARE=off` set.** With sharing on, the language server lost the solution when the plugin's
  other server restarted, and then reported every file as clean.
- **The `roslyn` server does not connect:** run `dotnet --version` inside the repo. If it fails, the SDK in `global.json`
  is missing or not first on `PATH`. Start Claude Code from a shell where that command works.
