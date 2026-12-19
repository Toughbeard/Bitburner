# Bitburner Automation Scripts

A set of heavily commented scripts for [Bitburner](https://github.com/bitburner-official/bitburner-src) **v3.0.2** that automate the repetitive parts of the game and leave the decisions to you.

> Game version: written and played on Bitburner v3.0.2. Bitburner's API changes between major versions (for example `ns.tFormat` was removed in 3.0.0), so if you run another version, expect to fix a few function names.

---

## Why this exists

Bitburner is a programming game, but a lot of it is repetition: nuking servers, rebuilding the same hack/grow/weaken setup after every reset, buying servers, watching the stock market, remembering what to buy next. This project exists to:

1. **Automate the repetitive things.** Deploying workers, buying cloud servers, trading stocks, tracking how long each phase takes and preparing a reset are all done by scripts.
2. **Keep the game fun, and keep the player involved.** The scripts never play the whole game for you. They tell you what to do next (a roadmap printed in the terminal), and the big decisions stay yours: when to reset, which augmentations to buy, which hacknet mode to run, what to change in the config.
3. **Teach programming.** Bitburner is a good place to learn JavaScript, so every script explains *why* each line is written, not just what it does. The rule for this repo is: **no spaghetti code, and every line explained.** If you can read a comment and understand the line below it, the script has done its job.

---

## How it works, in one picture

```
                         Config.json
        (phases, trader settings, price tables, BitNode order, hacknet settings)
                              |
                          config.js            <- the only file that reads Config.json
        ______________________|_____________________________
        |            |             |             |          |
    start.js     phase1.js     phase2.js      trader.js   hacknet.js
  (launcher)   (early game)   (mid/late)    (stock bot)  (4 modes)
        |            \             /              ^
        |             \           /               |
        |           todo.js + common.js ----------+   (roadmap, phase timer, starts the trader)
        |
    reset.js  -> logs phase time, stops scripts, sells stocks, (optionally) installs / destroys BitNode
```

**Config.json is the top of the pyramid.** It decides how the game is played. Every other script pulls its numbers from it, so you change a setting in *one* place. Most scripts re-read it every cycle, so edits apply while they run.

---

## Phases

Your hacking level decides which of five phases you are in. A phase applies while your level is *below* its `untilLevel`.

| # | Name | Until level | Trader keeps | Cloud server cap | Script |
|---|------|-------------|--------------|------------------|--------|
| 1 | Early game | 150 | $50m | 64 GB | `phase1.js` |
| 2 | Expansion | 500 | $1b | 512 GB (until you own `Formulas.exe`) | `phase1.js` |
| 3 | Mid game | 1000 | $20b | 2048 GB (until you own `Formulas.exe`) | `phase2.js` |
| 4 | Late game | 2000 | $80b | 2048 GB (until you own `Formulas.exe`) | `phase2.js` |
| 5 | End game | 3000 (stays active after) | $1t | none | `phase3.js` (not written yet) |

Why five phases: with few augmentations the early phases take a long time and let you see which augmentations change the game. With many augmentations (about 70 in the author's game) your hacking level shoots up after a reset and the game "fast-forwards" through phases 1 to 4 in minutes. `phase-time-log.txt` records how long each phase really took, so you can see that speed. Cloud purchases also pause while the current phase still lists missing programs, so money goes to programs first.

These are the author's values. Change them in `Config.json`. When a phase script does not exist yet, `start.js` falls back to the nearest earlier phase's script.

---

## Script list

### Core scripts

| File | What it does |
|------|--------------|
| `Config.json` | The single source of truth: phases, trader settings, program and stock price tables, BitNode notes and order, hacknet settings, log file names. Keys starting with `_` are human notes. |
| `config.js` | Reads and validates `Config.json` and offers helpers (`currentPhase`, `keepFor`, `cloudCap`, `nextBitnode`, ...). The only script that parses the file. |
| `start.js` | The launcher. Starts the phase clock, stops scripts from other phases, starts the script for your current phase and the trader. Safe to run again at any time. |
| `phase1.js` | Early game. Roots servers, picks targets, deploys hack/grow/weaken workers, buys cloud servers (within the phase's size cap), and uses leftover RAM for `share()`. |
| `phase2.js` | Mid/late game. Needs `Formulas.exe`. Plans exact thread counts per target with the formulas API and deploys balanced hack/grow/weaken sets. |
| `trader.js` | Long-only stock trader that uses 4S forecasts. Keeps a configurable amount of cash uninvested. Re-reads the config every tick. |
| `hacknet.js` | Buys and upgrades Hacknet Servers in four modes (see below). |
| `infiltrate.js` | Infiltration advisor. Ranks the locations you can infiltrate by reward per level (reputation, cash or Shadows of Anarchy rep), shows what a failed run costs, and `games` prints a cheat sheet for the 8 mini-games. You still play them yourself. |
| `fcc.js` | Find Coding Contracts: every contract on the network with its server, route, type and tries left. |
| `dnet-solvers.js` | One solver per Dark Net server model (add a new one when you meet a new model). Shared by `dnet.js` and the scouts. |
| `dnet-scout.js` | Started by `dnet.js scout`: runs on a darknet server and reports its neighbours. Self-contained, never started by hand. |
| `dnet.js` | Dark Net explorer: lists the darknet servers next to where it runs, logs in where a solver exists, saves working passwords (also the ones its scouts find deeper in the network), shows hints for the rest, sends scouts deeper with `scout spread`, and can open `.cache` files with `caches`. |
| `darkweb.js` | Dark web shopping list: what the TOR router and programs cost, what you can afford, the terminal commands, and automatic buying with Source-File 4. |
| `backdoors.js` | Lists servers that still need a backdoor (faction servers first) with the terminal line to install it. Without Source-File 4 backdoors cannot be automated. |
| `todo.js` | The roadmap and checklist. Reads the config and prints what phase you are in, what is missing, which BitNode is next and how to reset. |
| `reset.js` | Prepares a reset: logs the phase time, stops scripts, sells all stocks, and optionally installs augmentations or destroys the BitNode. |
| `ram.js` | RAM report: home RAM, the RAM cost of your scripts, what fits right now. |
| `darkweb-buy.js`, `reset-install.js`, `reset-bitnode.js`, `infiltrate-go.js` | Tiny helpers started by `darkweb.js buy`, `reset.js install` / `bitnode` and `infiltrate.js go`. They hold the Singularity calls, which cost 16 times the normal RAM until you own Source-File 4, so the scripts you run often stay small. Never run them by hand. |
| `help.js` | Tiny helper behind `--help`, so every script with options prints its usage the same way. |
| `common.js` | Shared helpers: keeps the trader running, tracks how long each phase lasts. |
| `stocktools.js` | The "sell every share" routine, kept separate so scripts that do not trade do not pay its RAM. |

### Worker and helper scripts

| File | What it does |
|------|--------------|
| `w.js`, `g.js`, `h.js` | Tiny endless loops that weaken, grow and hack a target (`run w.js <target> -t <threads>`). They are deliberately minimal to use as little RAM as possible. |
| `share.js`, `b.js` | Written by the phase scripts themselves, so you do not upload them. `share.js` (both phase scripts) puts spare RAM into `share()` to boost faction reputation gain; `b.js` (`phase1.js` only) installs backdoors and needs Source-File 4. |

---

## Installing

1. Copy **all** the `.js` files and `Config.json` to your **home** server, in the same folder. The name `Config.json` must be capitalised exactly like that.
2. Make sure `w.js`, `g.js` and `h.js` are on home too.
3. Run:

```
run start.js
```

Tip: `alias start="run start.js"` saves typing.

---

## Everyday use

| Goal | Command |
|------|---------|
| Start (or restart) everything for your current phase | `run start.js` |
| See what to do next | Read the `ROADMAP` lines printed by the phase script (also in `phase1-log.txt` / `phase2-log.txt`) |
| Change settings | Edit `Config.json` (re-read automatically) |
| See the usage of any script | `run <script> --help` (for example `run hacknet.js --help`) |
| Quieter terminal | `"terminalOutput": "important"` in `Config.json` (default); `"full"` prints every line again |
| Sell all stocks by hand | `run trader.js sell` |
| See how long each phase took | Open `phase-time-log.txt` |

### Infiltration

`run infiltrate.js` (or `cash`, `soa`) lists the best locations for your current stats; `run infiltrate.js games` prints a cheat sheet for the mini-games. Infiltration is deliberately **not** automated: in v3.0.2 the game treats scripted key presses as a failure and hospitalizes the player, so the script only uses the read-only `ns.infiltration` API. That also keeps the one hands-on part of the game in your hands.

### The reset flow

When you decide you are ready to install augmentations or destroy a BitNode (that decision stays with you):

| Command | What happens |
|---------|--------------|
| `run reset.js` | Writes the phase time to the log, stops the phase scripts (otherwise they would restart the trader), stops the trader, sells all stocks. Then **you** install augmentations or destroy the BitNode by hand. |
| `run reset.js install` | Same, then installs augmentations. Needs Source-File 4. |
| `run reset.js bitnode` | Same, then destroys the BitNode and enters the next one from your order. Needs Source-File 4. |

After the reset, run `start.js` (the install / bitnode modes run it automatically).

### Hacknet modes

Hacknet code lives only in `hacknet.js`.

| Command | Mode |
|---------|------|
| `run hacknet.js -u` | **Upgrade.** Spends a share of cash each cycle on the best-payback upgrade and buys new servers only while earnings stay above the return ratio. For slow, long-term income. |
| `run hacknet.js -a` | **Achievement.** Buys servers only, never upgrades. |
| `run hacknet.js -au` | **Buy all, then upgrade.** |
| `run hacknet.js -elonmusk` | **Away mode.** Buys every server and every upgrade with all cash above `minCash`, then exits. |

---

## Configuration guide

`Config.json` sections:

| Section | Purpose |
|---------|---------|
| `phases` | Phase names, `untilLevel`, `keep` (trader cash), `cloudMaxRam`, `cloudCapUntil`, script, required files, goal text. |
| `home` | `reserveGB`, `reserveMaxShare`: home RAM the phase scripts leave free for utility scripts. |
| `trader` | `keepOverride` (manual cash to keep, `null` = off), `defaultKeep`, `maxShare`, `minTrade`, `buyAt`, `sellBelow`, `tickMs`, `reportTicks`, `autoStart`. |
| `hacknet` | `alloc`, `minCash`, `maxNodes`, `maxCores`, `returnRatio`, `checkMs`, `achievementNodes`. |
| `programs`, `stock`, `tor` | Prices and where to buy things, used by the checklist. |
| `bitnodes`, `bitnodeOrder` | Notes on each BitNode and the order you want to pursue them. |
| `files`, `startScript` | Log and state file names, and the script run after a reset. |

Numbers use exponent notation: `5e7` is $50 million, `1e9` is $1 billion, `1e12` is $1 trillion.

---

## How to read the code (for learners)

Suggested reading order, from simplest to most complex:

1. `w.js`, `g.js`, `h.js`: a loop and one game function each.
2. `stocktools.js`: a loop over stocks.
3. `config.js`: reading a file, parsing JSON, validating it, small helper functions, `export`.
4. `common.js` and `start.js`: importing from other files, timestamps, state saved to a file.
5. `todo.js`: building text lines from data.
6. `trader.js`: a long-running loop with decisions.
7. `hacknet.js`: a table of modes, a payback calculation, a budget loop.
8. `phase1.js` and `phase2.js`: the biggest scripts: server scanning, planning, deployment.

Ideas used throughout: small functions with one job, settings in a config file instead of constants buried in code, guard clauses (`if (bad) return`) instead of deep nesting, and a comment on every line explaining *why* it exists.

---

## Learning note: how the game counts RAM

The game does not measure what a script *does*; it reads the code and adds up the RAM cost of every **name** that matches a game function, anywhere in the file (variables and properties included). Two lessons from this project:

1. A loop variable called `attempt` made a helper script 10GB bigger, because `ns.codingcontract.attempt` costs 10GB. Avoid names of game functions (`attempt`, `hack`, `grow`, `exec`, `run`, `scan`, `ls`, `read`, `write`, ...) for your own variables.
2. Singularity functions cost 16 times more until you own Source-File 4, even if the code never reaches them, so they live in tiny helper scripts that are started only when needed.

`run ram.js` shows what each of your scripts costs.

## Status and honesty notes

- **Tested in the game by the author:** the reset detection of the phase timer (a manual reset is logged as "found afterwards"), chaining terminal commands with `;`, `start.js`, `phase1.js` (after a reset), `phase2.js` (including the fallback when `phase3.js` is missing), `trader.js`, `todo.js`, `config.js`, the phase time log, and `reset.js` in its plain mode (full cycle: `reset.js`, install augmentations by hand, `start.js`).
- **Also tested in the game:** `infiltrate.js` (ranking output) and `backdoors.js`.
- **Tested in the game:** `fcc.js`, `darkweb.js`, `infiltrate.js games`, `ram.js`, `dnet.js` with `scout spread` and `caches` (solvers `ZeroLogon`, `DeskMemo_3.1`, `CloudBlare(tm)`, `FreshInstall_1.0`, `Factori-Os`), the password port collector, the claim port (mostly).
- **Included but not yet seen in the game:** the `OctantVoxel` and `PHP 5.4` solvers, the `AccountsManager_4.2` solver and the stop-old-scouts check (1.4.0-beta.1). `OpenWebAccessPoint` and `DeepGreen` servers have no solver yet.
- **Known behaviour:** Darknet servers move and the network regenerates, so a login can fail with "Direct Connection Required" (run again), and a pass stops scouts left over from earlier passes (1.4.0).
- **Not yet run in the game:** `hacknet.js` and the `install` / `bitnode` modes of `reset.js` (they need Source-File 4). They pass a syntax check only.
- **`phase3.js` does not exist yet.** It is planned for the end game once Source-File 4 is owned.
- **Needs verification** (also marked inside `Config.json`):
  - price tables, TOR cost and program create levels were written from memory;
  - a few BitNode notes (BN5, BN8, BN11, BN12) where the documentation pages disagree;
  - the `destroyW0r1dD43m0n` signature was checked against the v3.0.2 source, but `reset.js install` / `bitnode` themselves are untested (they need Source-File 4);
  - what the hacknet achievement requires (`achievementNodes` is a placeholder).
- "I do not know" is an accepted answer in this project: where something could not be confirmed, it is flagged instead of guessed.
- The stock trader can lose money. Use it at your own risk; it is a game, but the scripts are not financial advice.

---

## Versioning

The project uses [Semantic Versioning](https://semver.org/): `vMAJOR.MINOR.PATCH`.

| Part | Raise it when | Example |
|------|---------------|---------|
| MAJOR | you change something that breaks existing setups, for example the layout of `Config.json` | `v2.0.0` |
| MINOR | you add a script or a feature that does not break anything | `v1.2.0` |
| PATCH | you fix a bug or a typo | `v1.1.1` |

How a change is released:
1. Edit the files and add a short entry to `CHANGELOG.md` under a new version heading.
2. Update `"version"` in `Config.json`; `start.js` and the roadmap show it, so you can see which version runs in the game.
3. Commit, then create a Git tag or a GitHub Release named `v1.1.0` (Releases > Draft a new release > Choose a tag).

**Pre-releases:** a version being tested uses a SemVer pre-release tag: `v1.3.0-beta.1`, `v1.3.0-beta.2`, ... and the finished version is `v1.3.0`. A pre-release always sorts *before* the release it leads to. On GitHub, tick "Set as a pre-release" when you publish a beta.

The numbers `v1.0`, `v1.1` that appear in some script headers are older per-file notes from before the project had releases; the project version above is the one that counts. Git itself keeps the history of every single file.

## Credits

- Written by **Claude**, an AI assistant made by [Anthropic](https://www.anthropic.com), in a long, iterative conversation with the project owner. Claude wrote and explained the code; the owner set the goals, played the game, tested the scripts, pasted back the errors and made the design decisions.
- Bitburner is created by Daniel Xie and the [Bitburner community](https://github.com/bitburner-official/bitburner-src). This project is not affiliated with or endorsed by them.

## License

Released under the **GNU General Public License v3.0**. See the [LICENSE](LICENSE) file.

Repository: https://github.com/Toughbeard/Bitburner
