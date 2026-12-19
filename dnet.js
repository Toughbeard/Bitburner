// dnet.js - Dark Net explorer (see CHANGELOG.md for the version, Bitburner v3.0.2)
// The Dark Net is a separate network of password-protected servers. Its API lives in ns.dnet and needs
// DarkscapeNavigator.exe (buy it with darkweb.js or the terminal). The game hides how each server type works on purpose:
// you discover it from the hints. This script:
//   1. looks at the darknet servers directly connected to the server it runs on (home by default),
//   2. shows what each one tells us: model, hint, password format and length, depth, charisma needed,
//   3. logs in where dnet-solvers.js has a solver for the server's model,
//   4. remembers every password that works in a file, because servers restart and scripts get killed,
//   5. for models without a solver shows the hint (and with "logs" the server's own log lines) so YOU can work out the puzzle,
//   6. with "scout" copies dnet-scout.js onto servers it logged in to, to see THEIR neighbours (the only way to look deeper).
// Every dnet call only reaches servers DIRECTLY connected to the server the script runs on (that is a game rule).
//
// usage: run dnet.js                     one pass over the neighbours of this server
//        run dnet.js logs                also show the recent logs of servers we could not open (they are not removed)
//        run dnet.js watch               repeat the pass every few seconds (Config.json > dnet > watchSeconds)
//        run dnet.js scout               also run a scout on every server we are logged in to (it reports, it does not spread)
//        run dnet.js scout spread        scouts keep going: each logs in to its neighbours and scouts them too (2 hops by default)
//        run dnet.js scout spread depth=4   how many hops the scouts may spread
//        run dnet.js scout spread caches    scouts also open the .cache files on the servers they run on (costs karma!)
//        run dnet.js collect             only save the passwords scouts have reported (scouts report through a game port)
//        run dnet.js --help
import { loadConfig } from "config.js"
import { wantsHelp, printHelp } from "help.js"
import { solve, claim, startPass, PASSWORD_PORT } from "dnet-solvers.js"

const SCOUT_FILES = ["dnet-scout.js", "dnet-solvers.js"] // what a darknet server needs to run a scout

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, "dnet.js: Dark Net explorer", [
    "run dnet.js                 look at the darknet servers connected to this server, log in where we know how",
    "run dnet.js logs            also show recent logs of servers we could not open",
    "run dnet.js watch           repeat every few seconds",
    "run dnet.js scout           also run a scout on every server we log in to, to see ITS neighbours",
    "run dnet.js scout spread    scouts keep going deeper (2 hops); add depth=4 for more",
    "add 'caches' to also open .cache files on the servers the scouts reach (money, programs, stock keys; costs karma)",
    "run dnet.js collect         save passwords that scouts reported (also done automatically after a scout run)",
    "Needs DarkscapeNavigator.exe. Passwords that work on neighbours of this server are saved in the file named in Config.json > dnet.",
  ])
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // file names and timing live in the config
  if (!ns.fileExists("DarkscapeNavigator.exe", "home"))
    return ns.tprint("DarkscapeNavigator.exe is missing. 'run darkweb.js' shows where to buy it.")

  const opts = {
    logs: ns.args.includes("logs"),
    watch: ns.args.includes("watch"),
    scout: ns.args.includes("scout"),
    caches: ns.args.includes("caches"),
    // hops a scout may spread: 0 normally, 2 with "spread", or the number given as depth=N
    depth: 0,
  }
  if (ns.args.includes("spread")) opts.depth = 2
  const depthArg = ns.args.find(a => String(a).startsWith("depth="))
  if (depthArg) opts.depth = Number(String(depthArg).slice(6)) || 0

  const here = ns.getHostname() // the server this script runs on: its neighbours are the ones we can reach

  // saved passwords: { hostname: { password, model, savedAt } }. A missing or damaged file just means "none saved yet".
  const loadPasswords = () => { try { return JSON.parse(ns.read(cfg.dnet.passwordFile) || "{}") } catch (e) { return {} } }
  const savePasswords = p => ns.write(cfg.dnet.passwordFile, JSON.stringify(p, null, 1), "w")

  // collect only: save what scouts already reported and stop
  if (ns.args.includes("collect")) return ns.tprint(`saved ${drainPasswords(ns, loadPasswords, savePasswords)} password(s) from scouts into ${cfg.dnet.passwordFile}`)

  do {
    drainPasswords(ns, loadPasswords, savePasswords) // anything scouts reported since the last pass
    await pass(ns, cfg, here, opts, loadPasswords, savePasswords)
    if (opts.scout) { // scouts run on their own and take a while: keep collecting what they report
      let total = 0
      const until = Date.now() + cfg.dnet.collectSeconds * 1000
      while (Date.now() < until) { total += drainPasswords(ns, loadPasswords, savePasswords); await ns.sleep(1000) }
      ns.tprint(`scouts reported ${total} password(s) during the last ${cfg.dnet.collectSeconds} seconds; saved in ${cfg.dnet.passwordFile} (run 'run dnet.js collect' later for stragglers)`)
    }
    if (opts.watch) await ns.sleep(cfg.dnet.watchSeconds * 1000) // the network changes over time, so look again
  } while (opts.watch)
}

// Reads every password message the scouts left on the game port and saves them to the password file. Returns how many hosts were saved.
function drainPasswords(ns, loadPasswords, savePasswords) {
  const passwords = loadPasswords()
  const hosts = new Set()
  while (!ns.port.isEmpty(PASSWORD_PORT)) {
    try {
      const m = JSON.parse(ns.port.read(PASSWORD_PORT)) // { host, password, model }
      if (m.host && typeof m.password === "string") { passwords[m.host] = { password: m.password, model: m.model, savedAt: Date.now() }; hosts.add(m.host) }
    } catch (e) { /* a damaged message is skipped */ }
  }
  if (hosts.size) savePasswords(passwords)
  return hosts.size
}

// Copies the scout to a server we are logged in to and runs it there. This works because we hold a session on that
// server (authenticate() just succeeded for this script) and it is directly connected to the server we run on.
function startScout(ns, host, here, opts) {
  if (!SCOUT_FILES.every(f => ns.fileExists(f, "home"))) return ns.tprint("    dnet-scout.js or dnet-solvers.js is missing on home")
  if (!ns.scp(SCOUT_FILES, host)) return ns.tprint("    could not copy the scout files to " + host)
  const arg = JSON.stringify({ logs: opts.logs, caches: opts.caches, passId: opts.passId, depth: opts.depth, visited: [here, host] })
  const pid = ns.exec("dnet-scout.js", host, { preventDuplicates: true }, arg) // 0 = did not start
  ns.tprint(pid ? `    scout started on ${host}` : `    scout did not start on ${host} (already running, or not enough RAM there?)`)
}

// One look at every neighbour of the current server.
async function pass(ns, cfg, here, opts, loadPasswords, savePasswords) {
  const neighbours = ns.dnet.probe() // darknet servers directly connected to this server
  if (!neighbours.length)
    return ns.tprint(`no darknet servers are connected to ${here}. The entry point is the server named "darkweb", reached from home once you own the TOR router and DarkscapeNavigator.exe.`)

  opts.passId = startPass(ns) // a new pass: no server claimed, and scouts of older passes stop
  const passwords = loadPasswords()
  ns.tprint(`${neighbours.length} darknet server(s) connected to ${here}: ${neighbours.join(", ")}`)

  for (const host of neighbours) {
    claim(ns, host, opts.passId) // tell the scouts this server is handled here, so they skip it
    const d = ns.dnet.getServerDetails(host)
    if (!d.isOnline) { ns.tprint(`${host}: offline`); continue } // gone for now; a new server may take the name later
    ns.tprint(`${host}: model ${d.modelId}, depth ${d.depth}, password ${d.passwordFormat} x${d.passwordLength}, charisma needed ${d.requiredCharismaSkill}` + (d.isStationary ? ", stationary" : ""))

    // 1. a password we saved earlier. The server may have restarted since, with a NEW password, so verify it.
    if (passwords[host]) {
      const r = await ns.dnet.authenticate(host, passwords[host].password)
      if (r.success) { ns.tprint("    logged in with the saved password"); if (opts.scout) startScout(ns, host, here, opts); continue }
      if (r.code === 401) { // 401 = wrong password: the server was reset, forget the old one
        ns.tprint("    saved password no longer works (server was reset), forgetting it")
        delete passwords[host]; savePasswords(passwords)
      } else ns.tprint(`    saved password could not be tried: ${r.message}`) // timeout etc.: keep it, try again next pass
    }

    // 2. the solver for this model, if there is one
    const found = await solve(ns, host, d) // string = password, null = tried and failed, undefined = no solver
    if (typeof found === "string") {
      passwords[host] = { password: found, model: d.modelId, savedAt: Date.now() }
      savePasswords(passwords)
      ns.tprint(`    logged in. password ${JSON.stringify(found)} saved`)
      if (opts.scout) startScout(ns, host, here, opts)
      continue
    }

    // 3. nothing worked: show what the server reveals so you can work out the puzzle
    ns.tprint(`    ${found === null ? "solver tried and could not log in" : "no solver for this model yet"}. hint: ${d.passwordHint || "(none)"}` + (d.data ? `   data: ${d.data}` : ""))
    if (opts.logs) {
      const h = await ns.dnet.heartbleed(host, { peek: true }) // peek = read the logs without removing them
      if (h.success) for (const line of h.logs.slice(-5)) ns.tprint(`    log: ${line}`)
      else ns.tprint(`    could not read logs: ${h.message}`)
    }
  }
}
