# Security

## Reporting a problem

Please report it privately, not in a public issue: on the repository's **Security** tab, choose
**Report a vulnerability**. Say what you did, what happened, and which version and system you
used. You should hear back within a week.

## Which versions are fixed

Only the latest release.

## What counts

PadAtlas changes the settings files of emulators on the computer it runs on, so these are treated
as security problems:

- Using the web host's API without its key, or learning the key from another page or device.
- Making PadAtlas read or write a file outside an emulator's folders or its own folder.
- Making PadAtlas run a program other than the emulator the user chose.
- A config file, or a file the page loads, that runs script in the page.
- The Windows app opening a network port or sending anything over the network.

## What is already known

- `padatlas-web --lan` is plain HTTP. Anyone on the network who sees the address can change
  emulator settings. It is meant for a network you trust, and the README says so.
- The key is in the address after `#`, so it is not sent to the server in the request line, but it
  is in the browser's history on the device that opened it.
