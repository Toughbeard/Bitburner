import { checklist } from "todo.js"

// 1.js - Bitburner v3.0.2 EARLY GAME (baseline v1.0, 2026-12-13)
// Needs on home: w.js, g.js, h.js, todo.js. Creates share.js and b.js by itself.
// usage: run 1.js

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
const UPGRADE_LEVEL = 0         // upgrade cloud servers (once all are owned) above this level
const HACKNET_STOP = 250        // stop buying/upgrading hacknet at this hacking level
const ALLOC = 0.15              // share of cash spent in each purchase round
const GROWTH = 1.5              // wait until money is this many times the recorded value
const MIN_CASH = 5e7            // purchases never take cash below this
const MIN_RAM = 8               // smallest cloud server worth buying
const BUY_MAX_RAM = 1024        // new cloud servers are bought at no more than this
const UPGRADE_MAX_RAM = 2048    // cloud upgrades stop at this size
const HACKNET_MAX_NODES = 20    // never own more hacknet nodes than this
const HACKNET_MAX_CORES = 6     // never upgrade a hacknet node past this many cores
const HACKNET_RETURN = 1.3      // new hacknet nodes only while earnings >= this x total hacknet spending
const SELL = "Sell for Money"

export async function main(ns) {
  ns.disableLog("ALL")
  ns.write("phase1-log.txt", "", "w")
  const log = m => {
    ns.tprint(m)
    ns.write("phase1-log.txt", `[${new Date().toLocaleTimeString()}] ${m}\n`, "a")
  }
  const fmt = n => ns.format.number(n)

  for (const f of [W, G, H])
    if (!ns.fileExists(f, "home")) return log("missing " + f + " on home")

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

  // convert hacknet hashes to money
  const sellHashes = () => {
    const hn = ns.hacknet
    if (hn.numNodes() === 0) return
    let n = Math.floor(hn.numHashes() / hn.hashCost(SELL))
    while (n > 0 && hn.hashCost(SELL, n) > hn.numHashes()) n--
    if (n > 0 && hn.spendHashes(SELL, "", n)) ns.print(`sold hashes for $${fmt(n * 1e6)}`)
  }

  // cloud servers: buy up to BUY_MAX_RAM, then upgrade the smallest up to UPGRADE_MAX_RAM
  const manageServers = budget => {
    const lvl = ns.getHackingLevel()
    if (lvl < BUY_LEVEL) return
    const limit = C.getServerLimit()
    const buyMax = Math.min(C.getRamLimit(), BUY_MAX_RAM)
    const upMax = Math.min(C.getRamLimit(), UPGRADE_MAX_RAM)
    for (let guard = 0; guard < 30; guard++) {
      const owned = names()
      if (owned.length < limit) {
        if (C.getServerCost(MIN_RAM) > budget) return
        let ram = MIN_RAM
        while (ram * 2 <= buyMax && C.getServerCost(ram * 2) <= budget) ram *= 2
        let i = 1
        while (ns.serverExists("cloud" + i)) i++
        const cost = C.getServerCost(ram)
        if (!C.purchaseServer("cloud" + i, ram)) return
        budget -= cost
        log(`bought cloud${i}: ${ram}GB for $${fmt(cost)}`)
      } else if (lvl > UPGRADE_LEVEL) {
        const s = owned.sort((a, b) => ns.getServerMaxRam(a) - ns.getServerMaxRam(b))[0]
        const cur = ns.getServerMaxRam(s)
        if (cur >= upMax) return
        let ram = cur * 2
        if (C.getServerUpgradeCost(s, ram) > budget) return
        while (ram * 2 <= upMax && C.getServerUpgradeCost(s, ram * 2) <= budget) ram *= 2
        const cost = C.getServerUpgradeCost(s, ram)
        if (!C.upgradeServer(s, ram)) return
        budget -= cost
        log(`upgraded ${s}: ${cur}GB -> ${ram}GB for $${fmt(cost)}`)
      } else return
    }
  }

  // cloud is "done" when all servers are bought and at the upgrade cap
  const cloudDone = () => {
    const o = names(), cap = Math.min(C.getRamLimit(), UPGRADE_MAX_RAM)
    return o.length >= C.getServerLimit() && o.every(s => ns.getServerMaxRam(s) >= cap)
  }

  // hacknet accounting since this script started
  let hnBase = 0, hnSpent = 0
  for (let i = 0; i < ns.hacknet.numNodes(); i++) hnBase += ns.hacknet.getNodeStats(i).totalProduction

  // hacknet: shortest payback first; hash rate ~ level * 1.07^log2(ram) * (1 + (cores-1)/5);
  // 1 hash sells for $250k. New nodes only while earnings >= HACKNET_RETURN x spending.
  const manageHacknet = budget => {
    const hn = ns.hacknet
    const perHash = 1e6 / hn.hashCost(SELL)
    let spent = 0, count = 0, blocked = false
    for (let guard = 0; guard < 100; guard++) {
      const stats = []
      for (let i = 0; i < hn.numNodes(); i++) stats.push(hn.getNodeStats(i))
      const prod = stats.reduce((a, s) => a + s.production, 0)
      const earned = (stats.reduce((a, s) => a + s.totalProduction, 0) - hnBase) * perHash
      const total = hnSpent + spent
      const nodeOk = total === 0 || earned >= total * HACKNET_RETURN

      // keep enough hash storage so nothing is wasted between cycles
      if (stats.length && prod * CHECK_MS / 1000 * 1.5 > hn.hashCapacity()) {
        let c = null
        stats.forEach((s, i) => {
          const cost = hn.getCacheUpgradeCost(i, 1)
          if (isFinite(cost) && cost <= budget && (!c || cost < c.cost)) c = { i, cost }
        })
        if (c && hn.upgradeCache(c.i, 1)) { budget -= c.cost; spent += c.cost; count++; continue }
      }

      let best = null
      const consider = (cost, gain, act) => {
        if (!isFinite(cost) || cost > budget || gain <= 0) return
        const pay = cost / (gain * perHash)       // seconds until the upgrade repays itself
        if (!best || pay < best.pay) best = { cost, pay, act }
      }
      const r = stats[0]
      const unit = r ? r.production / (r.level * Math.pow(1.07, Math.log2(r.ram)) * (1 + (r.cores - 1) / 5)) : 0.001
      if (hn.numNodes() < Math.min(hn.maxNumNodes(), HACKNET_MAX_NODES)) {
        if (nodeOk) consider(hn.getPurchaseNodeCost(), unit, () => hn.purchaseNode() >= 0)
        else blocked = true
      }
      stats.forEach((s, i) => {
        consider(hn.getLevelUpgradeCost(i, 1), s.production / s.level, () => hn.upgradeLevel(i, 1))
        consider(hn.getRamUpgradeCost(i, 1), s.production * 0.07, () => hn.upgradeRam(i, 1))
        if (s.cores < HACKNET_MAX_CORES)
          consider(hn.getCoreUpgradeCost(i, 1), s.production * 0.2 / (1 + (s.cores - 1) / 5), () => hn.upgradeCore(i, 1))
      })
      if (!best || !best.act()) break
      budget -= best.cost
      spent += best.cost
      count++
    }
    hnSpent += spent
    if (count) log(`hacknet: ${count} purchases/upgrades for $${fmt(spent)} (total spent $${fmt(hnSpent)})`)
    if (blocked) ns.print(`new hacknet nodes paused: earnings below ${HACKNET_RETURN}x of $${fmt(hnSpent)} spent`)
  }

  // everything that should trigger a redeploy
  const snapshot = () => ({
    lvl: ns.getHackingLevel(),
    key: `${portLevel()}|${names().length}|${cloudRam()}|${ns.getHackingLevel() > PAYBACK_LEVEL}|${pickTargets().sort().join(",")}`,
  })

  const deploy = () => {
    // 1. home RAM and programs
    const level = portLevel()
    log(`home RAM: ${ns.getServerMaxRam("home")}GB max, ${ns.getServerUsedRam("home").toFixed(1)}GB used, cash $${fmt(money())}`)
    log(`hacking level ${ns.getHackingLevel()}, programs: ${progs.filter(has).join(", ") || "none"} -> ${level} ports`)

    // 2. nuke everything we can
    const rooted = []
    for (const h of network()) {
      if (!ns.hasRootAccess(h)) {
        if (ns.getServerNumPortsRequired(h) > level) continue
        openPorts(h)
        ns.nuke(h)
        log(`nuked ${h}`)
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
    log(`targets (${easy ? "easiest" : "best payback"} first): ${targets.join(", ")}`)

    // 6. workers: cloud servers first, then other rooted servers, home last
    const bought = names()
    const others = rooted.filter(h => !bought.includes(h) && ns.getServerMaxRam(h) > 0)
      .sort((a, b) => ns.getServerMaxRam(b) - ns.getServerMaxRam(a))
    const order = [...bought, ...others, "home"]
    for (const s of order) {
      if (s !== "home") ns.scp([W, G, H, SH], s, "home")
      for (const f of [W, G, H, SH]) ns.scriptKill(f, s)
    }
    const free = s => ns.getServerMaxRam(s) - ns.getServerUsedRam(s)
    const homeCap = free("home") * HOME_HACK
    let homeUsed = 0
    const avail = s => s === "home" ? Math.max(0, Math.min(free(s), homeCap - homeUsed)) : free(s)

    // 7. one balanced set per target until RAM runs out
    for (const target of targets) {
      if (!easy && p[target] < CUTOFF * p[targets[0]]) {
        log(`below ${CUTOFF * 100}% of the best payback, leftover RAM goes to share: ${targets.slice(targets.indexOf(target)).join(", ")}`)
        break
      }
      const { hMax, plan } = planner(target)
      const budget = order.reduce((a, s) => a + avail(s), 0)
      let best = plan(1)
      if (best.ram > budget) { log(`out of RAM before ${target}`); break }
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
      log(`${target}: hack ${best.h} / grow ${best.g} / weaken ${best.w}` + (miss ? ` (${miss} did not fit)` : ""))
    }

    // 8. backdoors (needs SF4); skipped while a previous b.js is still running
    if (bd.length && !ns.isRunning(B, "home", ...bd)) {
      const ri = ns.getResetInfo()
      const sf4 = ri.currentNode === 4 || (ri.ownedSF.get(4) || 0) > 0
      if (sf4 && ns.run(B, 1, ...bd)) log(`backdoor running on: ${bd.join(", ")}`)
      else log(`backdoor not started (needs SF4 and RAM). Candidates: ${bd.join(", ")}`)
    }

    // 9. share fills everything that is left
    const rs = ns.getScriptRam(SH)
    let total = 0
    for (const s of order) {
      const n = Math.floor(free(s) * (s === "home" ? HOME_SHARE : 1) / rs)
      if (n > 0 && ns.exec(SH, s, n)) total += n
    }
    log(`share: ${total} threads in total`)
  }

  // checklist: printed at start and again whenever something in it changes
  let lastTodo = ""
  const todo = () => {
    const lines = checklist(ns), key = lines.join("|")
    if (key === lastTodo) return
    lastTodo = key
    log("---- checklist ----")
    for (const l of lines) log(l)
  }

  // money gate: record cash, spend up to ALLOC of it (never below MIN_CASH), wait for GROWTH x
  let nextAt = 0
  const spend = () => {
    sellHashes()
    const cash = money()
    if (cash <= MIN_CASH) return ns.print(`saving: $${fmt(cash)} is at or below the $${fmt(MIN_CASH)} minimum`)
    if (cash < nextAt) return ns.print(`saving: $${fmt(cash)} / $${fmt(nextAt)}`)
    const total = Math.min(cash * ALLOC, cash - MIN_CASH)
    const done = cloudDone()
    const hacknetOn = done && ns.getHackingLevel() < HACKNET_STOP
        if (done && !hacknetOn) return ns.print("nothing to buy: cloud is complete and hacknet is stopped, saving cash")
    const o = names(), cap = Math.min(C.getRamLimit(), UPGRADE_MAX_RAM)
    log(`purchase round: cash $${fmt(cash)}, budget $${fmt(total)} -> ${hacknetOn ? "hacknet" : "cloud servers"}`)
    log(`cloud: ${o.length}/${C.getServerLimit()} bought, ${o.filter(s => ns.getServerMaxRam(s) >= cap).length}/${C.getServerLimit()} at ${cap}GB+; hacknet: ` +
      (hacknetOn ? "active" : done ? `stopped (level ${HACKNET_STOP}+)` : "waiting for the cloud servers"))
    if (hacknetOn) manageHacknet(total)
    else manageServers(total)
    nextAt = cash * GROWTH
    log(`next purchase round at $${fmt(nextAt)}`)
  }

  // main loop: checklist -> money check -> change check -> redeploy
  todo()
  spend()
  deploy()
  let last = snapshot()
  for (;;) {
    await ns.sleep(CHECK_MS)
    todo()
    spend()
    const now = snapshot()
    if (now.key !== last.key) log("change detected (target, program, server RAM or mode) -> redeploying")
    else if (now.lvl >= last.lvl * LEVEL_STEP) log(`hacking level ${last.lvl} -> ${now.lvl} -> redeploying`)
    else continue
    deploy()
    last = snapshot()
  }
}