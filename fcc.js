// fcc.js - Find Coding Contracts: lists EVERY contract on the network (see CHANGELOG.md for the version, Bitburner v3.0.2)
// Written from scratch to replace a third-party fcc.js that only ever reported one server. This one scans the whole
// network and shows each server that holds contracts, how to reach it, and every contract's type and tries left.
// usage: run fcc.js              all contracts
//        run fcc.js prime        only contracts whose type contains "prime" (case and accents do not matter)
//        run fcc.js stock iv     several words: every word must appear in the type
//        run fcc.js --help       the list of words that work
// To solve one, paste the "connect ..." line it prints; "run <file>.cct" opens the contract in the terminal.
import { wantsHelp, printHelp } from "help.js"

// Words that work as a filter, from the 30 contract types in the v3.0.2 source (src/CodingContract/Enums.ts).
// Shown by --help. A word matches when it is part of the type's name, so any other part of a name works as well.
const KEYWORDS = [
  ["prime", "Find Largest Prime Factor, Total Number of Primes"],
  ["sum", "Subarray with Maximum Sum, Total Ways to Sum (I, II), Minimum Path Sum in a Triangle"],
  ["subarray", "Subarray with Maximum Sum"],
  ["spiral", "Spiralize Matrix"],
  ["jump", "Array Jumping Game (I, II)"],
  ["interval", "Merge Overlapping Intervals"],
  ["address", "Generate IP Addresses"],
  ["stock", "Algorithmic Stock Trader (I, II, III, IV)"],
  ["triangle", "Minimum Path Sum in a Triangle"],
  ["grid", "Unique Paths in a Grid (I, II), Shortest Path in a Grid"],
  ["unique", "Unique Paths in a Grid (I, II)"],
  ["shortest", "Shortest Path in a Grid"],
  ["parenthes", "Sanitize Parentheses in Expression"],
  ["expression", "Sanitize Parentheses in Expression, Find All Valid Math Expressions"],
  ["hamming", "HammingCodes (integer to binary, binary to integer)"],
  ["color", "Proper 2-Coloring of a Graph"],
  ["compression", "Compression I (RLE), II (LZ decompression), III (LZ compression)"],
  ["rle", "Compression I: RLE Compression"],
  ["lz", "Compression II and III (LZ)"],
  ["cipher", "Encryption I: Caesar Cipher, Encryption II: Vigenere Cipher"],
  ["caesar", "Encryption I: Caesar Cipher"],
  ["vigenere", "Encryption II: Vigenere Cipher"],
  ["root", "Square Root"],
  ["matrix", "Spiralize Matrix, Largest Rectangle in a Matrix"],
  ["rectangle", "Largest Rectangle in a Matrix"],
]
// Common misspellings, so a slip of the keyboard still finds the contract.
const ALIASES = { ceaser: "caesar", ceasar: "caesar", caeser: "caesar", cesar: "caesar", vigenère: "vigenere", viginere: "vigenere" }

// Lower case and remove accents, so "Vigenère" and "vigenere" are the same word.
const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

export async function main(ns) {
  if (wantsHelp(ns)) {
    printHelp(ns, "fcc.js: list every coding contract", [
      "run fcc.js            all contracts: server, route, type, tries left",
      "run fcc.js <word>     only types containing <word>, for example: run fcc.js prime",
      "run fcc.js stock iv   several words: every word must be in the type",
      "",
      "Words that work (the exact type names are listed on the right):",
      ...KEYWORDS.map(([k, types]) => `  ${k.padEnd(12)} ${types}`),
    ])
    return
  }

  // 1. walk the whole network from home and remember how we got to every server (its parent)
  const parent = { home: null }
  const queue = ["home"]
  for (const host of queue)
    for (const next of ns.scan(host))
      if (!(next in parent)) { parent[next] = host; queue.push(next) }

  // 2. the filter words: lower case, accents removed, misspellings fixed; every word must appear in the type
  const words = ns.args.map(a => norm(String(a))).map(w => ALIASES[w] || w)

  // 3. collect the contracts of every server (ns.ls with ".cct" returns only contract files)
  const byHost = {} // hostname -> list of contracts
  for (const host of queue) {
    for (const file of ns.ls(host, ".cct")) {
      const type = ns.codingcontract.getContractType(file, host) // e.g. "Find Largest Prime Factor"
      if (!words.every(w => norm(type).includes(w))) continue
      ;(byHost[host] ||= []).push({ file, type, tries: ns.codingcontract.getNumTriesRemaining(file, host) })
    }
  }

  const hosts = Object.keys(byHost)
  if (!hosts.length)
    return ns.tprint(words.length ? `no contracts matching "${words.join(" ")}". 'run fcc.js --help' lists the words that work.` : "no coding contracts on the network")

  // 4. nearest servers first, so the first line is the easiest to reach
  const hops = h => { let n = 0; for (let x = h; parent[x]; x = parent[x]) n++; return n }
  hosts.sort((a, b) => hops(a) - hops(b))

  const total = hosts.reduce((a, h) => a + byHost[h].length, 0)
  ns.tprint(`${total} coding contract(s) on ${hosts.length} server(s):`)
  for (const host of hosts) {
    const path = [] // hops from home to the server, in order
    for (let x = host; parent[x]; x = parent[x]) path.unshift(x)
    ns.tprint(path.length ? `${host} [${path.length} hops via ${path.join(" > ")}]` : "home")
    for (const c of byHost[host]) {
      ns.tprint(`    ${c.file}: ${c.type}, ${c.tries} tries left`)
      // one "connect" per hop because the terminal only connects to a neighbour; "home" goes back at the end
      ns.tprint(`        ${path.map(p => "connect " + p).join("; ")}${path.length ? "; " : ""}run ${c.file}; home`)
    }
  }
}
