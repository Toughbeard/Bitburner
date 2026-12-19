// todo.js - roadmap and checklist for the player (v2.1, 2026-12-15, Bitburner v3.0.2)
// Everything it says comes from Config.json: edit the config, not this file.
// phase1.js and phase2.js call checklist(ns) and print every line it returns.
// Rule: no line may contain a value that changes every few seconds (like your current hacking
// level), because the callers only print the list again when its text changes.
import { loadConfig, currentPhase, nextPhase, phaseNumber, keepFor, cloudCap, hasSourceFile, nextBitnode } from "config.js"

// Where you are on the roadmap: current phase, what it needs, what comes next.
function roadmapLines(ns, cfg, have, fmt) {
  const phase = currentPhase(cfg, ns.getHackingLevel()) // phase that matches your hacking level
  const next = nextPhase(cfg, phase) // the phase after it, or null
  const lines = [`ROADMAP (scripts v${cfg.version}): phase ${phaseNumber(cfg, phase)} of ${cfg.phases.length}, ${phase.name}. ${phase.goal}`]
  lines.push(next
    ? `Next phase (${next.name}) begins at hacking level ${phase.untilLevel}.` // the level to aim for
    : "This is the final phase.") // nothing to aim for
  const manual = typeof cfg.trader.keepOverride === "number" // is the manual setting active?
  lines.push(`Trader keeps $${fmt(keepFor(cfg, phase))} in cash${manual ? " (manual keepOverride in Config.json)" : " in this phase"}.`)
  const cap = cloudCap(ns, cfg, phase) // cloud server size limit right now
  lines.push(cap === Infinity
    ? "Cloud servers: no size cap in this phase."
    : `Cloud servers: capped at ${cap}GB in this phase` + (phase.cloudCapUntil ? ` until you own ${phase.cloudCapUntil}.` : "."))
  if (phase.script)
    lines.push(have(phase.script)
      ? `Script for this phase: ${phase.script} (start.js launches the right one for you)` // ready to use
      : `Script for this phase: ${phase.script} is not on home yet.`) // not written or not uploaded
  const missing = phase.needs.filter(f => !have(f)) // required files you do not own yet
  if (missing.length) lines.push(`Missing for this phase: ${missing.join(", ")}`)
  if (phase.needsSourceFile && !hasSourceFile(ns, phase.needsSourceFile))
    lines.push(`Missing for this phase: Source-File ${phase.needsSourceFile}`)
  lines.push(`RESET: run "run reset.js" (logs the phase time, stops phase scripts and trader, sells stocks), then install augmentations or destroy the BitNode by hand.`)
  lines.push(`RESET with Source-File 4: "run reset.js install" or "run reset.js bitnode" does that last step for you.`)
  lines.push(`AFTER a reset: run ${cfg.startScript} to start the phase script and the trader. Phase times are in ${cfg.files.phaseLog}.`)
  return lines
}

// The next BitNode in your order, with the verification flag from the config when there is one.
function bitnodeLines(ns, cfg) {
  const ri = ns.getResetInfo()
  const next = nextBitnode(ns, cfg) // first order entry you do not have yet
  if (!next) return ["BITNODES: everything in your order is done."]
  const info = cfg.bitnodes[next.bn] || { name: "unknown", gives: "", check: "" } // tolerate a missing note
  const flag = /NEEDS VERIFICATION/.test(info.check || "") ? " (note needs verification, see Config.json)" : "" // so nothing is forgotten
  const where = ri.currentNode === next.bn
    ? "You are inside it now: destroy it to earn this level." // already there
    : `You are in BitNode ${ri.currentNode} now.` // so the player knows a jump is needed
  const effect = (info.levels && info.levels[next.tier - 1]) || info.gives // the effect of THIS level, not all three
  return [`BITNODES: next goal is BN${next.bn}.${next.tier}, ${info.name}. ${effect}.${flag} ${where}`]
}

// TOR router, programs and stock market items: what you own and where to get what is missing.
function itemLines(ns, cfg, have, fmt) {
  const out = []
  const safe = f => { try { return f() } catch (e) { return null } } // null = this API is not available
  const tor = safe(() => ns.hasTorRouter())
  if (tor === true) out.push("TOR router: found")
  else if (tor === false) out.push(`TOR router: not found. Buy it at ${cfg.tor.where} (about $${fmt(cfg.tor.cost)}). It unlocks the dark web.`)

  for (const p of cfg.programs) { // one line per program from the config table
    if (p.optional) continue // optional items (like DarkscapeNavigator.exe) are not part of the checklist
    if (have(p.file)) { out.push(`${p.file}: found`); continue }
    let m = `${p.file}: not found. Buy it with the terminal command: buy ${p.file} (about $${fmt(p.price)}, needs the TOR router)`
    if (p.createLevel) m += `, or create it at hacking level ${p.createLevel}`
    if (p.augmentation) m += `, or install the ${p.augmentation} augmentation`
    out.push(m + ".")
  }

  // explicit calls (not ns.stock[name]) because Bitburner counts RAM from the names it can see in the code
  const checks = {
    wse: () => ns.stock.hasWseAccount(),
    tix: () => ns.stock.hasTixApiAccess(),
    "4s": () => ns.stock.has4SData(),
    "4sTix": () => ns.stock.has4SDataTixApi(),
  }
  let stockDone = true, stockKnown = false
  for (const s of cfg.stock) {
    const ok = checks[s.key] ? safe(checks[s.key]) : null // unknown key or missing API gives null
    if (ok === null) continue
    stockKnown = true
    if (ok) out.push(`${s.name}: purchased`)
    else { stockDone = false; out.push(`${s.name}: not purchased. Buy it at ${s.where}, about $${fmt(s.cost)}.`) }
  }
  if (stockKnown) out.push(stockDone
    ? "Stock market: all items purchased. trader.js can run."
    : "Stock market: trader.js needs all of the items above.")
  return out
}

// The only function other scripts call. Roadmap first, then the detailed item list.
export function checklist(ns) {
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return [`Roadmap unavailable: ${e.message}`] } // show the problem instead of crashing the caller
  const fmt = n => ns.format.number(n) // short money format ($1.5b)
  const have = f => ns.fileExists(f, "home") // files only count when they are on home
  return [...roadmapLines(ns, cfg, have, fmt), ...bitnodeLines(ns, cfg), ...itemLines(ns, cfg, have, fmt)]
}
