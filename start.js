// start.js - start the right scripts for your current phase (v1.0, 2026-12-15, Bitburner v3.0.2)
// Run it after a reset (reset.js install / bitnode runs it for you) and any time you want the
// script of the current phase running. It is safe to run again: it never starts a second copy.
// It: starts the phase clock, stops scripts of other phases, starts this phase's script, starts the trader.
import { loadConfig, currentPhase, phaseNumber, hasSourceFile } from "config.js"
import { trackPhase, ensureTrader } from "common.js"

import { wantsHelp, printHelp } from "help.js"

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, 'start.js: start the scripts for your current phase', ['run start.js    no options; safe to run again at any time']) // --help prints the usage and stops
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // nothing works without the config

  const phase = currentPhase(cfg, ns.getHackingLevel()) // phase for your current hacking level
  trackPhase(ns, cfg) // starts the phase clock if none is running
  ns.tprint(`scripts v${cfg.version}, phase ${phaseNumber(cfg, phase)} of ${cfg.phases.length}: ${phase.name}`)

  // a phase's script is usable when the file is on home AND the phase's requirements are met
  // (phase2.js, for example, refuses to run without Formulas.exe, so starting it would leave nothing running)
  const usable = p => p.script && ns.fileExists(p.script, "home") &&
    p.needs.every(f => ns.fileExists(f, "home")) && (!p.needsSourceFile || hasSourceFile(ns, p.needsSourceFile))

  // pick the script to run: this phase's own if usable, otherwise the nearest earlier phase's usable script
  const upToNow = cfg.phases.slice(0, cfg.phases.indexOf(phase) + 1).reverse() // this phase first, then earlier ones
  const script = upToNow.find(usable)?.script // undefined when nothing is usable
  if (script && script !== phase.script) ns.tprint(`${phase.script || "no script"} cannot run yet (file or requirements missing), falling back to ${script}`)

  // stop scripts that belong to other phases (phases may share a script, so compare names)
  for (const p of cfg.phases) if (p.script && script && p.script !== script) ns.scriptKill(p.script, "home")

  if (!script) ns.tprint("no phase script found on home")
  else if (ns.isRunning(script, "home")) ns.tprint(`${script} is already running`)
  else ns.tprint(ns.run(script) > 0 ? `started ${script}` : `could not start ${script} (not enough free home RAM?)`)

  ns.tprint("trader: " + ensureTrader(ns, cfg)) // the phase script also does this every 20 seconds
}
