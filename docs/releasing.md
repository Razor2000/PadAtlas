# Releasing

How a version of PadAtlas is published, and what is still to be set up. For maintainers.

## Publishing a version

1. In [CHANGELOG.md](../CHANGELOG.md), rename "Unreleased" to the version and date
   (`## [0.2.0] - 2026-12-20`) and add an empty "Unreleased" above it.
2. Set `<Version>` in [Directory.Build.props](../Directory.Build.props) to the same number, so a
   build from source says the same version as the release.
3. Merge that through a pull request as usual.
4. Tag the merged commit and push the tag:

   ```
   git tag v0.2.0
   git push origin v0.2.0
   ```

The Build workflow does the rest. On a tag it:

- builds and tests on Windows and Linux, as for any push;
- builds the app and the web host with the tag's version (`v0.2.0` gives `0.2.0`);
- builds the installer from [`packaging/installer/PadAtlas.iss`](../packaging/installer/PadAtlas.iss)
  with Inno Setup, then installs it, checks what it put there and removes it again (it does this on
  every push, not only for a release);
- writes `SHA256SUMS.txt` for the installer and the two zips;
- records a build provenance attestation for each of them;
- creates the GitHub release with those files and the checksums, using the changelog section for
  that version as the notes (GitHub's generated notes if there is no such section).

A release can't be published from a commit whose checks fail: the release job needs both build jobs.

## Checking a download

Either of these, in the folder the files were downloaded to:

```
sha256sum -c SHA256SUMS.txt
gh attestation verify PadAtlas.zip --repo Razor2000/PadAtlas
```

The first shows the file is the one that was published. The second shows it was built by this
repository's workflow from a commit in it, and needs the [GitHub CLI](https://cli.github.com).

## Not set up yet

### Code signing

The app's exe is not signed, so Windows SmartScreen warns the first time it is run. The attestation
above proves where a zip came from but Windows doesn't look at it. Signing needs a certificate, and
that needs a decision and an account that only a maintainer can make:

| Route | Cost | Notes |
| --- | --- | --- |
| [SignPath Foundation](https://signpath.org) | Free for open source | Apply with the repository; signing then runs from the workflow. The usual choice for a project like this. |
| Azure Trusted Signing | A monthly fee | Needs an Azure account and identity checks. Check its current name, price and whether it is offered to individuals where you are. |
| A certificate from a certificate authority | Yearly fee | The key has to live on a hardware token or a cloud HSM. |

Whichever is chosen, there are two things to sign in the Windows job: `PadAtlas.exe` after "Build
the app" (so the installer and the zip both hold the signed one), and `PadAtlas-setup.exe` after
"Build the installer". Both come before
"Zip them" and the upload, so the checksums and the attestation cover the signed files.

### winget

The manifest for each version is in [`packaging/winget`](../packaging/winget), one folder a
version, in the layout [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs) wants. It
has not been submitted there yet, so `winget install` does not find PadAtlas.

What the manifest says:

- For 0.1.0, which has no installer, the download is `PadAtlas.zip` holding a portable program
  (`InstallerType: zip`, `NestedInstallerType: portable`). winget unpacks it and adds a `padatlas`
  command, with no Start menu entry.
- From the next version the download should be `PadAtlas-setup.exe`: `InstallerType: inno` and
  `Scope: user`, without the two `NestedInstaller` entries. winget knows Inno Setup's switches for
  a silent install. That is the one to submit.
- The .NET 10 Desktop Runtime and the WebView2 Runtime are dependencies, so winget installs them
  if they are missing.

For a new version, after the release is published:

1. Copy the last version's folder to one named for the new version (and make the change above
   the first time).
2. Change `PackageVersion` in all three files, and `InstallerUrl`, `InstallerSha256` (from the
   release's `SHA256SUMS.txt`, in capitals), `ReleaseDate` and `ReleaseNotesUrl`.
3. Check it: `winget validate --manifest packaging\winget\0.2.0`
4. Try it, in a terminal run as administrator the first time:

   ```
   winget settings --enable LocalManifestFiles
   winget install --manifest packaging\winget\0.2.0
   ```

To submit, the folder goes to `manifests/r/Razor2000/PadAtlas/<version>` in a fork of
winget-pkgs and a pull request is opened there;
[`wingetcreate submit`](https://github.com/microsoft/winget-create) does both. Microsoft's checks
install the package on a clean machine, and a person reviews the first submission.

An unsigned exe is accepted, but signing first avoids the SmartScreen warning for people who
install that way.

### A self-contained build

The released app needs the .NET runtime installed. A self-contained build would not, at the cost of
a much larger download. Not planned until someone asks for it.
