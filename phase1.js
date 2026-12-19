import { checklist } from "todo.js"
import { loadConfig, reloadConfig, currentPhase, cloudCap } from "config.js"
import { trackPhase, ensureTrader } from "common.js"

// phase1.js - Bitburner v3.0.2 EARLY GAME (v1.1, 2026-12-15; baseline v1.0 was 2026-12-13)
// Needs on home: w.js, g.js, h.js, todo.js, config.js, common.js, Config.json. Creates share.js and b.js by itself.
// Hacknet is no longer handled here: use hacknet.js.
// New in v1.1: cloud server size caps come from Config.json (phase > cloudMaxRam / cloudCapUntil),
// the time spent in each phase is logged, and trader.js is started as soon as all stock items are bought.
// usage: run phase1.js   (or run start.js, which picks the right script for your phase)

const W = "w.js", G = "g.js", H = "h.js", SH = "share.js", B = "b.js"
const MAX_STEAL = 0.25          // max fraction of a target's money stolen per hack round
const HOME_HACK = 0.2           // share of free home RAM allowed for hack/grow/weaken
const HOME_SHARE = 0.8          // share of remaining home RAM given to share()
const CHECK_MS = 20000          // self check cycle
const LEVEL_STEP = 1.25         // redeploy when hacking level grows by this factor
const RATIO = 0.5               // only hack servers with (server level / your level) <= this
const PAYBACK_LEVEL = 250       // up to this level: easiest-first targets; above it: best payback
const CUTOFF = 0.15             // payback mode: skip targets below this share of the best payback
const BUY_LEVEL = 100           // start buying cloud servers at this hacking level
const ALLOC = 0.15              // share of cash spent in each purchase round
const GROWTH = 1.5              // wait until money is this many times the recorded value
const MIN_CASH = 5e7            // purchases never take cash below this
const MIN_RAM = 8               // smallest cloud server worth buying
// the old BUY_MAX_RAM / UPGRADE_MAX_RAM constants are gone: one cap per phase now lives in Config.json

export async function main(ns) {
  ns.disableLog("ALL")
  let cfg // settings from Config.json, reloaded every cycle so edits apply while the script runs
  ns.write("phase1-log.txt", "", "w")
  const log = m => { // important lines: terminal and log file
    ns.tprint(m)
    ns.write("phase1-log.txt", `[${new Date().toLocaleTimeString()}] ${m}\n`, "a")
  }
  // detail lines: always in the log file, in the terminal only when Config.json has "terminalOutput": "full"
  const detail = m => {
    if (cfg && cfg.terminalOutput === "full") ns.tprint(m)
    ns.write("phase1-log.txt", `[${new Date().toLocaleTimeString()}] ${m}\n`, "a")
  }
  const fmt = n => ns.format.number(n)

  for (const f of [W, G, H])
    if (!ns.fileExists(f, "home")) return log("missing " + f + " on home")

  try { cfg = loadConfig(ns) } catch (e) { return log("config problem: " + e.message) }

  // helper scripts written by this script
  ns.write(SH, "export async function main(ns) {\n  for (;;) await ns.share()\n}\n", "w")
  ns.write(B, [
    "export async function main(ns) {",
    "  const S = ns.singularity",
    "  const par = { home: null }, q = ['home']",
    "  for (const h of q) for (const n of ns.scan(h)) if (!(n in par)) { par[n] = h; q.push(n) }",
    "  for (const t of ns.args) {",
    "    if (!(t in par)) continue",
    "    const path = []",
    "    for (let x = t; x; x = par[x]) path.unshift(x)",
    "    try {",
    "      for (const h of path) S.connect(h)",
    "      await S.installBackdoor()",
    "    } catch (e) { ns.tprint('backdoor failed on ' + t + ': ' + e) }",
    "    S.connect('home')",
    "  }",
    "}",
  ].join("\n"), "w")

  const C = ns.cloud                       // v3.0: purchased servers live in ns.cloud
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
    if (ns.getHackingLevel() < BUY_LEVEL) return // buying starts at this hacking level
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

  // cloud is "done" when all servers are bought and at the current cap
  const cloudDone = () => {
    const o = names(), cap = capNow()
    return o.length >= C.getServerLimit() && o.every(s => ns.getServerMaxRam(s) >= cap)
  }

  // everything that should trigger a redeploy
  const snapshot = () => ({
    lvl: ns.getHackingLevel(),
    key: `${portLevel()}|${names().length}|${cloudRam()}|${ns.getHackingLevel() > PAYBACK_LEVEL}|${pickTargets().sort().join(",")}`,
  })

  const deploy = () => {
    // 1. home RAM and programs
    const level = portLevel()
    detail(`home RAM: ${ns.getServerMaxRam("home")}GB max, ${ns.getServerUsedRam("home").toFixed(1)}GB used, cash $${fmt(money())}`)
    detail(`hacking level ${ns.getHackingLevel()}, programs: ${progs.filter(has).join(", ") || "none"} -> ${level} ports`)

    // 2. nuke everything we can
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
    const myLvl = ns.getHackingLevel()

    // 3. backdoor candidates
    const bd = rooted.filter(h => {
      const s = ns.getServer(h)
      return !s.purchasedByPlayer && !s.backdoorInstalled && s.requiredHackingSkill <= myLvl
    })

    // 4. balanced hack/grow/weaken planner per target
    const rw = ns.getScriptRam(W), rg = ns.getScriptRam(G), rh = ns.getScriptRam(H)
    const planner = target => {
      const hp = ns.hackAnalyze(target)
      const hMax = Math.min(5000, Math.max(1, Math.floor(MAX_STEAL / (hp || 1))))
      const plan = h => {
        const f = Math.min(h * hp, MAX_STEAL)
        const g = Math.max(1, Math.ceil(ns.growthAnalyze(target, Math.pow(1 - f, -3.2))))
        const w = Math.max(1, Math.ceil((4 * h * 0.002 + 1.25 * g * 0.004) / 0.05 * 1.25))
        return { h, g, w, ram: h * rh + g * rg + w * rw }
      }
      return { hp, hMax, plan }
    }
    // payback = expected income per second for each GB of RAM the target needs
    const payback = t => {
      const { hp, hMax, plan } = planner(t)
      const income = Math.min(hMax * hp, MAX_STEAL) * ns.getServerMaxMoney(t) * ns.hackAnalyzeChance(t) / ns.getHackTime(t)
      return income / plan(hMax).ram
    }

    // 5. target order: easiest first up to PAYBACK_LEVEL, best payback above it
    const easy = myLvl <= PAYBACK_LEVEL
    const targets = pickTargets()
    const p = {}
    if (easy) targets.sort((a, b) => diff(a) - diff(b))
    else { for (const t of targets) p[t] = payback(t); targets.sort((a, b) => p[b] - p[a]) }
    if (!targets.length) return log("no hackable target found")
    detail(`targets (${easy ? "easiest" : "best payback"} first): ${targets.join(", ")}`)

    // 6. workers: cloud servers first, then other rooted servers, home last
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

    // 7. one balanced set per target until RAM runs out
    for (const target of targets) {
      if (!easy && p[target] < CUTOFF * p[targets[0]]) {
        detail(`below ${CUTOFF * 100}% of the best payback, leftover RAM goes to share: ${targets.slice(targets.indexOf(target)).join(", ")}`)
        break
      }
      const { hMax, plan } = planner(target)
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
      detail(`${target}: hack ${best.h} / grow ${best.g} / weaken ${best.w}` + (miss ? ` (${miss} did not fit)` : ""))
    }

    // 8. backdoors (needs SF4); skipped while a previous b.js is still running
    if (bd.length && !ns.isRunning(B, "home", ...bd)) {
      const ri = ns.getResetInfo()
      const sf4 = ri.currentNode === 4 || (ri.ownedSF.get(4) || 0) > 0
      if (sf4 && ns.run(B, 1, ...bd)) log(`backdoor running on: ${bd.join(", ")}`)
      else detail(`backdoor not started (needs SF4 and RAM). Candidates: ${bd.join(", ")}`)
    }

    // 9. share fills everything that is left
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
  let nextAt = 0, lastReserve = "" // lastReserve remembers the last 'paused' message so it is not repeated
  const spend = () => {
    const cash = money()
    if (cash <= MIN_CASH) return ns.print(`saving: $${fmt(cash)} is at or below the $${fmt(MIN_CASH)} minimum`)
    // programs first: while this phase still lists files you do not own, cash is kept for them instead of cloud servers
    const missing = currentPhase(cfg, ns.getHackingLevel()).needs.filter(f => !has(f))
    if (missing.length) {
      const msg = `cloud purchases paused until you own: ${missing.join(", ")}` + (ns.hasTorRouter() ? "" : " (buy the TOR router first)")
      if (msg !== lastReserve) { lastReserve = msg; log(msg) } // print only when the text changes
      return
    }
    lastReserve = ""
    if (cash < nextAt) return ns.print(`saving: $${fmt(cash)} / $${fmt(nextAt)}`)
    const total = Math.min(cash * ALLOC, cash - MIN_CASH)
    if (cloudDone()) return ns.print("nothing to buy: all cloud servers are bought and at the cap, saving cash")
    const o = names(), cap = capNow()
    detail(`purchase round: cash $${fmt(cash)}, budget $${fmt(total)} -> cloud servers`)
    detail(`cloud: ${o.length}/${C.getServerLimit()} bought, ${o.filter(s => ns.getServerMaxRam(s) >= cap).length}/${C.getServerLimit()} at ${cap}GB+`)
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
    if (now.key !== last.key) detail("change detected (target, program, server RAM or mode) -> redeploying")
    else if (now.lvl >= last.lvl * LEVEL_STEP) detail(`hacking level ${last.lvl} -> ${now.lvl} -> redeploying`)
    else continue
    deploy()
    last = snapshot()
  }
}
