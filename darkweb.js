// darkweb.js - dark web shopping list (see CHANGELOG.md for the version, Bitburner v3.0.2)
// After every reset you must buy the TOR router and the programs again. This script shows what is still missing, what it
// costs, whether you can afford it now, and the terminal commands to buy it. With Source-File 4 it can also buy for you.
// Prices and the programs' hacking levels come from Config.json (checked against the v3.0.2 source).
// usage: run darkweb.js            show the list
//        run darkweb.js buy        buy the TOR router and then the cheapest missing programs you can afford
//                                  (needs Source-File 4; skips optional items like DarkscapeNavigator.exe)
import { loadConfig } from "config.js"

import { wantsHelp, printHelp } from "help.js"

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, 'darkweb.js: dark web shopping list', ['run darkweb.js        show missing programs, prices and terminal commands', 'run darkweb.js buy    buy TOR and the cheapest affordable programs (needs Source-File 4)']) // --help prints the usage and stops
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // prices live in the config
  const fmt = n => ns.format.number(n) // short money format
  const have = f => ns.fileExists(f, "home")
  const level = ns.getHackingLevel()
  let money = ns.getServerMoneyAvailable("home")
  const hasTor = ns.hasTorRouter()

  // missing programs, cheapest first: buying the cheap ones first unlocks the most for the least money
  const missing = cfg.programs.filter(p => !have(p.file)).sort((a, b) => a.price - b.price)
  const wanted = missing.filter(p => !p.optional) // optional items are listed but never bought automatically

  ns.tprint(`Cash: $${fmt(money)}`)
  ns.tprint(hasTor
    ? "TOR router: owned"
    : `TOR router: NOT owned, $${fmt(cfg.tor.cost)} at ${cfg.tor.where}. Nothing on the dark web works without it.`)
  if (!missing.length) return ns.tprint("All programs in the config are owned.")

  for (const p of missing) {
    const afford = money >= p.price ? "can afford now" : `$${fmt(p.price - money)} short`
    const create = p.createLevel ? ` (or create it yourself at hacking level ${p.createLevel}${level >= p.createLevel ? ", you are high enough" : ""})` : ""
    ns.tprint(`  ${p.file}: $${fmt(p.price)}, ${afford}${p.optional ? " [optional]" : ""}${create}`)
  }
  if (hasTor) {
    ns.tprint("Terminal: 'buy -l' lists the dark web, 'buy <name>' buys one item, 'buy -a' buys everything you can afford (including optional items).")
    ns.tprint("Or paste one at a time: " + wanted.map(p => "buy " + p.file).join("; ") + "  (chaining is untested)")
  }

  // optional automatic purchase (Singularity, Source-File 4)
  if (ns.args[0] !== "buy") return
  try {
    if (!hasTor) { // TOR first: without it no program can be bought
      if (money < cfg.tor.cost || !ns.singularity.purchaseTor()) return ns.tprint("could not buy the TOR router (not enough money?)")
      money -= cfg.tor.cost
      ns.tprint("bought the TOR router")
    }
    for (const p of wanted) { // cheapest first, stop buying what we cannot afford
      if (money < p.price) continue
      if (ns.singularity.purchaseProgram(p.file)) { money -= p.price; ns.tprint(`bought ${p.file} for $${fmt(p.price)}`) }
    }
  } catch (e) { ns.tprint("buying from a script needs Source-File 4: " + e) }
}
