// trader.js - long-only stock trader using 4S forecasts (baseline v1.0, 2026-12-13)
// Needs all four stock market items: WSE account, TIX API, 4S Market Data, 4S Market Data TIX API.
// usage: run trader.js                       trade with all cash above KEEP
//        kill trader.js, then run trader.js sell    sell everything and exit
//                                                   (do this before installing augmentations)
// Shorting is not used (it needs a Source-File).
const MAX_SHARE = 0.25    // no single stock may hold more than this share of your capital
const MIN_TRADE = 5e8     // skip trades smaller than this (each trade costs $100k commission)
const KEEP = 30e9          // cash that is never invested
const BUY_AT = 0.6        // buy when the forecast (chance the price rises) is at least this
const SELL_BELOW = 0.5    // sell when the forecast falls below this
const COMMISSION = 1e5
const TICK_MS = 6000      // the market updates about every 6 seconds
const REPORT_TICKS = 50   // print a summary to the terminal every this many ticks

export async function main(ns) {
  ns.disableLog("ALL")
  const S = ns.stock
  const fmt = n => ns.format.number(n)
  const money = () => ns.getServerMoneyAvailable("home")

  let syms
  try { syms = S.getSymbols() } catch (e) { return ns.tprint("trader.js: stock API not available: " + e) }

  // sell mode: liquidate everything and exit
  if (ns.args[0] === "sell") {
    let got = 0
    for (const sym of syms) {
      const sh = S.getPosition(sym)[0]
      if (sh > 0) got += S.sellStock(sym, sh) * sh
    }
    return ns.tprint(`trader.js: sold all positions for about $${fmt(got)}`)
  }

  let profit = 0, tick = 0
  const recent = []   // last few trades, shown in the log window
  const note = m => { recent.push(m); if (recent.length > 8) recent.shift() }
  const holdings = () => syms.reduce((a, s) => a + S.getPosition(s)[0] * S.getBidPrice(s), 0)

  for (; ;) {
    // 1. sell what turned bad
    for (const sym of syms) {
      const [shares, avg] = S.getPosition(sym)
      if (shares > 0 && S.getForecast(sym) < SELL_BELOW) {
        const px = S.sellStock(sym, shares)
        if (px > 0) {
          profit += (px - avg) * shares - 2 * COMMISSION
          note(`sold ${fmt(shares)} ${sym} at $${fmt(px)}`)
        }
      }
    }

    // 2. buy the best forecasts with the cash above KEEP, no stock above MAX_SHARE of capital
    const edge = s => (S.getForecast(s) - 0.5) * S.getVolatility(s)
    const ranked = syms.filter(s => S.getForecast(s) >= BUY_AT).sort((a, b) => edge(b) - edge(a))
    const capital = money() + holdings() - KEEP
    for (const sym of ranked) {
      const cash = money() - KEEP
      if (cash < MIN_TRADE) break
      const ask = S.getAskPrice(sym)
      const room = Math.min(S.getMaxShares(sym), Math.floor(capital * MAX_SHARE / ask)) - S.getPosition(sym)[0]
      const shares = Math.min(room, Math.floor((cash - COMMISSION) / ask))
      if (shares <= 0 || shares * ask < MIN_TRADE) continue
      const px = S.buyStock(sym, shares)
      if (px > 0) note(`bought ${fmt(shares)} ${sym} at $${fmt(px)} (forecast ${S.getForecast(sym).toFixed(2)})`)
    }
    ns.clearLog()
    ns.print(`cash $${fmt(money())}   holdings $${fmt(holdings())}   realized profit $${fmt(profit)}`)
    for (const s of syms) {
      const sh = S.getPosition(s)[0]
      if (sh > 0) ns.print(`${s.padEnd(5)} ${fmt(sh)} shares  $${fmt(sh * S.getBidPrice(s))}  forecast ${S.getForecast(s).toFixed(2)}`)
    }
    ns.print("recent trades:")
    for (const r of recent) ns.print("  " + r)

    if (++tick % REPORT_TICKS === 1)
      ns.tprint(`trader.js: cash $${fmt(money())}, holdings $${fmt(holdings())}, net worth $${fmt(money() + holdings())}, realized profit $${fmt(profit)}`)
    await ns.sleep(TICK_MS)
  }
}