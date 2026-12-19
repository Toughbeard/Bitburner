// infiltrate-go.js - walks to an infiltration location (needs Source-File 4) (see CHANGELOG.md, Bitburner v3.0.2)
// Its own tiny script because Singularity functions cost 16x RAM until you own Source-File 4. Started by "run infiltrate.js go".
// args[0] = the location name, e.g. "VitaLife"
export async function main(ns) {
  const name = String(ns.args[0] || "")
  if (!name) return ns.tprint("usage: started by infiltrate.js go")
  try {
    ns.tprint(ns.singularity.goToLocation(name) // NEEDS VERIFICATION: does it also travel between cities?
      ? `moved to ${name}. Open it and click Infiltrate.`
      : `could not move to ${name}. Try travelling to its city first.`)
  } catch (e) { ns.tprint("go needs Source-File 4: " + e) }
}
