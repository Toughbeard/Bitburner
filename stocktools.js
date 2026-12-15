// stocktools.js - stock functions shared by trader.js and reset.js (v1.0, 2026-12-15, Bitburner v3.0.2)
// Kept apart from common.js on purpose: the stock functions cost a lot of RAM, and scripts that do
// not trade (like start.js) should not have to pay for them.

// Sells every share we own and returns the money received. Shorts are not used, so only longs exist.
export function sellAll(ns) {
  const S = ns.stock // short alias for the stock API
  let got = 0 // total money received
  for (const sym of S.getSymbols()) { // every stock symbol
    const shares = S.getPosition(sym)[0] // [shares, avgPrice, sharesShort, avgShortPrice]
    if (shares > 0) got += S.sellStock(sym, shares) * shares // sellStock returns the price per share
  }
  return got
}
