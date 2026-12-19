// ram.js - RAM report: what your home server has, what each script costs, and what fits right now
// (see CHANGELOG.md for the version, Bitburner v3.0.2)
// Why: scripts that need more RAM than is free simply refuse to start, and the phase scripts fill most of home with
// hacking and share() threads. This shows the numbers so you can tell before you run something (and set the reserve
// in Config.json > home if needed).
// usage: run ram.js           the 15 most expensive scripts on home
//        run ram.js all       every script
//        run ram.js --help
import { wantsHelp, printHelp } from "help.js"

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, "ram.js: RAM report", [
    "run ram.js        home RAM and the 15 most expensive scripts, marked fits / does not fit",
    "run ram.js all    every script on home",
  ])
  const fmt = n => ns.format.ram(n) // e.g. "65.00GB"
  const max = ns.getServerMaxRam("home")
  const used = ns.getServerUsedRam("home")
  const free = max - used
  ns.tprint(`home RAM: ${fmt(max)} total, ${fmt(used)} used, ${fmt(free)} free`)

  // every script on home with its RAM cost (only names that END in .js/.jsx/.ts/.tsx: a plain ".js" search also matches Config.json) (getScriptRam is a static estimate; it is what the game checks before starting)
  const scripts = ns.ls("home").filter(f => /\.(js|jsx|ts|tsx)$/.test(f)).map(f => ({ file: f, ram: ns.getScriptRam(f, "home") })).sort((a, b) => b.ram - a.ram)
  const shown = ns.args.includes("all") ? scripts : scripts.slice(0, 15)
  for (const s of shown)
    ns.tprint(`  ${s.file.padEnd(24)} ${fmt(s.ram).padStart(10)}  ${s.ram <= free ? "fits now" : "does NOT fit now (kill something or free RAM)"}`)
  if (shown.length < scripts.length) ns.tprint(`(${scripts.length - shown.length} cheaper scripts not shown: run ram.js all)`)
}
