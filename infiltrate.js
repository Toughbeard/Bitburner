// infiltrate.js - infiltration ADVISOR (v1.0, 2026-12-16, Bitburner v3.0.2)
// It tells you WHICH location to infiltrate; you still play the mini-games yourself.
// Why not automate the playing: in v3.0.2 the game ignores scripted key presses and treats them as a failure that
// hospitalizes you ("Do not try to automate infiltration!", src/Infiltration/ui/InfiltrationRoot.tsx). So this
// script only uses the official, read-only ns.infiltration API.
//
// usage: run infiltrate.js                 rank by faction reputation (the "trade information" reward)
//        run infiltrate.js cash            rank by money (the "sell information" reward)
//        run infiltrate.js soa             rank by Shadows of Anarchy reputation
//        run infiltrate.js rep go          also walk to the best location (needs Source-File 4)
// Settings: Config.json > "infiltration" (topCount, maxDifficulty).
import { loadConfig } from "config.js"

const METRICS = { rep: "tradeRep", cash: "sellCash", soa: "SoARep" } // argument -> field of the reward object

export async function main(ns) {
  const metric = String(ns.args[0] || "rep") // what to rank by
  if (!(metric in METRICS)) return ns.tprint("usage: run infiltrate.js [rep | cash | soa] [go]")
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // the limits live in the config
  const I = cfg.infiltration // settings for this script
  const fmt = n => ns.format.number(n) // short number format

  // 1. ask the game for every location that can be infiltrated, then for each one's difficulty and rewards
  const rows = ns.infiltration.getPossibleLocations().map(l => {
    const info = ns.infiltration.getInfiltration(l.name) // 15GB of RAM the first time it is used
    return {
      name: l.name,
      city: l.city,
      difficulty: info.difficulty, // depends on your combat stats and charisma
      levels: info.maxClearanceLevel, // how many mini-games one run has
      reward: info.reward[METRICS[metric]], // the reward we rank by
    }
  })

  // 2. keep what you can realistically do: below the in-game "too heavily guarded" warning (1.5 by default)
  const doable = rows.filter(r => r.difficulty < I.maxDifficulty)
  if (!doable.length) {
    const easiest = rows.reduce((a, b) => (a.difficulty < b.difficulty ? a : b)) // closest miss, to give a hint
    return ns.tprint(`nothing below difficulty ${I.maxDifficulty}. Easiest: ${easiest.name} (${easiest.city}) at ${easiest.difficulty.toFixed(2)}. Train your combat stats and charisma.`)
  }

  // 3. rank by reward per level: a longer run pays more but also means more mini-games to survive
  //    (assumption: every level takes about the same time, which I have not measured)
  doable.sort((a, b) => b.reward / b.levels - a.reward / a.levels)
  ns.tprint(`Top ${Math.min(I.topCount, doable.length)} by ${metric} per level (difficulty below ${I.maxDifficulty}):`)
  for (const r of doable.slice(0, I.topCount))
    ns.tprint(`  ${r.name} (${r.city}): ${fmt(r.reward)} ${metric}, ${r.levels} levels, difficulty ${r.difficulty.toFixed(2)}`)
  ns.tprint("Rewards shown are the maximum: each infiltration you finish lowers the next ones for a while (market demand).")

  // 4. optional: walk to the best one (Singularity needs Source-File 4; it may fail if you are in another city)
  if (ns.args.includes("go")) {
    try {
      const best = doable[0]
      ns.tprint(ns.singularity.goToLocation(best.name) // NEEDS VERIFICATION: does it also travel between cities?
        ? `moved to ${best.name}. Open it and click Infiltrate.`
        : `could not move to ${best.name}. Try travelling to ${best.city} first.`)
    } catch (e) { ns.tprint("go needs Source-File 4: " + e) }
  }
}
