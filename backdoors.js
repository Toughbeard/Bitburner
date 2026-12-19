// backdoors.js - tells you which servers still need a backdoor and the terminal line to do it (v1.0, 2026-12-16, Bitburner v3.0.2)
// Why this exists: installing a backdoor from a script needs Source-File 4 (ns.singularity.installBackdoor), which you do
// not own yet. Without it the only way is the terminal command "backdoor", so this script does the boring part:
// it finds the servers and builds the "connect ..." path for you. You paste the line and wait for the backdoor to finish.
// Servers that unlock factions (the ones that matter) come first; the list is in Config.json > "backdoorServers".
// usage: run backdoors.js          only the faction / special servers
//        run backdoors.js all      every server that could take a backdoor
import { loadConfig } from "config.js"

import { wantsHelp, printHelp } from "help.js"

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, 'backdoors.js: servers that still need a backdoor', ['run backdoors.js        faction and special servers only, with the route', 'run backdoors.js all    every server that could take a backdoor']) // --help prints the usage and stops
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // the server list lives in the config
  const special = cfg.backdoorServers // { hostname: "what it unlocks" }

  // 1. walk the whole network from home and remember how we got to every server (its parent)
  const parent = { home: null }
  const queue = ["home"]
  for (const host of queue)
    for (const next of ns.scan(host))
      if (!(next in parent)) { parent[next] = host; queue.push(next) }

  // 2. keep servers that still lack a backdoor (not our own, not already done)
  const level = ns.getHackingLevel()
  const all = ns.args.includes("all")
  const wanted = queue.slice(1).filter(h => {
    const s = ns.getServer(h)
    if (s.purchasedByPlayer || s.backdoorInstalled) return false
    return all || h in special // by default only the special servers
  })
  if (!wanted.length) return ns.tprint("nothing to backdoor.")

  // 3. special servers first, then the rest
  wanted.sort((a, b) => (b in special) - (a in special))

  const programs = ["BruteSSH.exe", "FTPCrack.exe", "relaySMTP.exe", "HTTPWorm.exe", "SQLInject.exe"]
  const ports = programs.filter(f => ns.fileExists(f, "home")).length // port programs you own (each opens one port)

  const ready = [] // routes of the servers that can take a backdoor right now
  for (const h of wanted) {
    const s = ns.getServer(h)
    const what = special[h] ? ` (${special[h]})` : ""
    const path = [] // hops from home to the server, in order
    for (let x = h; parent[x]; x = parent[x]) path.unshift(x)
    // the terminal can only connect to a neighbour, so one "connect" per hop; "home" goes back at the end
    const route = `${path.map(p => "connect " + p).join("; ")}; backdoor; home`
    // the route is always shown so you can see where the server is, then the state of the server
    let state = "ready, paste this:"
    if (!s.hasAdminRights) state = `needs root first: it needs ${ns.getServerNumPortsRequired(h)} open ports, you own ${ports} port programs. Route for later:`
    else if (s.requiredHackingSkill > level) state = `needs hacking level ${s.requiredHackingSkill}, you have ${level}. Route for later:`
    ns.tprint(`${h}${what} [${path.length} hops via ${path.join(" > ")}]: ${state}`)
    ns.tprint(`    ${route}`)
    if (state.startsWith("ready")) ready.push(route) // collected for the one-line version below
  }
  // chaining terminal commands with ";" works (tested in the game), so all ready servers can go in one paste
  if (ready.length > 1) {
    ns.tprint("All ready servers in one line:")
    ns.tprint(`    ${ready.join("; ")}`)
  }
  ns.tprint("Each backdoor takes a moment; the terminal runs chained commands one after another.")
}
