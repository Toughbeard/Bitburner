// start.js - start the right scripts for your current phase (v1.0, 2026-12-15, Bitburner v3.0.2)
// Run it after a reset (reset.js install / bitnode runs it for you) and any time you want the
// script of the current phase running. It is safe to run again: it never starts a second copy.
// It: starts the phase clock, stops scripts of other phases, starts this phase's script, starts the trader.
import { loadConfig, currentPhase, phaseNumber } from "config.js"
import { trackPhase, ensureTrader } from "common.js"

export async function main(ns) {
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // nothing works without the config

  const phase = currentPhase(cfg, ns.getHackingLevel()) // phase for your current hacking level
  trackPhase(ns, cfg) // starts the phase clock if none is running
  ns.tprint(`phase ${phaseNumber(cfg, phase)} of ${cfg.phases.length}: ${phase.name}`)

  // pick the script to run: this phase's own, or, if it is not on home yet, the nearest earlier phase's script that exists
  // (without this fallback, a missing phase3.js would stop phase2.js and leave nothing running the economy)
  const upToNow = cfg.phases.slice(0, cfg.phases.indexOf(phase) + 1).reverse() // this phase first, then earlier ones
  const script = upToNow.map(p => p.script).find(f => f && ns.fileExists(f, "home")) // first script that exists
  if (script && script !== phase.script) ns.tprint(`${phase.script || "no script"} is not on home yet, falling back to ${script}`)

  // stop scripts that belong to other phases (phases may share a script, so compare names)
  for (const p of cfg.phases) if (p.script && script && p.script !== script) ns.scriptKill(p.script, "home")

  if (!script) ns.tprint("no phase script found on home")
  else if (ns.isRunning(script, "home")) ns.tprint(`${script} is already running`)
  else ns.tprint(ns.run(script) > 0 ? `started ${script}` : `could not start ${script} (not enough free home RAM?)`)

  ns.tprint("trader: " + ensureTrader(ns, cfg)) // the phase script also does this every 20 seconds
}
