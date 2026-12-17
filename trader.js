// trader.js - long-only stock trader using 4S forecasts (v2.1, 2026-12-15, Bitburner v3.0.2)
// Needs all four stock market items: WSE account, TIX API, 4S Market Data, 4S Market Data TIX API.
// All settings come from Config.json ("trader" section; cash to keep: see keepFor in config.js).
// The config is re-read every tick, so you can edit it while the trader runs.
// The phase scripts and start.js launch this script for you once all four items are bought.
// usage: run trader.js                       trade with all cash above the keep amount
//        run trader.js sell                  sell everything and exit (reset.js does this for you)
// Shorting is not used (it needs a Source-File).
import { loadConfig, currentPhase, phaseNumber, keepFor } from "config.js"
import { sellAll } from "stocktools.js"

const COMMISSION = 1e5 // game rule: every trade costs $100k, so it stays in code and not in the config

import { wantsHelp, printHelp } from "help.js"

export async function main(ns) {
  if (wantsHelp(ns)) return printHelp(ns, 'trader.js: stock trader', ['run trader.js          trade with all cash above the keep amount (started for you by start.js)', 'run trader.js sell     sell everything and exit']) // --help prints the usage and stops
  ns.disableLog("ALL") // keep the log window for our own summary
  const S = ns.stock // short alias for the stock API
  const fmt = n => ns.format.number(n) // short money format ($1.5b)
  const money = () => ns.getServerMoneyAvailable("home") // cash on hand
  // note: ns.tprint already adds "trader.js:" in front, so our messages must not repeat it

  let syms // every stock symbol
  try { syms = S.getSymbols() } catch (e) { return ns.tprint("stock API not available: " + e) }

  // sell mode: liquidate everything and exit (needs no config)
  if (ns.args[0] === "sell") return ns.tprint(`sold all positions for about $${fmt(sellAll(ns))}`)

  let cfg // last good config; kept if a later edit breaks the file
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // cannot start without settings

  let profit = 0, tick = 0 // realized profit (counts from this start only) and tick counter
  const recent = [] // last few trades, shown in the log window
  const note = m => { recent.push(m); if (recent.length > 8) recent.shift() }
  const holdings = () => syms.reduce((a, s) => a + S.getPosition(s)[0] * S.getBidPrice(s), 0) // value of all shares

  for (;;) {
    // 0. reload the config; on an error keep the last good one and say so in the log
    let warning = ""
    try { cfg = loadConfig(ns) } catch (e) { warning = "config problem, using last good settings: " + e.message }
    const T = cfg.trader // trader settings
    const phase = currentPhase(cfg, ns.getHackingLevel()) // phase from your hacking level
    const keep = keepFor(cfg, phase) // cash that is never invested: override, phase value or default

    // 1. sell what turned bad
    for (const sym of syms) {
      const [shares, avg] = S.getPosition(sym)
      if (shares > 0 && S.getForecast(sym) < T.sellBelow) { // forecast = chance the price rises
        const px = S.sellStock(sym, shares)
        if (px > 0) {
          profit += (px - avg) * shares - 2 * COMMISSION // buying and selling both cost commission
          note(`sold ${fmt(shares)} ${sym} at $${fmt(px)}`)
        }
      }
    }

    // 2. buy the best forecasts with the cash above keep; no stock above maxShare of capital
    const edge = s => (S.getForecast(s) - 0.5) * S.getVolatility(s) // expected move: how sure times how big
    const ranked = syms.filter(s => S.getForecast(s) >= T.buyAt).sort((a, b) => edge(b) - edge(a)) // best first
    const capital = money() + holdings() - keep // money we are allowed to put to work
    for (const sym of ranked) {
      const cash = money() - keep // cash still free to spend
      if (cash < T.minTrade) break // too little left to be worth a commission
      const ask = S.getAskPrice(sym) // price we pay per share
      const room = Math.min(S.getMaxShares(sym), Math.floor(capital * T.maxShare / ask)) - S.getPosition(sym)[0] // shares we may still add
      const shares = Math.min(room, Math.floor((cash - COMMISSION) / ask)) // what we can afford of that
      if (shares <= 0 || shares * ask < T.minTrade) continue // skip tiny or impossible trades
      const px = S.buyStock(sym, shares)
      if (px > 0) note(`bought ${fmt(shares)} ${sym} at $${fmt(px)} (forecast ${S.getForecast(sym).toFixed(2)})`)
    }

    // 3. show the state in the log window
    ns.clearLog()
    ns.print(`phase ${phaseNumber(cfg, phase)} (${phase.name}), keeping $${fmt(keep)} in cash` + (typeof T.keepOverride === "number" ? " (manual override)" : ""))
    if (warning) ns.print(warning)
    ns.print(`cash $${fmt(money())}   holdings $${fmt(holdings())}   realized profit $${fmt(profit)}`)
    for (const s of syms) {
      const sh = S.getPosition(s)[0]
      if (sh > 0) ns.print(`${s.padEnd(5)} ${fmt(sh)} shares  $${fmt(sh * S.getBidPrice(s))}  forecast ${S.getForecast(s).toFixed(2)}`)
    }
    ns.print("recent trades:")
    for (const r of recent) ns.print("  " + r)

    // 4. a summary in the terminal every reportTicks ticks (first one right away)
    if (tick++ % T.reportTicks === 0)
      ns.tprint(`phase ${phaseNumber(cfg, phase)}, cash $${fmt(money())}, holdings $${fmt(holdings())}, net worth $${fmt(money() + holdings())}, realized profit $${fmt(profit)}`)
    await ns.sleep(T.tickMs) // the market updates about every 6 seconds
  }
}
