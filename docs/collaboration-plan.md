# Getting PadAtlas ready for collaborators

What to add before and after other people start working on this, in the order it should be done.
Each item says what is there now and what is missing.

**Progress (14 December 2026):** the repository is on GitHub (public), with the first commits
pushed. Section 1 is done. Section 2 is done apart from `CODEOWNERS` (waiting for a second
maintainer). The analyzer and formatting warnings found on the way
are cleared, so CI treats every warning as an error.

From section 4, done: the tests moved to TUnit with coverage, a Linux job, the format check,
Dependabot, CodeQL, actions pinned to commits, and cancelling of superseded runs. Not done: ESLint is
in CI but not yet required and Prettier has not been run (no Node.js on the machine this was
written on); luacheck; the config schema check; code signing. Branch protection is
on for `main` (a pull request and the Windows and Linux jobs, no approval), labels are created, and
private vulnerability reporting is on. The Linux job passes; its first runs found three tests that
assumed Windows, now fixed. ESLint has had its first run in CI, with no errors.

From step 4, done: `app.js` is split into ES modules in `wwwroot/js` with no change to what the
code does, and each kind of config file has a JSON Schema in `config/schema`, kept in step with the
code by a test, plus an optional `formatVersion`. Still open from section 3: running ESLint and
Prettier over the modules for the first time, and luacheck.

From step 5, done: the light theme with a System / Light / Dark choice, the Windows title bar
following it, and the accessibility pass (names, announcements, visible focus, contrast checked by a
test, reduced motion, high contrast). Known gaps: arranging the buttons on a board is drag-only;
while an input is being chosen every key is taken as the choice, so Skip and Cancel are reached with
the mouse or Esc; and none of it has been tried with a real screen reader. The rest of section 5
(settings page, window behaviour, web host hardening) is not started.

From step 6, done: a daily log file with crash handling in both hosts, About and "Copy
diagnostics" on the Emulators page, `settings.json` versioned, saved in one step and never silently
replaced, and restore from backup with a limit of 50 copies a file. The log is a small class in
Core, not `Microsoft.Extensions.Logging`, so Core had no dependencies then (it has one since 18
December 2026, see below). Not done: a link to the
repository on the About card (there is no repository yet), and a way to change `BackupsKept` or the
log level from the page, which waits for the settings page.

From step 7, done: a release takes its version from the tag, has SHA-256 checksums and a build
provenance attestation, and uses the changelog section as its notes; `docs/releasing.md` says how
to publish one. ESLint now fails its job on an error. Translation groundwork: `lang/en.js` and
`t()`, with one module moved and a test that keeps the two in step. Not done: code signing (needs
a certificate or a SignPath application), submitting the winget manifest (it is written, in
`packaging/winget`, and validated, but not sent to winget-pkgs or tried with a real install), moving the
rest of the page's wording and the core's messages, and Prettier's first run. The release job ran
for the first time for 0.1.0 and passed; the checksums and attestation were checked on the download.

After 0.1.0: an Inno Setup installer (`packaging/installer`), built on every push and tried by CI
(installed, checked, removed). Code signing is to go through SignPath Foundation; the application
is the maintainer's to make. The winget manifest moves to the installer from the next version and
is submitted after signing. 0.2.0 is released with the installer, and its manifest is written.

After 0.2.0 (18 December 2026): Core has its first dependency, `Nefarius.ViGEm.Client`. It talks to
the ViGEmBus driver so a Steam Controller can be shown to Windows as an Xbox controller
(`VirtualPad.cs`), and is only called on Windows. The page still has none.

Where things stand (December 2026): about 3,600 lines; no commits yet and no remote; one CI
workflow that checks config, runs the tests, builds on Windows and publishes a release on a tag;
a README, a config guide and two roadmap docs; MIT licence. Dark theme only.

## 1. Before the first push

Small, and awkward to change once others have clones.

| Add | Why |
|---|---|
| `.gitattributes` | Fixes line endings per file type (`* text=auto`, `*.sh eol=lf`, `*.svg text`). Without it Windows and Linux contributors produce whole-file diffs. Also normalise the BOM: `PadAtlas.App.csproj` has one, the others don't. |
| `.editorconfig` | Indentation, charset, final newline, and the C# style and naming rules. This is what makes the coding standard enforceable instead of a matter of opinion in review. |
| `global.json` | Pins the .NET SDK (10.0.x, `rollForward: latestFeature`) so everyone and CI build with the same one. |
| `Directory.Build.props` | One place for `Nullable`, `ImplicitUsings`, `LangVersion`, `Version` (now repeated as `0.1.0` in each csproj), `TreatWarningsAsErrors` in CI, `EnforceCodeStyleInBuild`, and `AnalysisLevel=latest-recommended`. |
| `Directory.Packages.props` | Central package versions. Only WebView2 today, but it stops versions drifting once tests and logging packages arrive. |
| Fuller `.gitignore` | Start from `dotnet new gitignore`, keep `publish/`, add `publish-web/`, `*.zip`, `TestResults/`, `.idea/`, `.vscode/` (except shared settings). |
| First commit, then the GitHub repo | The name is settled as PadAtlas, so remove "Working name" from the README note first. |

## 2. Documents collaborators expect

| File | Contents |
|---|---|
| `CONTRIBUTING.md` | How to build, run and test; the three kinds of contribution (a config file, a core change, a page change) and what each needs; branch and PR rules; how to test against a real emulator safely. Move "Adding a controller or an emulator" detail here and link it from the README. |
| `docs/coding-standards.md` | See section 3. |
| `docs/architecture.md` | The one-page map: Core has no UI and no Windows-only code; App and Web are thin hosts over the same `Api`; the page is plain HTML/CSS/JS with no build step; emulators are config files first, adapters second; PadAtlas never writes MAME's file format. These are the rules a new contributor is most likely to break without knowing. |
| `CODE_OF_CONDUCT.md` | Contributor Covenant 2.1, with a real contact address. |
| `SECURITY.md` | How to report privately (GitHub private vulnerability reporting). Matters here: the web host has a key, a `--lan` mode, and writes to settings files on request. |
| `CHANGELOG.md` | Keep a Changelog format, with an Unreleased section updated in each PR. Replaces relying on `--generate-notes` alone. |
| `.github/ISSUE_TEMPLATE/` | Three forms: bug (app version, emulator and version, controller, OS, steps), new controller or emulator request, feature idea. Plus `config.yml` to turn off blank issues. |
| `.github/PULL_REQUEST_TEMPLATE.md` | What changed, how it was tested (which emulator, which controller), checklist: tests, config validated, changelog, docs, both themes checked. |
| `.github/CODEOWNERS` | Who reviews what. Not yet: add it when there is a second maintainer. |
| `CLAUDE.md` / `AGENTS.md` | Optional. Build, test and house-rule summary for AI assistants, pointing at the standards doc instead of repeating it. |

Also in the README: status badges (build, licence, latest release), a screenshot or short GIF, and
fix two places where a heading or bullet has lost its line break ("…are not flagged.- **Starts
simple.**" and "…not covered by them.## Layout").

## 3. The coding standards document

`docs/coding-standards.md`, short enough to be read. It should settle:

**All code**
- Comments say why, in plain words, as they do now. Keep that voice; it is a strength of the codebase.
- User-facing text: plain English, British spelling (the repo already uses "Licence"), no jargon,
  and every error says what to do next.
- No new dependency without a reason given in the PR. The page has none and the core has one
  (`Nefarius.ViGEm.Client`, for the virtual Xbox controller); that is worth protecting.

**C#**
- Formatting and naming come from `.editorconfig` and are checked by `dotnet format --verify-no-changes`.
- Nullable on, warnings are errors in CI.
- `AppException` is the only exception whose message reaches the user; anything else is a bug and is logged.
- Core stays free of UI and of Windows-only APIs; platform differences go in config or behind an interface.
- Every write to an emulator's file takes a backup first and refuses while the emulator runs. Tests must cover both.
- File I/O and process launches are async where the UI waits on them, with a timeout on anything that runs an emulator.

**JavaScript, HTML, CSS**
- No framework and no build step. `app.js` is 1,031 lines in one file: split it into ES modules
  (api, state, drawing, mapping, devices) before several people edit it at once.
- ESLint and Prettier as dev-only tools, run in CI. They don't ship.
- All untrusted text goes through `esc()` before `innerHTML`; prefer `textContent`.
- Colours only through CSS variables, never literal hex in rules or in `app.js` (this is what makes themes work).
- Every interactive element is reachable by keyboard and has an accessible name.

**Lua (MAME plugin)**
- Formatted with StyLua, checked with luacheck. State which MAME versions the plugin is tested against.

**Config files**
- Publish a JSON Schema for controllers and emulators (`config/schema/`) and reference it with
  `$schema` in each file. Contributors get completion and errors in their editor, and
  `padatlas-cli validate` and the schema must agree.
- Add a `formatVersion` field now, so the format can change later without breaking users' own files
  in `%AppData%\PadAtlas\config`.

**Git**
- `main` is always releasable. Work on short branches (`feature/…`, `fix/…`), merged by squash PR.
- Conventional Commits for PR titles (`feat:`, `fix:`, `docs:`), which also feeds the changelog.
- Semantic versioning; state what counts as breaking (config format, settings file, web API, CLI arguments).

## 4. CI and repository settings

Now: one Windows job. Add:

- **A Linux job** for Core, Web, Cli and the tests. The README says the core has no Windows-only
  code but has "only been run on Windows"; this makes the claim checked.
- **Format and lint steps**: `dotnet format --verify-no-changes`, the JS linter, luacheck, and the
  schema check on `config/`.
- **A real test framework.** The tests are one 363-line `Program.cs` with no framework. Moving to
  TUnit gives per-test results in PRs, filtering, and coverage. TUnit runs on
  Microsoft.Testing.Platform, so use its code coverage extension, not coverlet's VSTest collector.
  Report coverage; don't gate on a number yet.
- **Page tests.** The README notes the page isn't covered. A handful of Playwright tests against
  `PadAtlas.Web` with a fake emulator folder would cover the mapping flow.
- **Dependabot** (`nuget` and `github-actions`), **CodeQL** for C# and JavaScript, secret scanning
  and push protection.
- **Pin actions to commit SHAs**, and add `concurrency` to cancel superseded runs.
- **Release**: SHA-256 checksums beside the zips, version taken from the tag, release notes from
  the changelog. Later: code signing (unsigned exes trigger SmartScreen), a self-contained build,
  and a winget manifest.
- **Branch protection on `main`**: PR required, checks must pass (add a required approval once there is a second maintainer), no force-push,
  linear history. Turn on Discussions for questions so Issues stays for work.
- **Labels and milestones**: `good first issue`, `emulator`, `controller`, `ui`, `core`; a
  milestone per release.

## 5. Things the app itself should have

Standard for a desktop tool, roughly in priority order.

| Feature | Notes |
|---|---|
| **Light and dark themes** | The colours are already CSS variables in `:root`, so this is mostly a second set of values under `@media (prefers-color-scheme: light)`, plus `color-scheme: light dark` and a System / Light / Dark choice saved in settings. Three things need care: the SVG drawings in `config/drawings` must use `currentColor` or the variables; the WPF title bar must follow (`DWMWA_USE_IMMERSIVE_DARK_MODE`); and the accent (`#ffcc33`) and "pressed" colours need darker light-theme versions to keep contrast. The MAME overlay is separate and stays as it is. |
| **Accessibility** | The page has one ARIA attribute. Needs: keyboard access to every control and to the drawings, visible focus, names on icon buttons, live-region announcements for "press an input now", 4.5:1 contrast in both themes, `prefers-reduced-motion` for the pulse, and a Windows high-contrast check (`forced-colors`). Mapping state shouldn't depend on colour alone. |
| **A log file and diagnostics** | There is no logging. Add a rolling log in `%AppData%\PadAtlas\logs` (`Microsoft.Extensions.Logging` is enough) and a "Copy diagnostics" button giving app version, OS, emulator versions and the last errors. The bug template asks for this. Global handlers for unhandled exceptions in WPF and in the page. |
| **About and version** | Show the app version, licence and a link to the repo. "About this setup" exists but describes the emulator, not the app. |
| **Settings page** | Theme, config folder location, backups kept, log level. Add a version number to `settings.json` and write it atomically (temp file then rename); today a crash mid-write loses it and an unreadable file silently resets. |
| **Restore from backup** | Backups are taken on every change but can only be restored by hand. Add a list with "Restore", and a limit on how many are kept. |
| **Window behaviour** | Remember size, position and zoom; sensible minimum size; correct on high-DPI and at 125–200% scaling; single instance. |
| **Update notice** | The README promises the app "sends nothing anywhere". So it is opt-in only: off by default, with a setting and a "Check now" button that asks GitHub for the latest release and nothing else. Reword the README promise to say exactly that. |
| **Web host hardening** | Security headers (CSP, `X-Content-Type-Options`, no-referrer since the key is in the URL fragment), constant-time key comparison, rate limit on bad keys, optional HTTPS for `--lan`. |
| **Translations** | Not now, but stop making it harder: move user-facing strings in `app.js` and `Api.cs` into one table per language. |
| **First-run and empty states** | What the user sees with no emulator set and no controller connected, with one clear next step. |
| **Reload config without restart** | Already listed under Limits; contributors adding controllers will hit it constantly. |

## 6. Suggested order

1. Section 1, then the first commit and the remote.
2. `CONTRIBUTING.md`, coding standards, architecture note, PR and issue templates, branch protection.
3. CI: format and lint, Linux job, test framework, Dependabot, CodeQL.
4. Split `app.js` into modules, and the config JSON Schema. Do these before inviting UI or config
   contributors: both are where merge conflicts and review friction will come from.
5. Light theme and the accessibility pass together, since both touch every colour and control.
6. Logging and diagnostics, settings versioning, restore from backup.
7. Signing, winget, translations, page tests.

## Decisions

Made (14 December 2026):

- **Name:** PadAtlas is final.
- **Test framework:** TUnit.
- **JS tooling:** ESLint + Prettier.
- **Update check:** opt-in only, off by default.

- **Maintainers:** one for now, the repository owner. `CODEOWNERS` waits until there is a second;
  the code of conduct contact and security reports go to the owner, the latter through GitHub's
  private vulnerability reporting so no address has to be published. Branch protection can't
  require an approval with one maintainer, so require passing checks and a PR, not a review.