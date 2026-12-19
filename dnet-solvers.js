// dnet-solvers.js - one solver per Dark Net server model (see CHANGELOG.md for the version, Bitburner v3.0.2)
// Shared by dnet.js (runs on home) and dnet-scout.js (runs on darknet servers). It has NO imports on purpose:
// it gets copied onto darknet servers, which have none of our other files.
//
// RAM WARNING (learned the hard way): the game counts RAM by NAME, not by what the code does. A variable called "attempt"
// cost this file 10GB because ns.codingcontract.attempt has the same name. Avoid names of game functions
// (attempt, hack, grow, exec, run, scan, ls, read, write ...) for your own variables and properties.
//
// A solver gets (ns, host, details) and returns:
//   a string    the password that worked (we are now logged in; this script instance holds the session)
//   null        the solver tried and could not log in
//   undefined   there is no solver for this model yet
//
// How we know what to try: from the hints the game shows for each model (found by playing and reading the scout output),
// not from a list. Each solver says which hint it is based on. Add a new solver when you meet a new model.

// Word lists that the game itself shows in text files (copied from the player's notes, 2026-12-17).
// DEFAULTS belongs to the "It's still the default" hints; COMMON and DOGS are kept for models we have not met yet.
// The game port the scouts report passwords on; dnet.js reads it and saves the passwords to a file (scouts cannot write to home).
export const PASSWORD_PORT = 2600
// Second game port: the servers already looked at in this pass. Scouts run in parallel and cannot see each other, so before
// looking at a server a scout "claims" it here; if someone else claimed it first, the scout skips it. The message is a JSON
// object { id, hosts }: id identifies the pass (dnet.js makes a new one at the start of every pass), hosts is the claimed list.
// A scout from an OLDER pass sees a different id, claims nothing and stops, so old scouts cannot cause duplicate output.
// One message is read, changed and written back in one go; scripts never run in the middle of each other's synchronous
// code, so two scouts cannot both claim the same server.
export const CLAIM_PORT = 2601

// Starts a new pass: forgets all claims and returns the new pass id.
export function startPass(ns) {
  while (!ns.port.isEmpty(CLAIM_PORT)) ns.port.read(CLAIM_PORT) // throw away the old state
  const id = Date.now()
  ns.port.write(CLAIM_PORT, JSON.stringify({ id, hosts: [] }))
  return id
}

// Returns true if this call is the first to claim the server in the pass with this id.
export function claim(ns, host, passId) {
  const state = ns.port.isEmpty(CLAIM_PORT) ? { id: passId, hosts: [] } : JSON.parse(ns.port.read(CLAIM_PORT))
  const current = state.id === passId // false: a newer pass has started, this scout is out of date
  const fresh = current && !state.hosts.includes(host)
  if (fresh) state.hosts.push(host)
  ns.port.write(CLAIM_PORT, JSON.stringify(state))
  return fresh
}

// True while the pass with this id is the latest one (scouts check this before they start work).
export function isCurrentPass(ns, passId) {
  if (ns.port.isEmpty(CLAIM_PORT)) return true
  const state = JSON.parse(ns.port.read(CLAIM_PORT))
  ns.port.write(CLAIM_PORT, JSON.stringify(state)) // put it back untouched
  return state.id === passId
}

// Every distinct ordering of the items, as strings: ["7","7","8"] gives "778", "787", "877".
function orderings(items) {
  if (items.length <= 1) return [items.join("")]
  const found = new Set()
  items.forEach((item, i) => {
    const rest = items.filter((_, j) => j !== i) // everything except the item put first
    for (const tail of orderings(rest)) found.add(item + tail)
  })
  return [...found]
}

const DEFAULTS = ["0000", "12345", "admin", "password"]
const COMMON = ["qwerty", "123456789", "12345", "1234", "111111", "1234567", "dragon", "123123", "baseball", "shadow",
  "abc123", "football", "monkey", "letmein", "696969"] // not used by a solver yet
const DOGS = ["fido", "spot", "rover", "max"] // not used by a solver yet

// True when a candidate has the length and character type the server announces (passwordLength, passwordFormat).
function fits(candidate, d) {
  const patterns = { numeric: /^\d+$/, alphabetic: /^[a-z]+$/i, alphanumeric: /^[a-z0-9]+$/i }
  return candidate.length === d.passwordLength && (patterns[d.passwordFormat] || /./).test(candidate)
}

// Tries the passwords in order and returns the first that works, or null.
async function tryEach(ns, host, passwords) {
  for (const pw of passwords) {
    for (let retry = 0; retry < 2; retry++) { // a timeout (408) says nothing about the password: try the same one once more
      const r = await ns.dnet.authenticate(host, pw)
      if (r.success) return pw
      if (r.code !== 408) break // anything but a timeout: next password
    }
  }
  return null
}

const SOLVERS = {
  // From the official guide: ZeroLogon has no password.
  "ZeroLogon": (ns, host) => tryEach(ns, host, [""]),

  // Seen: hint "The secret is 368" on a numeric 3-digit server. The hint contains the password, so we read it out.
  "DeskMemo_3.1": (ns, host, d) => {
    const hint = d.passwordHint || ""
    const after = /\bis\s+(\S+?)\.?\s*$/i.exec(hint) // the last word after "is", e.g. "368"
    const digits = /\d+/.exec(hint) // fallback: the first number in the hint
    return tryEach(ns, host, [after && after[1], digits && digits[0]].filter(Boolean))
  },

  // Seen: hints "It's still the default" and "The password is the default password" on 8-letter and 5-digit servers.
  // We try the default passwords from the game's own text file that fit the announced length and format.
  "FreshInstall_1.0": (ns, host, d) => tryEach(ns, host, DEFAULTS.filter(p => fits(p, d))),

  // Seen: hint "Type the numbers to prove you are human" and data like "4*-/6#]6". The digits in the data ARE the password
  // (a captcha with symbols mixed in), so we keep only the digits: "4*-/6#]6" becomes "466".
  "CloudBlare(tm)": (ns, host, d) => {
    const digits = (d.data || "").replace(/\D/g, "") // \D = anything that is not a digit
    return digits ? tryEach(ns, host, [digits]) : null
  },

  // Seen: hint "The password is divisible by 1 ;)" on a numeric 2-digit server. We read the number N from the hint and try
  // every number of the announced length that N divides (0, N, 2N, ...), zero-padded. For N=1 that is 00 to 99.
  // NEEDS VERIFICATION: other hint wordings may exist; for those this solver says "no solver" instead of guessing.
  "Factori-Os": (ns, host, d) => {
    const m = /divisible by (\d+)/i.exec(d.passwordHint || "")
    const n = m ? Number(m[1]) : 0
    if (!n) return undefined // hint not understood
    const candidates = []
    for (let v = 0; v < 10 ** d.passwordLength && candidates.length < 5000; v += n) // 5000 = safety limit on attempts
      candidates.push(String(v).padStart(d.passwordLength, "0"))
    return tryEach(ns, host, candidates)
  },

  // Seen: hint "the password is the base 7 number 244 in base 10" with data "7,244" on a numeric 3-digit server.
  // The data is "base,digits". Reading 244 as a base-7 number gives 2*49 + 4*7 + 4 = 130, and 130 is the password.
  "OctantVoxel": (ns, host, d) => {
    const [base, digits] = String(d.data || "").split(",")
    const value = parseInt(digits, Number(base)) // parseInt reads the digits in the given base; NaN if they do not fit it
    if (!Number.isFinite(value)) return undefined // data not understood
    const plain = String(value)
    return tryEach(ns, host, [...new Set([plain, plain.padStart(d.passwordLength, "0")])]) // with and without leading zeros
  },

  // Seen: hints "I accidentally sorted the password: 778" and "The key is made from 479", data = the digits.
  // The password is those digits in some order, so we try every distinct ordering (at most 7 digits = 5040 tries).
  "PHP 5.4": (ns, host, d) => {
    const digits = String(d.data || "").replace(/\D/g, "").split("")
    if (!digits.length || digits.length > 7) return undefined // nothing to work with, or too many orderings
    return tryEach(ns, host, orderings(digits))
  },

  // Seen: hint "The password is a number between 0 and 100" on a numeric 2-digit server. We try every number in that range
  // that fits the announced length, zero-padded: "00", "01", ... "99" (100 has 3 digits, so it is skipped).
  "AccountsManager_4.2": (ns, host, d) => {
    const m = /between (\d+) and (\d+)/i.exec(d.passwordHint || "")
    if (!m) return undefined // hint not understood
    const lo = Number(m[1])
    const hi = Math.min(Number(m[2]), lo + 5000) // 5000 = safety limit on the number of tries
    const candidates = []
    for (let v = lo; v <= hi; v++) {
      const text = String(v).padStart(d.passwordLength, "0")
      if (text.length === d.passwordLength) candidates.push(text)
    }
    return tryEach(ns, host, candidates)
  },
}

// Entry point used by the other scripts.
export async function solve(ns, host, details) {
  const solver = SOLVERS[details.modelId]
  return solver ? solver(ns, host, details) : undefined // undefined = no solver for this model yet
}
