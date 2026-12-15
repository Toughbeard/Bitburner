// h.js - endless hack loop (baseline v1.0, 2026-12-13)
// usage: run h.js [target] -t threads    (default target: n00dles)
export async function main(ns) {
  for (;;) await ns.hack(ns.args[0] || "n00dles")
}