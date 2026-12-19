// darkweb-buy.js - buys the TOR router and missing programs with Singularity functions (needs Source-File 4)
// (see CHANGELOG.md for the version, Bitburner v3.0.2)
// Why this is its own tiny script: the game charges 16 times the normal RAM for every Singularity function until you own
// Source-File 4, even when the script never gets to call it. Keeping them here means darkweb.js (which you run often)
// stays small; this script only costs RAM for the few seconds it runs. Started by "run darkweb.js buy".
import { loadConfig } from "config.js"

export async function main(ns) {
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // prices live in the config
  const fmt = n => ns.format.number(n)
  let money = ns.getServerMoneyAvailable("home")
  const wanted = cfg.programs.filter(p => !ns.fileExists(p.file, "home") && !p.optional).sort((a, b) => a.price - b.price) // cheapest first

  try {
    if (!ns.hasTorRouter()) { // TOR first: without it no program can be bought
      if (money < cfg.tor.cost || !ns.singularity.purchaseTor()) return ns.tprint("could not buy the TOR router (not enough money?)")
      money -= cfg.tor.cost
      ns.tprint("bought the TOR router")
    }
    for (const p of wanted) { // stop buying what we cannot afford
      if (money < p.price) continue
      if (ns.singularity.purchaseProgram(p.file)) { money -= p.price; ns.tprint(`bought ${p.file} for $${fmt(p.price)}`) }
    }
  } catch (e) { ns.tprint("buying from a script needs Source-File 4: " + e) }
}
