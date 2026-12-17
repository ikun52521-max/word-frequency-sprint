// Fastest Top-10 Word Frequency Sprint in Node (make.fun entry).
//
// Reads the single /input/<id>.in file (lowercase a-z words separated by
// whitespace) and writes the 10 most frequent words to /output/<id>.out,
// one "<word> <count>" per line, count descending then word ascending.
//
// Method: one pass over the raw bytes with a custom open-addressing hash
// table. Each slot stores the first occurrence's offset/length, a 32-bit
// hash and the count, so repeated words allocate nothing. A hash hit is
// always verified against the actual bytes (long words via a latin1 string
// comparison, which runs in native code), so hash collisions — including
// deliberately colliding word pairs — can never merge distinct words.
// The best ten are then picked by scanning only the occupied slots, with
// tie candidates compared byte-wise before any string is materialised.

const { readdirSync, readFileSync, writeFileSync, mkdirSync } = require('node:fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const files = readdirSync(inDir);
let name = files[0];
for (let k = 0; k < files.length; k++) {
  if (files[k].endsWith('.in')) { name = files[k]; break; }
}
const buf = readFileSync(inDir + '/' + name);
const text = buf.toString('latin1');
const n = buf.length;

let cap = 65536;
let mask = cap - 1;
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let hashes = new Int32Array(cap);
let occ = new Int32Array(cap);
let distinct = 0;

let i = 0;
while (i < n) {
  let c = buf[i];
  while (c < 97 || c > 122) { // skip whitespace (space, tab, LF, CR)
    i++;
    if (i >= n) break;
    c = buf[i];
  }
  if (i >= n) break;
  const s = i;
  let h = 5381;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = (Math.imul(h, 33) ^ c) | 0;
    i++;
  }
  const len = i - s;
  let idx = h & mask;
  for (;;) {
    if (counts[idx] === 0) {
      starts[idx] = s;
      lens[idx] = len;
      counts[idx] = 1;
      hashes[idx] = h;
      occ[distinct++] = idx;
      if (distinct * 10 > cap * 7) { // grow past 70% load
        const os = starts, ol = lens, oc = counts, oh = hashes, oo = occ;
        cap <<= 1;
        mask = cap - 1;
        starts = new Int32Array(cap);
        lens = new Int32Array(cap);
        counts = new Int32Array(cap);
        hashes = new Int32Array(cap);
        occ = new Int32Array(cap);
        for (let j = 0; j < distinct; j++) {
          const oi = oo[j];
          let ni = oh[oi] & mask;
          while (counts[ni] !== 0) ni = (ni + 1) & mask;
          starts[ni] = os[oi];
          lens[ni] = ol[oi];
          counts[ni] = oc[oi];
          hashes[ni] = oh[oi];
          occ[j] = ni;
        }
      }
      break;
    }
    if (hashes[idx] === h && lens[idx] === len) {
      const cur = starts[idx];
      let ok;
      if (len > 24) {
        ok = text.slice(cur, cur + len) === text.slice(s, i);
      } else {
        ok = true;
        for (let k = 0; k < len; k++) {
          if (buf[cur + k] !== buf[s + k]) { ok = false; break; }
        }
      }
      if (ok) { counts[idx]++; break; }
    }
    idx = (idx + 1) & mask;
  }
}

// Pick the top 10: count descending, then word lexicographically ascending
// (plain string comparison is byte order for a-z, prefix words first).
const top = [];
for (let j = 0; j < distinct; j++) {
  const idx = occ[j];
  const c = counts[idx];
  if (top.length === 10) {
    const lastCount = top[9][1];
    if (c < lastCount) continue;
    if (c === lastCount) {
      // Compare the candidate bytes with the current 10th word without
      // allocating a string; skip unless it is strictly smaller.
      const w = top[9][0];
      const st = starts[idx];
      const ln = lens[idx];
      const m = ln < w.length ? ln : w.length;
      let cmp = 0;
      for (let k = 0; k < m; k++) {
        const d = buf[st + k] - w.charCodeAt(k);
        if (d !== 0) { cmp = d; break; }
      }
      if (cmp === 0) cmp = ln - w.length;
      if (cmp >= 0) continue;
    }
  }
  const w = text.slice(starts[idx], starts[idx] + lens[idx]);
  let p = top.length < 10 ? top.length : 9;
  while (p > 0) {
    const q = top[p - 1];
    if (q[1] > c || (q[1] === c && q[0] < w)) break;
    p--;
  }
  top.splice(p, 0, [w, c]);
  if (top.length > 10) top.pop();
}

let out = '';
for (let j = 0; j < top.length; j++) out += top[j][0] + ' ' + top[j][1] + '\n';

const outPath = outDir + '/' + name.replace(/\.in$/, '') + '.out';
try {
  writeFileSync(outPath, out);
} catch {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, out);
}
