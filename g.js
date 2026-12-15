// g.js - endless grow loop (baseline v1.0, 2026-12-13)
// usage: run g.js [target] -t threads    (default target: n00dles)
export async function main(ns) {
  for (;;) await ns.grow(ns.args[0] || "n00dles")
}