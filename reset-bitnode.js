// reset-bitnode.js - destroys this BitNode and enters the next one from your order (needs Source-File 4)
// (see CHANGELOG.md for the version, Bitburner v3.0.2)
// Its own script because destroyW0r1dD43m0n alone costs 512GB of RAM until you own Source-File 4 (the game charges for it
// even if the call is never reached). Started by "run reset.js bitnode" AFTER reset.js has stopped everything and freed the RAM.
import { loadConfig, nextBitnode } from "config.js"

export async function main(ns) {
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // BitNode order and start script live in the config
  // count the current BitNode as destroyed when choosing where to go next
  const next = nextBitnode(ns, cfg, true)
  if (!next) return ns.tprint("every BitNode in your order is done, nothing to enter")
  ns.tprint(`destroying this BitNode and entering BitNode ${next.bn}; ${cfg.startScript} runs afterwards`)
  try {
    // signature checked against the v3.0.2 source: destroyW0r1dD43m0n(nextBN, callbackScript?, bitNodeOptions?)
    ns.singularity.destroyW0r1dD43m0n(next.bn, cfg.startScript)
  } catch (e) { ns.tprint("could not destroy the BitNode: " + e) } // e.g. World Daemon not rooted or level too low
}
