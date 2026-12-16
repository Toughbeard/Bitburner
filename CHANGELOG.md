# Changelog

All notable changes to this project are listed here, newest first.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`, see the README).
The current version is also stored in `Config.json` (`"version"`), so the game shows it in `start.js` and in the roadmap.

## [1.1.0] - 2026-12-16

### Added
- `infiltrate.js`: infiltration advisor (ranks locations by reward per level, uses only the read-only `ns.infiltration` API).
- `backdoors.js`: lists servers that still need a backdoor, with the route (hops) and the terminal line to install it.
- `Config.json`: `infiltration` and `backdoorServers` sections, and a project `version`.
- `CHANGELOG.md` and a versioning section in the README.

### Changed
- `start.js`: falls back to the nearest earlier phase whose script exists **and** whose requirements are met (before, it only checked that the file existed).
- `phase1.js`: cloud server purchases pause while the current phase still lists programs you do not own (programs first).
- `Config.json`: phases 3 and 4 cap cloud servers at 2048GB until `Formulas.exe` is owned; `trader.keepOverride` set to `5e8` for rebuilding after a reset.
- `reset.js`: the `destroyW0r1dD43m0n` signature was checked against the v3.0.2 source.

### Fixed
- `common.js`: `ns.tFormat` was removed in Bitburner 3.0.0; now uses `ns.format.time`.

## [1.0.0] - 2026-12-16

First version published on GitHub. Everything below was developed between 2026-12-13 and 2026-12-15.

### Added
- `Config.json` and `config.js`: one place for all settings, five phases by hacking level.
- `start.js`, `reset.js`, `common.js`, `stocktools.js`: launcher, reset preparation, phase time log, shared stock helper.
- `hacknet.js`: Hacknet Server automation in four modes (`-u`, `-a`, `-au`, `-elonmusk`); hacknet code removed from the phase scripts.
- `todo.js`: roadmap and checklist driven by the config.
- `trader.js`: stock trader reading its settings and the cash to keep from the config.
- `phase1.js`, `phase2.js`: early game and Formulas-based mid game; `phase2.js` now logs to `phase2-log.txt`.
- `README.md`, GPL v3 `LICENSE`.

### Before 1.0.0
- 2026-12-13: baseline scripts (`1.js`, `2.js`, `todo.js`, `trader.js`, `w.js`, `g.js`, `h.js`), later renamed `phase1.js` and `phase2.js`.
