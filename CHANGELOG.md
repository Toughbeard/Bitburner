# Changelog

All notable changes to this project are listed here, newest first.
Pre-releases use SemVer pre-release tags: `1.3.0-beta.1`, `1.3.0-beta.2`, ... come before the release `1.3.0`.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`, see the README).
The current version is also stored in `Config.json` (`"version"`), so the game shows it in `start.js` and in the roadmap.

## [Unreleased] (planned for 1.4.0)

- `DeepGreen` ("Only a true master may pass") and `OpenWebAccessPoint` have no solver yet; both need a look at the server's data or logs first (`run dnet.js scout spread logs`).

## [1.4.0-beta.1] - 2026-12-19

### Added
- `dnet-solvers.js`: solver for `AccountsManager_4.2` ("The password is a number between 0 and 100": tries the numbers in that range, zero-padded to the announced length). Seen on `metacorp`.

### Changed
- Scouts of an older pass stop on their own. Every `dnet.js` pass gets an id (`startPass`), the claim port stores it, and a scout with an older id claims nothing and exits. This ends the duplicate output caused by scouts left over from earlier runs.

## [1.3.0] - 2026-12-19

First version with the Dark Net. It folds together the pre-releases `1.3.0-beta.1` to `1.3.0-rc.2`.

### Added
- Dark Net tools: `dnet.js` (explorer; `scout`, `spread`, `depth=N`, `logs`, `watch`, `collect`, `caches`), `dnet-scout.js` (runs on a darknet server and reports its neighbours) and `dnet-solvers.js` (one solver per server model).
  - Solvers: `ZeroLogon`, `DeskMemo_3.1`, `FreshInstall_1.0`, `CloudBlare(tm)`, `Factori-Os`, `OctantVoxel`, `PHP 5.4`, based on the hints seen in the game and word lists from the game's own text files.
  - Passwords found by scouts are saved to a file through a game port; scouts claim servers through a second port so each is looked at once per run; `caches` opens `.cache` files (money, programs, stock keys; costs karma).
- `ram.js`: home RAM and the RAM cost of every script, marked fits / does not fit.
- `Config.json`: `home` (RAM reserve for utility scripts), `dnet`, plus the project `version` shown by `start.js` and the roadmap.
- `backdoors.js`: prints one line for all servers that are ready for a backdoor.
- `darkweb-buy.js`, `reset-install.js`, `reset-bitnode.js`, `infiltrate-go.js`: small helpers holding the Singularity calls.

### Changed
- Cloud servers are bought as a ladder: new servers start at the smallest size, then the smallest server is doubled step by step up to the phase cap, so the fleet grows evenly with income.
- The phase scripts keep `home.reserveGB` of home RAM free (never more than half of a small home server) instead of using about 84% of it for hacking and `share()`.
- Singularity functions cost 16 times their normal RAM until you own Source-File 4, even if never called. `darkweb.js` (was about 65GB) and `reset.js` (was about 600GB) are small again because the calls moved into the helper scripts. `reset.js` also stops the worker threads on home before starting them.
- The roadmap shows only the effect of the BitNode level you are working on, with a full stop.

### Fixed
- `ram.js` crashed on `Config.json` (a `.js` search also matches `.json`).
- A loop variable named `attempt` made `dnet-solvers.js` 10GB bigger, because the game counts RAM by name and `ns.codingcontract.attempt` has the same name (13.3GB, now 3.3GB).
- Cache messages showed "karma --5".

### Known issues
- Scouts from an earlier run keep running until they finish and may print duplicates; wait a minute between runs.
- Darknet servers move, so a login can fail with "Direct Connection Required"; run again.
- `OctantVoxel`, `PHP 5.4`, `Factori-Os` with other hint wordings and the `caches` option on every server type have only been seen partly in the game.

## [1.2.0] - 2026-12-17

### Added
- `fcc.js`: lists **every** coding contract on the network: server, hops to reach it, contract file, type, tries left, and a paste-ready `connect ...; run <file>; home` line. Optional type filter (`run fcc.js prime`): case and accents do not matter, several words must all match (`run fcc.js stock iv`), common misspellings like `ceaser` work, and `run fcc.js --help` lists the words that work for all 30 contract types. Written from scratch; it replaces the third-party `fcc.js` that only ever reported one server.
- `darkweb.js`: dark web shopping list (TOR router and programs: what is missing, price, affordable now, terminal commands). `run darkweb.js buy` buys for you with Source-File 4.
- `infiltrate.js games`: cheat sheet for the 8 infiltration mini-games (task and keys), plus extra location info (all three rewards and the health a failed run costs).
- `help.js` and `--help` (or `-h`) for every script with options: `infiltrate.js`, `fcc.js`, `darkweb.js`, `hacknet.js`, `reset.js`, `backdoors.js`, `trader.js`, `start.js`. It prints the usage right in the terminal.
- `Config.json`: `terminalOutput` (`important` or `full`). In `important` mode the phase scripts print only what needs your attention to the terminal; everything still goes to `phase1-log.txt` / `phase2-log.txt`.
- `Config.json`: `infiltrationGames` table and the optional `DarkscapeNavigator.exe` entry (Dark Net access).

### Changed
- `phase1.js`, `phase2.js`: deployment details (nuked servers, per-target thread plans, share threads) and owned-item checklist lines go to the log file only unless `terminalOutput` is `full`. Purchases, errors, phase and trader messages still print.
- `trader.js`: `reportTicks` 0 now documented as "never print".
- `Config.json`: program prices, create levels, TOR cost and stock item costs were checked against the v3.0.2 source and the "from memory" warning was narrowed to the augmentation hints.
- `todo.js`: optional programs are not part of the checklist.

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
