# Contributing to PadAtlas

Thank you for helping. This page says how to build and test the project, what each kind of change
needs, and how a change gets in.

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md). To report a security
problem, see [SECURITY.md](SECURITY.md) and do not open a public issue.

## Set up

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download) (`global.json` pins the version)
and, for the Windows app, the Microsoft Edge WebView2 Runtime, which Windows 10 and 11 already have.

```
dotnet build PadAtlas.slnx
dotnet run --project src/PadAtlas.App
dotnet run --project src/PadAtlas.Web
```

The web host and the core build and run on Linux and macOS; the Windows app does not.

## Before you open a pull request

Run all four. CI runs them too, on Windows and on Linux, and fails on any warning.

```
dotnet build PadAtlas.slnx
dotnet run --project tests/PadAtlas.Tests
dotnet run --project src/PadAtlas.Cli -- validate config
dotnet format PadAtlas.slnx --verify-no-changes
```

The tests use [TUnit](https://tunit.dev). Add `-- --treenode-filter "/*/*/CoreTests/*"` to run the
core tests alone, or `-- --coverage` for a coverage report. The tests run one at a time, because
several change things the whole process shares.

The page tests in `tests/PadAtlas.Tests/page` drive a headless Edge or Chrome. With no browser
installed they are skipped, and the test run says so.

For a change to the page, also run ESLint if you have Node.js (`npm install`, then `npm run lint`).
It is not yet a required check.

The tests never start an emulator or touch a real emulator's settings, and yours must not either:
work in a temporary folder, as the existing tests do.

## The three kinds of change

**A config file** (a controller, an emulator that keeps its controls in an ini file, a drawing).
No code is needed. [config/README.md](config/README.md) explains the format. Try the file in
`%AppData%\PadAtlas\config` first, then add it under `config/` and run the `validate config`
command above. In the pull request, say which controller or emulator version you tried it with.

**A change to the core** (`src/PadAtlas.Core`). Add or update a test for it. Read
[docs/architecture.md](docs/architecture.md) first: the core has no UI and no Windows-only code,
and anything that writes an emulator's settings has rules about backups and running emulators.

**A change to the page** (`src/PadAtlas.App/wwwroot`). The page is plain HTML, CSS and JavaScript
with no framework and no build step; please keep it that way. Check it in the Windows app and in
the web host, and add a page test where the change is to behaviour.

## Trying a change against a real emulator

PadAtlas copies an emulator's settings file to a `padatlas_backup` folder before every change, but
while developing, point it at a spare copy of the emulator, not the one you play on. PadAtlas
refuses to write while the emulator is running; don't work around that.

## How a change gets in

1. For anything larger than a small fix, open an issue first so the approach can be agreed.
2. Branch from `main`: `feature/short-name` or `fix/short-name`.
3. Keep a pull request to one subject. Give it a title in the form `feat: …`, `fix: …`, `docs: …`,
   `test: …` or `chore: …`.
4. Add a line to the Unreleased section of [CHANGELOG.md](CHANGELOG.md) if a user would notice the change.
5. Update the README or the docs when behaviour changes.
6. Pull requests are merged by squash, so `main` has one commit per change.

The style rules are in [docs/coding-standards.md](docs/coding-standards.md). Most are applied by
your editor from `.editorconfig` and checked by the build.

## Licence

PadAtlas is under the [MIT licence](LICENSE). By contributing you agree that your contribution is
under it too.
