// config.js - the one place that reads Config.json (v1.1, 2026-12-15, Bitburner v3.0.2)
// Why a separate file: every script needs the config. Reading and checking it here once means
// the other scripts never copy that code and never disagree about the rules.

export const CONFIG_FILE = "Config.json" // file name in one constant, so a rename is a one-line change

// Reads and checks Config.json. Throws an Error with a readable message when something is wrong,
// so every caller can choose: trader.js keeps its last good settings, todo.js shows the message.
export function loadConfig(ns) {
  const text = ns.read(CONFIG_FILE) // ns.read returns "" when the file does not exist
  if (!text) throw new Error(`${CONFIG_FILE} is missing or empty on home`) // nothing to parse, so say so clearly
  let cfg // will hold the parsed settings
  try { cfg = JSON.parse(text) } // turn the file text into a JavaScript object
  catch (e) { throw new Error(`${CONFIG_FILE} is not valid JSON: ${e.message}`) } // a typo gives a message, not a crash

  if (!Array.isArray(cfg.phases) || cfg.phases.length === 0) throw new Error("Config.json needs a non-empty \"phases\" list") // every script depends on phases
  if (!cfg.trader) throw new Error("Config.json needs a \"trader\" section") // trader.js cannot run without it
  for (let i = 1; i < cfg.phases.length; i++) // phases must be in rising level order, or "find the current phase" breaks
    if (cfg.phases[i].untilLevel <= cfg.phases[i - 1].untilLevel) throw new Error(`phase ${i + 1}: untilLevel must be higher than phase ${i}`)

  for (const p of cfg.phases) { // fill in optional fields so the other scripts never have to check for undefined
    p.needs = p.needs || [] // files this phase requires
    p.script = p.script || "" // script to run in this phase
    p.needsSourceFile = p.needsSourceFile || 0 // 0 means no Source-File needed
    p.cloudMaxRam = p.cloudMaxRam || 0 // 0 means no cap on cloud server size
    p.cloudCapUntil = p.cloudCapUntil || "" // empty means the cap always applies
  }
  cfg.trader.autoStart = cfg.trader.autoStart !== false // on unless the config says false
  cfg.trader.defaultKeep = cfg.trader.defaultKeep ?? 20e9 // last-resort cash to keep
  cfg.hacknet = { alloc: 0.15, minCash: 5e7, maxNodes: 20, maxCores: 6, returnRatio: 1.3, checkMs: 20000, achievementNodes: null, ...(cfg.hacknet || {}) } // defaults for hacknet.js, overridable
  cfg.infiltration = { topCount: 5, maxDifficulty: 1.5, ...(cfg.infiltration || {}) } // defaults for infiltrate.js, overridable
  cfg.infiltrationGames = cfg.infiltrationGames || [] // cheat sheet for infiltrate.js games
  cfg.dnet = { passwordFile: "dnet-passwords.txt", watchSeconds: 30, collectSeconds: 20, ...(cfg.dnet || {}) } // defaults for dnet.js
  cfg.home = { reserveGB: 128, reserveMaxShare: 0.5, ...(cfg.home || {}) } // home RAM kept free for utility scripts
  cfg.backdoorServers = cfg.backdoorServers || {} // servers backdoors.js looks for
  cfg.files = { phaseLog: "phase-time-log.txt", phaseState: "phase-state.txt", ...(cfg.files || {}) } // defaults, overridable
  cfg.version = cfg.version || "unknown" // project version shown by start.js and the roadmap
  cfg.terminalOutput = cfg.terminalOutput === "full" ? "full" : "important" // anything but "full" means quiet
  cfg.startScript = cfg.startScript || "start.js" // script that restarts everything after a reset
  cfg.programs = cfg.programs || [] // optional sections default to empty lists
  cfg.stock = cfg.stock || []
  cfg.bitnodes = cfg.bitnodes || {}
  cfg.bitnodeOrder = cfg.bitnodeOrder || []
  return cfg // checked and ready to use
}

// For loops that run for hours: try to reload, and if the file is broken right now keep the last good copy.
export function reloadConfig(ns, last) {
  try { return loadConfig(ns) } catch (e) { return last }
}

// The phase that applies at this hacking level: the first one whose untilLevel is still above it.
// Past the last untilLevel we stay in the last phase (nothing comes after it).
export function currentPhase(cfg, level) {
  return cfg.phases.find(p => level < p.untilLevel) || cfg.phases[cfg.phases.length - 1]
}

// The phase after this one, or null when this is the last. Phases are objects from cfg.phases, so indexOf works.
export function nextPhase(cfg, phase) {
  return cfg.phases[cfg.phases.indexOf(phase) + 1] || null
}

// Human phase number (1, 2, 3 ...). Computed from position so it can never disagree with the list order.
export function phaseNumber(cfg, phase) {
  return cfg.phases.indexOf(phase) + 1
}

// Cash the trader must leave alone: your manual override first, then the phase's value, then the default.
export function keepFor(cfg, phase) {
  if (typeof cfg.trader.keepOverride === "number") return cfg.trader.keepOverride // manual setting wins
  if (typeof phase.keep === "number") return phase.keep // this phase's own value
  return cfg.trader.defaultKeep // nothing else set
}

// Largest cloud server size allowed right now (Infinity = no cap). The cap lifts once cloudCapUntil is on home.
export function cloudCap(ns, cfg, phase) {
  if (!phase.cloudMaxRam) return Infinity // no cap configured
  if (phase.cloudCapUntil && ns.fileExists(phase.cloudCapUntil, "home")) return Infinity // the file that lifts the cap is owned
  return phase.cloudMaxRam
}

// True when you own at least one level of this Source-File, or are inside that BitNode right now.
export function hasSourceFile(ns, n) {
  const ri = ns.getResetInfo() // holds the owned Source-Files and the current BitNode
  return ri.currentNode === n || (ri.ownedSF.get(n) || 0) > 0
}

// Turns "4.2" into { bn: 4, tier: 2 }. Used for the BitNode order list.
export function parseBitnode(id) {
  const [bn, tier] = String(id).split(".").map(Number) // split at the dot and convert both parts to numbers
  return { bn, tier }
}

// The next BitNode in your order: the first entry whose Source-File level you do not have yet.
// afterCurrent = true counts the BitNode you are in as already destroyed (use it when choosing where to go next).
export function nextBitnode(ns, cfg, afterCurrent = false) {
  const ri = ns.getResetInfo()
  const owned = bn => (ri.ownedSF.get(bn) || 0) + (afterCurrent && bn === ri.currentNode ? 1 : 0) // levels owned for this BitNode
  return cfg.bitnodeOrder.map(parseBitnode).find(b => owned(b.bn) < b.tier) || null
}
