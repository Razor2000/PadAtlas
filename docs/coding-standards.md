# Coding standards

Short on purpose. Where a rule is checked by a tool, the tool is named; the rest is checked in review.

## All code

- **Comments say why**, in plain words, and are kept true when the code changes. A comment that
  repeats the code is left out.
- **Text a user reads** is plain English with British spelling ("licence", "colour"), no jargon,
  and every error says what to do next.
- **No new dependency without a reason** given in the pull request. The page has none and the
  core has one (`Nefarius.ViGEm.Client`, which shows a Steam Controller to Windows as an Xbox
  controller), and that is worth protecting.
- **Files**: UTF-8 without a BOM, LF line endings, a final newline, no trailing spaces.
  `.editorconfig` and `.gitattributes` apply these.

## C#

Checked by the build (`EnforceCodeStyleInBuild`, analyzers at `latest-recommended`) and by
`dotnet format PadAtlas.slnx --verify-no-changes`. In CI a warning fails the build.

- Formatting and naming come from `.editorconfig`: four spaces, file-scoped namespaces, types and
  members in PascalCase, interfaces starting with `I`, private fields as `_camelCase`.
- Nullable reference types are on. Don't silence a warning with `!` unless a comment says why it
  can't be null.
- **Culture**: anything parsed from or written to a file uses `CultureInfo.InvariantCulture`, and
  string comparisons name their `StringComparison`. An emulator's settings file must not come out
  differently on a French or Turkish system.
- **Errors**: `AppException` is the only exception whose message is shown to the user. Throw it
  for things the user can fix. Anything else is a bug.
- **The core** (`PadAtlas.Core`) has no UI and runs anywhere .NET does. A call that exists on one
  system only is guarded and has an answer for the others. A difference that is only data
  goes in a config file.
- **Writing an emulator's settings**: take a backup first, and refuse while the emulator is
  running. Both must have a test.
- Anything that runs an emulator has a timeout.
- Shared settings belong in `Directory.Build.props`, and package versions in
  `Directory.Packages.props`, not in a project file.
- **Switching an analyzer rule off** is done in `.editorconfig` with a comment saying why, not with
  a `#pragma` in the code.

## The page (HTML, CSS, JavaScript)

- No framework and no build step. What is in `wwwroot` is what runs.
- Text that came from a file, an emulator or a device goes through `esc()` before it is put in
  `innerHTML`. Prefer `textContent`.
- Colours are the names at the top of `style.css`, never a literal value in a rule or in
  JavaScript: each name has a dark and a light value, and the page test checks that text can be read
  on its surface (4.5 to 1) in both. The exception is the pictures of devices (boards, keys, the
  mouse, the drawings), which are dark objects in both themes and use the `--stage` names. The
  light theme depends on this.
- Every button, list and box has an accessible name (the page test fails otherwise), state is never
  shown by colour alone, and anything that moves stops under `prefers-reduced-motion`.
- New wording goes in `wwwroot/lang/en.js` and is shown with `t('name', { values })` from `js/text.js`,
  so the page can be translated later. The lines are plain text; HTML stays in the code. Only
  `support.js` has been moved so far: move a module's wording when you are changing it anyway. A
  test checks that every line asked for exists and every line is used. Messages written by the
  core (`Api.cs` and the emulator classes) are not in a table yet.
- Two spaces of indentation, single quotes, semicolons.

The page is ES modules in `wwwroot/js`, loaded by the browser as they are. A value another module
needs is exported; one that changes is only assigned in the module that declares it.

ESLint (`npm run lint`, rules in `eslint.config.js`) runs in CI and an error fails its job.
Prettier is set up (`npm run format`) but has not been run over the page: its first run rewrites
most of the page's code, so it wants a commit of its own.

## Lua (the MAME plugin)

- Tabs, as MAME's own plugins use.
- The plugin asks MAME for what it shows; it does not read or write MAME's files itself.
- Say in the pull request which MAME version a change was tried with.

Planned: StyLua and luacheck in CI.

## Config files

- JSON with two spaces of indentation. One file per controller and per emulator.
- `padatlas-cli validate config` must report no problems.
- No game is special-cased: a file describes a controller or an emulator, never one title.

Planned: a JSON Schema for editors, and a `formatVersion` field.

## Tests

- A change to behaviour comes with a test. A bug fix comes with a test that failed before it.
- Tests work in temporary folders and never start an emulator or touch a real one's settings.
- A test is a TUnit `[Test]` whose `DisplayName` is a sentence saying what should be true.
- A page test waits for what it needs (`T.ready()`, `T.until(...)`) and never relies on running
  after another test.

## Git

- `main` is always releasable. Work on `feature/…` or `fix/…` branches and merge by squash.
- Pull request titles follow Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
- Versions follow semantic versioning. A breaking change is one to the config file format, the
  settings file, the web API or the command-line arguments.
- Never commit an emulator, a ROM, a BIOS, or a settings file with a key in it.
