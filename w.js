// w.js - endless weaken loop (baseline v1.0, 2026-12-13)
// usage: run w.js [target] -t threads    (default target: n00dles)
export async function main(ns) {
  for (;;) await ns.weaken(ns.args[0] || "n00dles")
}