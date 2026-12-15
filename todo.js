// todo.js - checklist of things still to get (baseline v1.0, 2026-12-13)
// Imported by 1.js and 2.js. Prices, creation levels and augmentation hints are from memory:
// edit the tables below if the game says otherwise.
const PROGRAMS = [
  // [file, price, hacking level to create it (0 = cannot be created), augmentation that grants it]
  ["BruteSSH.exe", "$500k", 50, "CashRoot Starter Kit"],
  ["FTPCrack.exe", "$1.5m", 100, "BitRunners Neurolink"],
  ["relaySMTP.exe", "$5m", 250, "BitRunners Neurolink"],
  ["HTTPWorm.exe", "$30m", 500, ""],
  ["SQLInject.exe", "$250m", 750, ""],
  ["AutoLink.exe", "$1m", 25, ""],
  ["DeepscanV1.exe", "$500k", 75, ""],
  ["DeepscanV2.exe", "$25m", 400, ""],
  ["ServerProfiler.exe", "$500k", 75, ""],
  ["Formulas.exe", "$5b", 0, ""],
]
const PORTS = ["BruteSSH.exe", "FTPCrack.exe", "relaySMTP.exe", "HTTPWorm.exe", "SQLInject.exe"]

export function checklist(ns) {
  const out = []
  const have = f => ns.fileExists(f, "home")
  const t = f => { try { return f() } catch (e) { return null } }

  // TOR router
  const tor = t(() => ns.hasTorRouter())
  if (tor === true) out.push("TOR router: found")
  else if (tor === false) out.push("TOR router: not found. Buy it at Sector-12 > Alpha Enterprises (about $200k). It unlocks the dark web.")

  // programs
  for (const [f, cost, lvl, aug] of PROGRAMS) {
    if (have(f)) { out.push(`${f}: found`); continue }
    let m = `${f}: not found. Purchase it with the terminal command: buy ${f} (about ${cost}, needs the TOR router)`
    if (lvl) m += `, or create it at hacking level ${lvl}`
    if (aug) m += `, or install the ${aug} augmentation`
    out.push(m + ".")
  }

  // stock market
    const stock = [
    ["WSE account", t(() => ns.stock.hasWseAccount()), "about $200m"],
    ["TIX API access", t(() => ns.stock.hasTixApiAccess()), "about $5b"],
    ["4S Market Data", t(() => ns.stock.has4SData()), "about $1b"],
    ["4S Market Data TIX API", t(() => ns.stock.has4SDataTixApi()), "about $25b"],
  ]
  let stockDone = true
  for (const [name, ok, cost] of stock) {
    if (ok === null) continue
    if (ok) out.push(`${name}: purchased`)
    else {
      stockDone = false
      out.push(`${name}: not purchased. Buy it at City > World Stock Exchange (Aevum), ${cost}.`)
    }
  }
  if (stock.some(s => s[1] !== null)) out.push(stockDone
    ? "Stock market: all four purchased. Ready for a trading script (not written yet)."
    : "Stock market: a trading script needs all four of the above.")

  // phase readiness
  const missing = [...PORTS, "Formulas.exe"].filter(f => !have(f))
  out.push(missing.length
    ? `phase2.js: not ready. Still missing: ${missing.join(", ")}`
    : "phase2.js: ready. All port programs and Formulas.exe found.")

  // Source-File 4
  const ri = ns.getResetInfo()
  const sf4 = ri.currentNode === 4 || (ri.ownedSF.get(4) || 0) > 0
  out.push(sf4
    ? "Source-File 4: found. phase3.js can use the singularity functions."
    : "Source-File 4: not owned. It comes from destroying BitNode 4 (The Singularity). phase3.js needs it.")
  return out
}