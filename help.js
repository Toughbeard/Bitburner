// help.js - one tiny helper so every script with options answers "--help" the same way (see CHANGELOG.md for the version)
// Why: the terminal scrolls whenever a phase script prints, so typing a command from memory is awkward. "run <script> --help"
// prints the usage on the spot, no README needed.

// True when the script was started with --help (or -h).
export function wantsHelp(ns) {
  return ns.args.includes("--help") || ns.args.includes("-h")
}

// Prints a title and the usage lines, each indented so they stand out in the terminal.
export function printHelp(ns, title, lines) {
  ns.tprint(title)
  for (const l of lines) ns.tprint("  " + l)
}
