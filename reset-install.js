// reset-install.js - installs your augmentations (needs Source-File 4) (see CHANGELOG.md, Bitburner v3.0.2)
// Its own tiny script because Singularity functions cost 16x RAM until you own Source-File 4 (installAugmentations is the
// expensive part of reset.js). Started by "run reset.js install" AFTER reset.js has stopped everything and freed the RAM.
import { loadConfig } from "config.js"

export async function main(ns) {
  let cfg
  try { cfg = loadConfig(ns) } catch (e) { return ns.tprint(e.message) } // the script to run after the reset
  ns.tprint(`installing augmentations; ${cfg.startScript} runs after the reset`)
  ns.singularity.installAugmentations(cfg.startScript) // ends all scripts when it succeeds, so nothing after it runs then
  ns.tprint("nothing was installed (no augmentations bought?)") // only reached when it did not work
}
