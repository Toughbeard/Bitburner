// hacknet.js - buy and upgrade Hacknet Servers (v1.0, 2026-12-15, Bitburner v3.0.2)
// Hacknet code lives only here now; the phase scripts no longer touch it.
// All settings are in Config.json under "hacknet". The config is re-read every cycle.
//
// usage: run hacknet.js -u          UPGRADE mode: slow and steady. Spends a share of your cash each cycle on the
//                                   upgrade that pays back fastest, buys a new server only while the hacknet has
//                                   earned back more than returnRatio x what you spent on it. Caps: maxNodes, maxCores.
//        run hacknet.js -a          ACHIEVEMENT mode: only buys servers (achievementNodes of them, or all the game
//                                   allows) and never upgrades anything. Exits when done.
//        run hacknet.js -au         ACHIEVEMENT + UPGRADE: first buys every server, then continues like -u.
//        run hacknet.js -elonmusk   AWAY mode: buys everything with all cash above minCash: every server, every
//                                   upgrade to its maximum, ignoring the caps. Exits when nothing is left to buy.
// Hashes are sold for money in every mode except -a.
import { loadConfig, reloadConfig } from "config.js"

const SELL = "Sell for Money"      // the hash upgrade that turns hashes into cash
const LOG = "hacknet-log.txt"      // own log file, next to the phase logs
const MODES = ["-u", "-a", "-au", "-elonmusk"] // the only accepted arguments

// What the upgrade rounds do in each mode:
//   gate     = new servers only while earnings >= returnRatio x spending
//   caps     = respect maxCores from the config
//   allCache = also buy hash storage (cache) upgrades even when storage is not short
//   spendAll = spend all cash above minCash instead of only a share (alloc) of it
const PLAN = {
  "-u":        { gate: true,  caps: true,  allCache: false, spendAll: false },
  "-au":       { gate: false, caps: true,  allCache: false, spendAll: false },
  "-elonmusk": { gate: false, caps: false, allCache: true,  spendAll: true },
}

import { wantsHelp, printHelp } from "help.js"

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, 'hacknet.js: Hacknet Server automation', ['run hacknet.js -u          upgrade mode: slow, self-funding income', 'run hacknet.js -a          achievement mode: buy servers only, no upgrades', 'run hacknet.js -au         buy all servers, then upgrade', 'run hacknet.js -elonmusk   away mode: buy everything, then exit']) // --help prints the usage and stops
  ns.disableLog("ALL") // keep the script log clean, we print our own summaries
  const mode = String(ns.args[0] || "")
  if (!MODES.includes(mode)) return ns.tprint("usage: run hacknet.js -u | -a | -au | -elonmusk")

  let cfg // settings from Config.json
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // cannot run without settings

  const hn = ns.hacknet // short alias; the namespace costs 4GB of RAM once
  const fmt = n => ns.format.number(n) // short money format
  const cash = () => ns.getServerMoneyAvailable("home")
  const conf = () => cfg.hacknet // the hacknet section, always the latest loaded copy
  const log = m => { // terminal + log file, used only for summaries so it never floods
    ns.tprint(m)
    ns.write(LOG, `[${new Date().toLocaleTimeString()}] ${m}\n`, "a")
  }

  // most servers we may own: the game's limit, or maxNodes when the game has no limit
  const gameMax = () => { const m = hn.maxNumNodes(); return isFinite(m) ? m : conf().maxNodes }
  // money one hash is worth; falls back to $250k if hashes are not available yet
  const perHash = () => { try { return 1e6 / hn.hashCost(SELL) } catch (e) { return 250000 } }
  const allStats = () => Array.from({ length: hn.numNodes() }, (_, i) => hn.getNodeStats(i)) // stats of every server

  // earnings accounting since this script started (used by the -u return gate)
  let base = 0, spentTotal = 0
  for (const s of allStats()) base += s.totalProduction

  // converts all hashes we can into money
  const sellHashes = () => {
    try {
      let n = Math.floor(hn.numHashes() / hn.hashCost(SELL)) // how many "Sell for Money" purchases we can afford
      while (n > 0 && hn.hashCost(SELL, n) > hn.numHashes()) n-- // the cost rises with n, so step down until it fits
      if (n > 0) hn.spendHashes(SELL, "", n)
    } catch (e) { /* no hashes on this setup: nothing to sell */ }
  }

  // buys servers until the limit or the budget runs out; returns the money spent
  const buyNodes = (budget, limit) => {
    let spent = 0
    while (hn.numNodes() < limit) {
      const cost = hn.getPurchaseNodeCost()
      if (!isFinite(cost) || cost > budget - spent) break // too expensive right now
      if (hn.purchaseNode() < 0) break // the game refused
      spent += cost
    }
    return spent
  }

  // one upgrade round: repeatedly buys the option with the shortest payback until the budget is used up
  const upgradeRound = (plan, budget, nodeLimit) => {
    const hashValue = perHash()
    let spent = 0, count = 0
    for (let guard = 0; guard < 200; guard++) { // guard stops a runaway loop
      const stats = allStats()
      const prod = stats.reduce((a, s) => a + s.production, 0) // hashes per second now
      const earned = (stats.reduce((a, s) => a + s.totalProduction, 0) - base) * hashValue // money earned since start
      const total = spentTotal + spent
      const nodeOk = !plan.gate || total === 0 || earned >= total * conf().returnRatio // may we buy another server?

      // hash storage first when it would overflow before the next cycle, so nothing is wasted
      if (!plan.allCache && stats.length && prod * conf().checkMs / 1000 * 1.5 > hn.hashCapacity()) {
        let c = null
        stats.forEach((s, i) => {
          const cost = hn.getCacheUpgradeCost(i, 1)
          if (isFinite(cost) && cost <= budget && (!c || cost < c.cost)) c = { i, cost }
        })
        if (c && hn.upgradeCache(c.i, 1)) { budget -= c.cost; spent += c.cost; count++; continue }
      }

      let best = null // cheapest payback found so far
      const consider = (cost, gain, act) => {
        if (!isFinite(cost) || cost > budget || gain <= 0) return // unaffordable, maxed or useless
        const pay = cost / (gain * hashValue) // seconds until the purchase repays itself
        if (!best || pay < best.pay) best = { cost, pay, act }
      }
      // production of a fresh server, estimated from the first one: production ~ level * 1.07^log2(ram) * (1 + (cores-1)/5)
      const r = stats[0]
      const unit = r ? r.production / (r.level * Math.pow(1.07, Math.log2(r.ram)) * (1 + (r.cores - 1) / 5)) : 0.001
      if (hn.numNodes() < nodeLimit && nodeOk) consider(hn.getPurchaseNodeCost(), unit, () => hn.purchaseNode() >= 0)
      stats.forEach((s, i) => {
        consider(hn.getLevelUpgradeCost(i, 1), s.production / s.level, () => hn.upgradeLevel(i, 1)) // +1 level = +1/level of production
        consider(hn.getRamUpgradeCost(i, 1), s.production * 0.07, () => hn.upgradeRam(i, 1)) // each RAM doubling ~ +7%
        if (!plan.caps || s.cores < conf().maxCores)
          consider(hn.getCoreUpgradeCost(i, 1), s.production * 0.2 / (1 + (s.cores - 1) / 5), () => hn.upgradeCore(i, 1)) // each core ~ +1/5 of base
        if (plan.allCache) consider(hn.getCacheUpgradeCost(i, 1), 1e-9, () => hn.upgradeCache(i, 1)) // almost no payback: bought last
      })
      if (!best || !best.act()) break // nothing affordable (or the game refused)
      budget -= best.cost
      spent += best.cost
      count++
    }
    spentTotal += spent
    return { spent, count }
  }

  // true when every server is owned and every upgrade is at its maximum (cost shows as Infinity)
  const everythingBought = () => hn.numNodes() >= gameMax() && allStats().every((s, i) =>
    ![hn.getLevelUpgradeCost(i, 1), hn.getRamUpgradeCost(i, 1), hn.getCoreUpgradeCost(i, 1), hn.getCacheUpgradeCost(i, 1)].some(isFinite))

  log(`hacknet.js ${mode} started: ${hn.numNodes()} servers, cash $${fmt(cash())}`)

  for (;;) {
    cfg = reloadConfig(ns, cfg) // pick up edits to Config.json
    const free = cash() - conf().minCash // cash we are allowed to spend
    let spent = 0, finished = false

    if (mode !== "-a") sellHashes() // -a only buys servers, hashes do not matter there

    if (mode === "-a") { // achievement: servers only, no upgrades
      const target = Math.min(conf().achievementNodes ?? gameMax(), gameMax())
      if (free > 0) spent = buyNodes(free, target)
      finished = hn.numNodes() >= target
    } else if (mode === "-au" && hn.numNodes() < gameMax()) { // step 1 of -au: buy every server first
      if (free > 0) spent = buyNodes(free, gameMax())
    } else if (free > 0) { // -u, step 2 of -au, and -elonmusk
      const plan = PLAN[mode]
      const budget = plan.spendAll ? free : Math.min(cash() * conf().alloc, free)
      const nodeLimit = mode === "-u" ? Math.min(gameMax(), conf().maxNodes) : gameMax()
      spent = upgradeRound(plan, budget, nodeLimit).spent
    }
    if (mode === "-elonmusk") finished = everythingBought()

    if (spent > 0) log(`spent $${fmt(spent)}; ${hn.numNodes()} servers, cash $${fmt(cash())}`)
    if (finished) {
      log(mode === "-a"
        ? `done: ${hn.numNodes()} servers owned. NEEDS VERIFICATION: check in the game whether the achievement unlocked.`
        : "done: every server and upgrade is bought.")
      return
    }
    await ns.sleep(conf().checkMs) // wait for more money
  }
}
