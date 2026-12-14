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
- writes `SHA256SUMS.txt` for the two zips;
- records a build provenance attestation for each zip;
- creates the GitHub release with the zips and the checksums, using the changelog section for
  that version as the notes (GitHub's generated notes if there is no such section).

A release can't be published from a commit whose checks fail: the release job needs both build jobs.

## Checking a download

Either of these, in the folder the zips were downloaded to:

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

Whichever is chosen, the signing step goes in the Windows job after "Build the app" and before
"Zip them", so the checksums and the attestation cover the signed files.

### winget

A manifest can be sent to [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs) once
there is a release to point at, because it holds the release's download address and its SHA-256.
Things to settle when writing it:

- The download is a zip holding a portable program, which winget supports
  (`InstallerType: zip` with `NestedInstallerType: portable`).
- The app needs the .NET 10 Desktop Runtime and the WebView2 Runtime. Both are winget packages and
  can be named as dependencies.
- [`wingetcreate`](https://github.com/microsoft/winget-create) writes and submits the manifest
  from a download address, and can update it from the release workflow for later versions.

An unsigned exe is accepted, but signing first avoids the SmartScreen warning for people who
install that way.

### A self-contained build

The released app needs the .NET runtime installed. A self-contained build would not, at the cost of
a much larger download. Not planned until someone asks for it.
