## What this changes

<!-- And why. Link the issue: "Fixes #12". -->

## How it was tried

<!-- Which emulator and version, which controller, the Windows app or the web host. -->

## Checklist

- [ ] `dotnet build PadAtlas.slnx` has no warnings
- [ ] `dotnet run --project tests/PadAtlas.Tests` passes, with a test for the change
- [ ] `dotnet run --project src/PadAtlas.Cli -- validate config` reports no problems
- [ ] `dotnet format PadAtlas.slnx --verify-no-changes` is clean
- [ ] `CHANGELOG.md` has a line under Unreleased, if a user would notice the change
- [ ] The README and docs are updated, if behaviour changed
- [ ] A change to the page was checked in the Windows app and in the web host, in the light and the dark theme
