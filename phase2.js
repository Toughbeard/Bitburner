import { checklist } from "todo.js"
import { loadConfig, reloadConfig, currentPhase, cloudCap } from "config.js"
import { trackPhase, ensureTrader } from "common.js"

// phase2.js - Bitburner v3.0.2 MID GAME with Formulas.exe (v1.1, 2026-12-15; baseline v1.0 was 2026-12-13)
// Needs on home: w.js, g.js, h.js, todo.js, config.js, common.js, Config.json, Formulas.exe. Creates share.js by itself.
// Hacknet is no longer handled here: use hacknet.js.
// New in v1.1: logs to phase2-log.txt (v1.0 wrongly wrote to phase1-log.txt and erased it), cloud size cap
// from Config.json, phase time log, and trader.js is started as soon as all stock items are bought.
// usage: run phase2.js   (or run start.js, which stops phase1.js and starts this one when your phase needs it)

const W = "w.js", G = "g.js", H = "h.js", SH = "share.js"
const LOG = "phase2-log.txt"    // own log file, so it never overwrites phase1-log.txt
const MAX_STEAL = 0.25      // max fraction of a target's money stolen per hack round
const HOME_HACK = 0.2       // share of free home RAM allowed for hack/grow/weaken
const HOME_SHARE = 0.8      // share of remaining home RAM given to share()
const CHECK_MS = 20000      // self check cycle
const LEVEL_STEP = 1.25     // redeploy when hacking level grows by this factor
const RATIO = 0.8           // only hack servers with (server level / your level) <= this
const CUTOFF = 0.02         // skip targets whose payback is below this share of the best one's
const ALLOC = 0.0           // share of cash spent in each purchase round
const GROWTH = 1.5          // wait until money is this many times the recorded value
const MIN_CASH = 1e9        // purchases never take cash below this
const MIN_RAM = 8           // smallest cloud server worth buying

export async function main(ns) {
  ns.disableLog("ALL")
  let cfg // settings from Config.json, reloaded every cycle so edits apply while the script runs
  ns.write(LOG, "", "w")
  const log = m => { // important lines: terminal and log file
    ns.tprint(m)
    ns.write(LOG, `[${new Date().toLocaleTimeString()}] ${m}\n`, "a")
  }
  // detail lines: always in the log file, in the terminal only when Config.json has "terminalOutput": "full"
  const detail = m => {
    if (cfg && cfg.terminalOutput === "full") ns.tprint(m)
    ns.write(LOG, `[${new Date().toLocaleTimeString()}] ${m}\n`, "a")
  }
  const fmt = n => ns.format.number(n)

  for (const f of [W, G, H])
    if (!ns.fileExists(f, "home")) return log("missing " + f + " on home")
  if (!ns.fileExists("Formulas.exe", "home")) return log("Formulas.exe is required for phase2.js")

  try { cfg = loadConfig(ns) } catch (e) { return log("config problem: " + e.message) }

  ns.write(SH, "export async function main(ns) {\n  for (;;) await ns.share()\n}\n", "w")

  const C = ns.cloud
  const F = ns.formulas.hacking
  const names = () => C.getServerNames()
  // largest cloud server we may buy or upgrade to right now: the game limit or the phase cap, whichever is smaller
  const capNow = () => Math.min(C.getRamLimit(), cloudCap(ns, cfg, currentPhase(cfg, ns.getHackingLevel())))
  const has = f => ns.fileExists(f, "home")
  const progs = ["BruteSSH.exe", "FTPCrack.exe", "relaySMTP.exe", "HTTPWorm.exe", "SQLInject.exe"]
  const portLevel = () => progs.filter(has).length
  const openPorts = h => {
    if (has("BruteSSH.exe")) ns.brutessh(h)
    if (has("FTPCrack.exe")) ns.ftpcrack(h)
    if (has("relaySMTP.exe")) ns.relaysmtp(h)
    if (has("HTTPWorm.exe")) ns.httpworm(h)
    if (has("SQLInject.exe")) ns.sqlinject(h)
  }
  const network = () => {
    const seen = ["home"]
    for (const h of seen) for (const n of ns.scan(h)) if (!seen.includes(n)) seen.push(n)
    return seen.slice(1)
  }
  const cloudRam = () => names().reduce((a, s) => a + ns.getServerMaxRam(s), 0)
  const money = () => ns.getServerMoneyAvailable("home")
  const diff = h => ns.getServerRequiredHackingLevel(h) * 1000 + ns.getServerMinSecurityLevel(h)

  // servers worth hacking: level ratio <= RATIO, or the single easiest one if none qualify
  const pickTargets = () => {
    const lvl = ns.getHackingLevel(), p = portLevel()
    const ok = network().filter(h =>
      ns.getServerMaxMoney(h) > 0 && ns.getServerRequiredHackingLevel(h) <= lvl &&
      (ns.hasRootAccess(h) || ns.getServerNumPortsRequired(h) <= p))
    const near = ok.filter(h => ns.getServerRequiredHackingLevel(h) <= RATIO * lvl)
    return near.length ? near : ok.sort((a, b) => diff(a) - diff(b)).slice(0, 1)
  }

  // cloud servers, bought as a LADDER so the fleet grows smoothly with your income:
  //   1. until the server limit is reached, buy one new server at the smallest useful size (MIN_RAM);
  //   2. then always double the SMALLEST server (never skipping ahead), up to the phase cap.
  // Every step is small and affordable, so cash turns into RAM gradually. The old rule bought each new server as big as the
  // budget allowed, which gave very uneven sizes (8GB next to 4TB). Price is linear in RAM, so small steps waste nothing.
  const manageServers = budget => {
    const limit = C.getServerLimit()
    const cap = capNow() // largest size allowed right now (phase cap or game limit)
    let bought = 0, upgraded = 0, spent = 0 // totals for the one-line summary
    for (let guard = 0; guard < 100; guard++) { // guard stops a runaway loop
      const owned = names()
      if (owned.length < limit) { // step 1: another server at the smallest size
        const cost = C.getServerCost(MIN_RAM)
        if (cost > budget) break // wait for more cash
        let i = 1
        while (ns.serverExists("cloud" + i)) i++ // first free name: cloud1, cloud2, ...
        if (!C.purchaseServer("cloud" + i, MIN_RAM)) break
        budget -= cost; spent += cost; bought++
        detail(`bought cloud${i}: ${MIN_RAM}GB for $${fmt(cost)}`)
        continue
      }
      // step 2: double the smallest server
      const s = owned.sort((a, b) => ns.getServerMaxRam(a) - ns.getServerMaxRam(b))[0]
      const cur = ns.getServerMaxRam(s)
      if (cur >= cap) break // the smallest is at the cap, so all are: nothing left to do
      const cost = C.getServerUpgradeCost(s, cur * 2)
      if (cost > budget) break // wait for more cash
      if (!C.upgradeServer(s, cur * 2)) break
      budget -= cost; spent += cost; upgraded++
      detail(`upgraded ${s}: ${cur}GB -> ${cur * 2}GB for $${fmt(cost)}`)
    }
    if (bought || upgraded) log(`cloud: bought ${bought} server(s), upgraded ${upgraded} for $${fmt(spent)}; smallest is now ${Math.min(...names().map(n => ns.getServerMaxRam(n)))}GB`)
  }

  // what should trigger a redeploy
  const snapshot = () => ({
    lvl: ns.getHackingLevel(),
    key: `${names().length}|${cloudRam()}|${pickTargets().sort().join(",")}`,
  })

  const deploy = () => {
    detail(`home RAM: ${ns.getServerMaxRam("home")}GB max, ${ns.getServerUsedRam("home").toFixed(1)}GB used, cash $${fmt(money())}`)
    detail(`hacking level ${ns.getHackingLevel()}`)

    // 1. nuke everything we can
    const level = portLevel()
    const rooted = []
    for (const h of network()) {
      if (!ns.hasRootAccess(h)) {
        if (ns.getServerNumPortsRequired(h) > level) continue
        openPorts(h)
        ns.nuke(h)
        detail(`nuked ${h}`)
      }
      if (ns.hasRootAccess(h)) rooted.push(h)
    }

    // 2. exact planner: every number is for a prepped target (min security, max money)
    const pl = ns.getPlayer()
    const rw = ns.getScriptRam(W), rg = ns.getScriptRam(G), rh = ns.getScriptRam(H)
    const planner = t => {
      const s = ns.getServer(t)
      s.hackDifficulty = s.minDifficulty
      s.moneyAvailable = s.moneyMax
      const hp = F.hackPercent(s, pl), chance = F.hackChance(s, pl)
      const Th = F.hackTime(s, pl), Tg = F.growTime(s, pl), Tw = F.weakenTime(s, pl)
      const hMax = Math.min(5000, Math.max(1, Math.floor(MAX_STEAL / (hp || 1))))
      // fewest grow threads whose growth multiplier is at least m
      const growFor = m => {
        let hi = 1
        while (F.growPercent(s, hi, pl, 1) < m && hi < 1e6) hi *= 2
        let lo = Math.max(1, hi >> 1)
        while (lo < hi) {
          const mid = (lo + hi) >> 1
          if (F.growPercent(s, mid, pl, 1) >= m) hi = mid
          else lo = mid + 1
        }
        return lo
      }
      const plan = h => {
        const f = Math.min(h * hp, MAX_STEAL)
        const g = growFor(Math.pow(1 - f, -Tg / Th))   // regrow what Tg/Th hack rounds take
        const w = Math.max(1, Math.ceil((h * 0.002 * Tw / Th + g * 0.004 * Tw / Tg) / 0.05 * 1.15))
        return { h, g, w, ram: h * rh + g * rg + w * rw }
      }
      const income = Math.min(hMax * hp, MAX_STEAL) * s.moneyMax * chance / (Th / 1000)   // $/s at max steal
      return { hMax, plan, income, pay: income / plan(hMax).ram }
    }

    // 3. targets by payback ($/s per GB), best first, drop those below CUTOFF of the best
    const P = {}
    for (const t of pickTargets()) P[t] = planner(t)
    const all = Object.keys(P).sort((a, b) => P[b].pay - P[a].pay)
    if (!all.length) return log("no hackable target found")
    const targets = all.filter(t => P[t].pay >= CUTOFF * P[all[0]].pay)
    detail(`targets: ${targets.join(", ")}`)
    if (targets.length < all.length)
      detail(`below ${CUTOFF * 100}% of best payback (RAM goes to share): ${all.filter(t => !targets.includes(t)).join(", ")}`)

    // 4. workers: cloud first, then other rooted servers, home last
    const bought = names()
    const others = rooted.filter(h => !bought.includes(h) && ns.getServerMaxRam(h) > 0)
      .sort((a, b) => ns.getServerMaxRam(b) - ns.getServerMaxRam(a))
    const order = [...bought, ...others, "home"]
    for (const s of order) {
      if (s !== "home") ns.scp([W, G, H, SH], s, "home")
      for (const f of [W, G, H, SH]) ns.scriptKill(f, s)
    }
    // keep some home RAM free for utility scripts (darkweb.js, reset.js, ...), so you never have to kill everything first.
    // The reserve is the config value, but never more than a share of a small home server (Config.json > home).
    const reserve = Math.min(cfg.home.reserveGB, ns.getServerMaxRam("home") * cfg.home.reserveMaxShare)
    const free = s => Math.max(0, ns.getServerMaxRam(s) - ns.getServerUsedRam(s) - (s === "home" ? reserve : 0))
    const homeCap = free("home") * HOME_HACK
    let homeUsed = 0
    const avail = s => s === "home" ? Math.max(0, Math.min(free(s), homeCap - homeUsed)) : free(s)

    // 5. biggest balanced set per target that fits the RAM left
    let estimate = 0
    for (const target of targets) {
      const { hMax, plan, income } = P[target]
      const budget = order.reduce((a, s) => a + avail(s), 0)
      let best = plan(1)
      if (best.ram > budget) { detail(`out of RAM before ${target}`); break }
      for (let h = 2; h <= hMax; h++) {
        const q = plan(h)
        if (q.ram > budget) break
        best = q
      }
      const place = (file, n, ram) => {
        for (const s of order) {
          if (n <= 0) break
          const t = Math.min(n, Math.floor(avail(s) / ram))
          if (t > 0 && ns.exec(file, s, t, target)) {
            n -= t
            if (s === "home") homeUsed += t * ram
          }
        }
        return n
      }
      const miss = place(W, best.w, rw) + place(G, best.g, rg) + place(H, best.h, rh)
      estimate += income * best.h / hMax
      detail(`${target}: hack ${best.h} / grow ${best.g} / weaken ${best.w}` + (miss ? ` (${miss} did not fit)` : ""))
    }
    detail(`estimated hack income ~$${fmt(estimate)}/s`)

    // 6. share fills everything that is left
    const rs = ns.getScriptRam(SH)
    let total = 0
    for (const s of order) {
      const n = Math.floor(free(s) * (s === "home" ? HOME_SHARE : 1) / rs)
      if (n > 0 && ns.exec(SH, s, n)) total += n
    }
    detail(`share: ${total} threads in total`)
  }

  // checklist: printed at start and again whenever something in it changes
  let lastTodo = ""
  const todo = () => {
    const lines = checklist(ns), key = lines.join("|")
    if (key === lastTodo) return
    lastTodo = key
    log("---- checklist ----")
    for (const l of lines) (/: (found|purchased)$/.test(l) ? detail : log)(l) // owned items only go to the log file
  }

  // housekeeping every cycle: reload the config, keep the phase clock running, keep the trader running
  let lastTrader = ""
  const housekeeping = () => {
    cfg = reloadConfig(ns, cfg)                  // pick up edits to Config.json
    trackPhase(ns, cfg)                          // logs the old phase when the phase changes
    const status = ensureTrader(ns, cfg)         // starts trader.js once all stock items are bought
    if (status !== lastTrader) { lastTrader = status; log("trader: " + status) } // print only when it changes
  }

  // money gate: record cash, spend up to ALLOC of it (never below MIN_CASH), wait for GROWTH x
  let nextAt = 0
  const spend = () => {
    const cash = money()
    if (cash <= MIN_CASH) return ns.print(`saving: $${fmt(cash)} is at or below the minimum`)
    if (cash < nextAt) return ns.print(`saving: $${fmt(cash)} / $${fmt(nextAt)}`)
    const total = Math.min(cash * ALLOC, cash - MIN_CASH)
    detail(`purchase round: cash $${fmt(cash)}, budget $${fmt(total)}`)
    manageServers(total)
    nextAt = cash * GROWTH
    detail(`next purchase round at $${fmt(nextAt)}`)
  }

  // main loop: housekeeping -> checklist -> money check -> change check -> redeploy
  housekeeping()
  todo()
  spend()
  deploy()
  let last = snapshot()
  for (;;) {
    await ns.sleep(CHECK_MS)
    housekeeping()
    todo()
    spend()
    const now = snapshot()
    if (now.key !== last.key) detail("change detected (target or server RAM) -> redeploying")
    else if (now.lvl >= last.lvl * LEVEL_STEP) detail(`hacking level ${last.lvl} -> ${now.lvl} -> redeploying`)
    else continue
    deploy()
    last = snapshot()
  }
}
