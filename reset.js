// reset.js - get ready for a reset (v1.0, 2026-12-15, Bitburner v3.0.2)
// Run it yourself, or let an automated script run it, when you are ready to install augmentations
// or destroy a BitNode. In order, it:
//   1. writes how long the current phase lasted into the phase log (Config.json > files > phaseLog)
//   2. stops the phase scripts (otherwise they would restart trader.js a few seconds later)
//   3. stops trader.js
//   4. sells every stock (shares are lost in a reset, so this is the last chance to keep the money)
// usage: run reset.js              only steps 1-4, then YOU install augmentations / destroy the BitNode
//        run reset.js install      steps 1-4, then installs augmentations (needs Source-File 4)
//        run reset.js bitnode      steps 1-4, then destroys this BitNode and enters the next one from your order
//                                  (needs Source-File 4 and a backdoor-ready w0r1d_d43m0n)
// After the reset the game runs start.js (install / bitnode modes) or you run it yourself (plain mode).
import { loadConfig, hasSourceFile, nextBitnode } from "config.js"
import { endPhase } from "common.js"
import { sellAll } from "stocktools.js"

import { wantsHelp, printHelp } from "help.js"

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, 'reset.js: get ready for a reset', ['run reset.js            log the phase time, stop scripts and trader, sell stocks', 'run reset.js install    same, then install augmentations (needs Source-File 4)', 'run reset.js bitnode    same, then destroy the BitNode (needs Source-File 4)', 'afterwards run start.js']) // --help prints the usage and stops
  const mode = String(ns.args[0] || "prepare") // no argument = prepare only
  if (!["prepare", "install", "bitnode"].includes(mode)) return ns.tprint("usage: run reset.js [install | bitnode]")

  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // the log paths live in the config

  // 1. phase time log
  const logged = endPhase(ns, cfg, `reset.js ${mode} at hacking level ${ns.getHackingLevel()}`)
  ns.tprint(logged ? `phase time written to ${cfg.files.phaseLog}` : "no phase was being tracked, nothing written to the phase log")

  // 2. stop every phase script by name; scriptKill stops all copies on home
  for (const p of cfg.phases) if (p.script) ns.scriptKill(p.script, "home")

  // 3. stop the trader
  ns.scriptKill("trader.js", "home")

  // 4. sell everything; the stock API may be missing if the stock items were never bought
  try { ns.tprint(`sold all stocks for about $${ns.format.number(sellAll(ns))}`) }
  catch (e) { ns.tprint("no stocks sold (stock API not available)") }

  if (mode === "prepare") // the player finishes the reset by hand
    return ns.tprint(`ready. Install augmentations or destroy the BitNode now, then run ${cfg.startScript}`)

  if (!hasSourceFile(ns, 4)) // the functions below need Source-File 4 (or being inside BitNode 4)
    return ns.tprint(`Source-File 4 is needed for "${mode}". Do the reset by hand, then run ${cfg.startScript}`)

  if (mode === "install") {
    ns.tprint(`installing augmentations; ${cfg.startScript} runs after the reset`)
    ns.singularity.installAugmentations(cfg.startScript) // ends all scripts when it succeeds, so nothing after it runs then
    return ns.tprint("nothing was installed (no augmentations bought?)") // only reached when it did not work
  }

  // mode === "bitnode": count the current BitNode as destroyed when choosing where to go next
  const next = nextBitnode(ns, cfg, true)
  if (!next) return ns.tprint("every BitNode in your order is done, nothing to enter")
  ns.tprint(`destroying this BitNode and entering BitNode ${next.bn}; ${cfg.startScript} runs afterwards`)
  try {
    // signature checked against the v3.0.2 source: destroyW0r1dD43m0n(nextBN, callbackScript?, bitNodeOptions?)
    ns.singularity.destroyW0r1dD43m0n(next.bn, cfg.startScript)
  } catch (e) { ns.tprint("could not destroy the BitNode: " + e) } // e.g. World Daemon not rooted or level too low
}
