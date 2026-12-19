// dnet-scout.js - runs ON a darknet server: lists its neighbours, logs in where it can, optionally spreads further
// (see CHANGELOG.md for the version, Bitburner v3.0.2)
// Started for you by "run dnet.js scout"; you never need to start it by hand.
// Why it is a separate script: only scripts running ON a server can see that server's neighbours (the game only lets
// ns.dnet reach directly connected servers). It imports only dnet-solvers.js, which dnet.js copies along with it.
// args[0] = JSON text: { logs: true/false, depth: how many more hops it may spread, visited: servers already scouted, caches: true/false, passId: id of the pass that started it }
// Passwords it finds are sent to dnet.js through a game port (PASSWORD_PORT), and with caches=true it opens the .cache files on its own server.

import { solve, claim, isCurrentPass, PASSWORD_PORT } from "dnet-solvers.js"

const FILES = ["dnet-scout.js", "dnet-solvers.js"] // what a server needs to run a scout

export async function main(ns) {
  const opt = JSON.parse(ns.args[0] || "{}")
  if (!isCurrentPass(ns, opt.passId)) return // a newer pass has started: this scout is out of date, stop quietly
  const depth = opt.depth || 0 // 0 = report only, do not spread
  const visited = opt.visited || [] // servers a scout already ran on, so scouts never bounce back and forth
  const here = ns.getHostname() // the darknet server this copy runs on
  // loot first: .cache files can hold money, experience, programs or stock market keys (openCache costs 2GB of RAM)
  // NOTE: opening a cache costs karma (shown in the message). Only done when you asked for it with "caches".
  if (opt.caches) {
    for (const file of ns.ls(here, ".cache")) {
      const loot = ns.dnet.openCache(file, true) // true = no pop-up toast
      ns.tprint(`  [loot on ${here}] ${file}: ${loot.message}` + (loot.money ? ` (+$${ns.format.number(loot.money)})` : "") + (loot.programName ? ` (program ${loot.programName})` : "") + (loot.karmaLoss ? `, karma ${loot.karmaLoss}` : ""))
    }
  }
  const neighbours = ns.dnet.probe() // darknet servers directly connected to this server
  ns.tprint(`[scout on ${here}] ${neighbours.length} neighbour(s): ${neighbours.join(", ") || "none"}`)

  for (const host of neighbours) {
    if (!claim(ns, host, opt.passId)) continue // another scout already looked at this server in this run: skip it, no duplicate lines
    const d = ns.dnet.getServerDetails(host)
    if (!d.isOnline) { ns.tprint(`  ${host}: offline`); continue } // gone for now
    ns.tprint(`  ${host}: model ${d.modelId}, depth ${d.depth}, password ${d.passwordFormat} x${d.passwordLength}, charisma needed ${d.requiredCharismaSkill}` + (d.isStationary ? ", stationary" : ""))

    const found = await solve(ns, host, d) // string = password, null = tried and failed, undefined = no solver
    if (typeof found === "string") {
      ns.tprint(`      logged in. PASSWORD for ${host}: ${JSON.stringify(found)}`)
      ns.port.write(PASSWORD_PORT, JSON.stringify({ host, password: found, model: d.modelId })) // dnet.js saves it to the password file
      // spread: copy the scout onto this server and run it there, unless it has been scouted or we are out of hops
      if (depth > 0 && !visited.includes(host) && ns.scp(FILES, host)) {
        const next = JSON.stringify({ logs: opt.logs, caches: opt.caches, passId: opt.passId, depth: depth - 1, visited: [...visited, here, host] })
        const pid = ns.exec("dnet-scout.js", host, { preventDuplicates: true }, next) // 0 = did not start
        ns.tprint(pid ? `      scout started on ${host}` : `      scout did not start on ${host} (not enough RAM or blocked RAM there?)`)
      }
      continue
    }

    ns.tprint(`      ${found === null ? "solver tried and could not log in" : "no solver for this model yet"}. hint: ${d.passwordHint || "(none)"}` + (d.data ? `   data: ${d.data}` : ""))
    if (opt.logs) {
      const h = await ns.dnet.heartbleed(host, { peek: true }) // peek = read the logs without removing them
      if (h.success) for (const line of h.logs.slice(-5)) ns.tprint(`      log: ${line}`)
      else ns.tprint(`      could not read logs: ${h.message}`)
    }
  }
}
