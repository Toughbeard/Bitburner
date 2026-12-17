// dnet.js - Dark Net explorer, STAGE 1 (see CHANGELOG.md for the version, Bitburner v3.0.2)
// The Dark Net is a separate network of password-protected servers. Its API lives in ns.dnet and needs
// DarkscapeNavigator.exe (buy it with darkweb.js or the terminal). The game hides how each server type works on purpose:
// you discover it from the hints. So this stage does NOT solve everything. It:
//   1. looks at the darknet servers directly connected to the server it runs on (home by default),
//   2. shows what each one tells us: model, hint, password format and length, depth, charisma needed,
//   3. logs in to the one model the official guide documents ("ZeroLogon": empty password),
//   4. remembers every password that works in a file, because servers restart and scripts get killed,
//   5. for unknown models, shows the hint (and with "logs" the server's own log lines) so YOU can work out the puzzle.
// Stage 2 will add one solver per model, written together once you have seen the hints.
// Every dnet call only reaches servers DIRECTLY connected to the server the script runs on (that is a game rule).
//
// usage: run dnet.js            one pass over the neighbours of this server
//        run dnet.js logs       also show the recent logs of servers we could not open (they are not removed)
//        run dnet.js watch      repeat the pass every few seconds (Config.json > dnet > watchSeconds)
//        run dnet.js --help
import { loadConfig } from "config.js"
import { wantsHelp, printHelp } from "help.js"

// response codes from the game (DarknetResponseCodeType in the API docs)
const CODE = { SUCCESS: 200, AUTH_FAILURE: 401 }

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, "dnet.js: Dark Net explorer (stage 1)", [
    "run dnet.js          look at the darknet servers connected to this server, log in where we know how",
    "run dnet.js logs     also show recent logs of servers we could not open",
    "run dnet.js watch    repeat every few seconds",
    "Needs DarkscapeNavigator.exe. Passwords that work are saved in the file named in Config.json > dnet.",
  ])
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // file names and timing live in the config
  if (!ns.fileExists("DarkscapeNavigator.exe", "home"))
    return ns.tprint("DarkscapeNavigator.exe is missing. 'run darkweb.js' shows where to buy it.")

  const showLogs = ns.args.includes("logs")
  const watch = ns.args.includes("watch")
  const here = ns.getHostname() // the server this script runs on: its neighbours are the ones we can reach

  // saved passwords: { hostname: { password, model, savedAt } }. A missing or damaged file just means "none saved yet".
  const loadPasswords = () => { try { return JSON.parse(ns.read(cfg.dnet.passwordFile) || "{}") } catch (e) { return {} } }
  const savePasswords = p => ns.write(cfg.dnet.passwordFile, JSON.stringify(p, null, 1), "w")

  do {
    await pass(ns, cfg, here, showLogs, loadPasswords, savePasswords)
    if (watch) await ns.sleep(cfg.dnet.watchSeconds * 1000) // the network changes over time, so look again
  } while (watch)
}

// One look at every neighbour of the current server.
async function pass(ns, cfg, here, showLogs, loadPasswords, savePasswords) {
  const neighbours = ns.dnet.probe() // darknet servers directly connected to this server
  if (!neighbours.length)
    return ns.tprint(`no darknet servers are connected to ${here}. The entry point is the server named "darkweb", reached from home once you own the TOR router and DarkscapeNavigator.exe.`)

  const passwords = loadPasswords()
  ns.tprint(`${neighbours.length} darknet server(s) connected to ${here}: ${neighbours.join(", ")}`)

  for (const host of neighbours) {
    const d = ns.dnet.getServerDetails(host)
    if (!d.isOnline) { ns.tprint(`${host}: offline`); continue } // gone for now; a new server may take the name later
    ns.tprint(`${host}: model ${d.modelId}, depth ${d.depth}, password ${d.passwordFormat} x${d.passwordLength}, charisma needed ${d.requiredCharismaSkill}` + (d.isStationary ? ", stationary" : ""))

    // 1. a password we saved earlier. The server may have restarted since, with a NEW password, so verify it.
    if (passwords[host]) {
      const r = await ns.dnet.authenticate(host, passwords[host].password)
      if (r.success) { ns.tprint("    logged in with the saved password"); continue }
      if (r.code === CODE.AUTH_FAILURE) { // wrong: the server was reset, forget the old password
        ns.tprint("    saved password no longer works (server was reset), forgetting it")
        delete passwords[host]; savePasswords(passwords)
      } else ns.tprint(`    saved password could not be tried: ${r.message}`) // timeout etc.: keep it, try again next pass
    }

    // 2. the one model the official guide documents: ZeroLogon has an empty password
    if (d.modelId === "ZeroLogon") {
      const r = await ns.dnet.authenticate(host, "")
      if (r.success) {
        passwords[host] = { password: "", model: d.modelId, savedAt: Date.now() }
        savePasswords(passwords)
        ns.tprint("    logged in (empty password) and saved")
      } else ns.tprint(`    ZeroLogon login failed: ${r.message}`)
      continue
    }

    // 3. everything else is unknown to us: show what the server reveals so you can work out the puzzle
    ns.tprint(`    no solver for this model yet. hint: ${d.passwordHint || "(none)"}` + (d.data ? `   data: ${d.data}` : ""))
    if (showLogs) {
      const h = await ns.dnet.heartbleed(host, { peek: true }) // peek = read the logs without removing them
      if (h.success) for (const line of h.logs.slice(-5)) ns.tprint(`    log: ${line}`)
      else ns.tprint(`    could not read logs: ${h.message}`)
    }
  }
}
