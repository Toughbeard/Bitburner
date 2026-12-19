// common.js - helpers shared by the phase scripts, start.js and reset.js (v1.0, 2026-12-15, Bitburner v3.0.2)
// Two jobs: (1) keep trader.js running, (2) record how long each phase lasted.
import { currentPhase, phaseNumber } from "config.js"

// True when all four stock market items are bought, so trader.js can work.
export function stockReady(ns) {
  try { // the stock API may be unavailable, which must not crash the caller
    return ns.stock.hasWseAccount() && ns.stock.hasTixApiAccess() && ns.stock.has4SData() && ns.stock.has4SDataTixApi()
  } catch (e) { return false }
}

// Starts trader.js when it can and should run. Returns a short status text; callers print it only
// when it changes, so the log does not fill up with the same line every 20 seconds.
export function ensureTrader(ns, cfg) {
  if (!cfg.trader.autoStart) return "auto start is off in Config.json" // the player switched it off
  if (!stockReady(ns)) return "waiting for all four stock market items" // nothing to trade with yet
  if (ns.isRunning("trader.js", "home")) return "running" // already going, do nothing
  if (!ns.fileExists("trader.js", "home")) return "trader.js is not on home" // cannot start what is not there
  return ns.run("trader.js") > 0 // ns.run returns the process id, or 0 when it failed
    ? "started trader.js"
    : "could not start trader.js (not enough free home RAM?)"
}

const fmtDate = ms => new Date(ms).toLocaleString() // one date format for the whole log

// Reads the remembered phase start: { phase, name, start } or null if missing or damaged.
function readState(ns, cfg) {
  const text = ns.read(cfg.files.phaseState)
  if (!text) return null // no file yet
  try {
    const s = JSON.parse(text)
    return typeof s.start === "number" ? s : null // must at least have a start time
  } catch (e) { return null } // damaged file: start over instead of crashing
}

// Appends one line to the phase log: how long the phase lasted and why it ended.
function closePhase(ns, cfg, state, endMs, reason) {
  ns.write(cfg.files.phaseLog,
    `[${fmtDate(endMs)}] phase ${state.phase} (${state.name}) lasted ${ns.format.time(endMs - state.start)}; started ${fmtDate(state.start)}; ended: ${reason}\n`, "a")
}

// Call this every loop. Starts the clock when nothing is running, and logs the old phase when the
// phase changed or a reset happened since the clock started. Returns the current phase number.
export function trackPhase(ns, cfg) {
  const now = Date.now()
  const level = ns.getHackingLevel()
  const phase = currentPhase(cfg, level) // phase that matches the hacking level
  const n = phaseNumber(cfg, phase)
  let state = readState(ns, cfg)
  if (state) {
    const ri = ns.getResetInfo()
    // lastAugReset / lastNodeReset are millisecond timestamps in getResetInfo() (verified in the game on 2026-12-18)
    const resetAt = Math.max(ri.lastAugReset || 0, ri.lastNodeReset || 0)
    if (resetAt > state.start) { // a reset happened while no script was tracking (manual reset)
      closePhase(ns, cfg, state, resetAt, "a reset happened (found afterwards)")
      state = null
    } else if (state.phase !== n) { // normal phase change
      closePhase(ns, cfg, state, now, `hacking level ${level} put you in phase ${n}`)
      state = null
    }
  }
  if (!state) ns.write(cfg.files.phaseState, JSON.stringify({ phase: n, name: phase.name, start: now }), "w") // start a new clock
  return n
}

// Closes the running phase in the log right now and forgets it. Used by reset.js. Returns true if a phase was open.
export function endPhase(ns, cfg, reason) {
  const state = readState(ns, cfg)
  if (!state) return false // nothing was being tracked
  closePhase(ns, cfg, state, Date.now(), reason)
  ns.rm(cfg.files.phaseState, "home") // the next trackPhase starts a fresh clock
  return true
}
