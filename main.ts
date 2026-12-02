import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNK = 0;
const EMP = 1;
const FIL = 2;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

interface Puzzle {
  w: number;
  h: number;
  rows: number[][];
  cols: number[][];
}

function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split(/\r?\n/);
  const [w, h] = lines[0]!.trim().split(/\s+/).map(Number);
  const parseClue = (s: string) => {
    const nums = s.trim().split(/\s+/).map(Number);
    return nums.length === 1 && nums[0] === 0 ? [] : nums;
  };
  const rows: number[][] = [];
  for (let r = 0; r < h!; r++) rows.push(parseClue(lines[1 + r]!));
  const cols: number[][] = [];
  for (let c = 0; c < w!; c++) cols.push(parseClue(lines[1 + h! + c]!));
  return { w: w!, h: h!, rows, cols };
}

const MAX_L = 128;
const MAX_K = 68;
const empPref = new Int32Array(MAX_L + 1);
const filPref = new Int32Array(MAX_L + 1);
const canEmp = new Uint8Array(MAX_L);
const canFil = new Uint8Array(MAX_L);
const filDiff = new Int32Array(MAX_L + 2);
const dpF = new Uint8Array((MAX_K + 1) * (MAX_L + 1));
const dpB = new Uint8Array((MAX_K + 1) * (MAX_L + 1));

function solveLine(line: Uint8Array, L: number, clues: number[]): number {
  const K = clues.length;
  if (K === 0) {
    let changed = 0;
    for (let i = 0; i < L; i++) {
      if (line[i] === FIL) return -1;
      if (line[i] === UNK) {
        line[i] = EMP;
        changed++;
      }
    }
    return changed;
  }

  empPref[0] = 0;
  filPref[0] = 0;
  for (let i = 0; i < L; i++) {
    empPref[i + 1] = empPref[i]! + (line[i] === EMP ? 1 : 0);
    filPref[i + 1] = filPref[i]! + (line[i] === FIL ? 1 : 0);
  }

  const stride = L + 1;
  dpF.fill(0, 0, (K + 1) * stride);
  dpB.fill(0, 0, (K + 1) * stride);

  for (let i = 0; i <= L; i++) {
    if (filPref[i] === 0) dpF[i] = 1;
    else break;
  }

  for (let j = 1; j <= K; j++) {
    const len = clues[j - 1]!;
    const row = j * stride;
    const prev = (j - 1) * stride;
    for (let i = 1; i <= L; i++) {
      if (line[i - 1] !== FIL && dpF[row + i - 1]) {
        dpF[row + i] = 1;
        continue;
      }
      const start = i - len;
      if (start >= 0 && empPref[i]! - empPref[start]! === 0) {
        if (j === 1) {
          if (filPref[start] === 0) dpF[row + i] = 1;
        } else if (start >= 1 && line[start - 1] !== FIL && dpF[prev + start - 1]) {
          dpF[row + i] = 1;
        }
      }
    }
  }

  if (!dpF[K * stride + L]) return -1;

  const totalFil = filPref[L]!;
  for (let i = L; i >= 0; i--) {
    if (totalFil - filPref[i]! === 0) dpB[K * stride + i] = 1;
    else break;
  }

  for (let j = K - 1; j >= 0; j--) {
    const len = clues[j]!;
    const row = j * stride;
    const next = (j + 1) * stride;
    for (let i = L - 1; i >= 0; i--) {
      if (line[i] !== FIL && dpB[row + i + 1]) {
        dpB[row + i] = 1;
        continue;
      }
      const end = i + len;
      if (end <= L && empPref[end]! - empPref[i]! === 0) {
        if (j === K - 1) {
          if (totalFil - filPref[end]! === 0) dpB[row + i] = 1;
        } else if (end + 1 <= L && line[end] !== FIL && dpB[next + end + 1]) {
          dpB[row + i] = 1;
        }
      }
    }
  }

  canEmp.fill(0, 0, L);
  canFil.fill(0, 0, L);
  filDiff.fill(0, 0, L + 1);

  for (let j = 0; j <= K; j++) {
    const fRow = j * stride;
    const bRow = j * stride;
    for (let i = 0; i < L; i++) {
      if (line[i] !== FIL && dpF[fRow + i] && dpB[bRow + i + 1]) {
        canEmp[i] = 1;
      }
    }
  }

  for (let j = 0; j < K; j++) {
    const len = clues[j]!;
    const fRow = j * stride;
    const bRow = (j + 1) * stride;
    for (let s = 0; s + len <= L; s++) {
      const e = s + len;
      if (empPref[e]! - empPref[s]! !== 0) continue;
      if (j === 0 ? filPref[s] !== 0 : s < 1 || line[s - 1] === FIL || !dpF[fRow + s - 1]) continue;
      if (j === K - 1 ? totalFil - filPref[e]! !== 0 : e + 1 > L || line[e] === FIL || !dpB[bRow + e + 1]) continue;
      filDiff[s]!++;
      filDiff[e]!--;
    }
  }

  let acc = 0;
  let changed = 0;
  for (let i = 0; i < L; i++) {
    acc += filDiff[i]!;
    if (acc > 0) canFil[i] = 1;
    const ce = canEmp[i]!;
    const cf = canFil[i]!;
    if (!ce && !cf) return -1;
    if (line[i] === UNK) {
      if (ce && !cf) {
        line[i] = EMP;
        changed++;
      } else if (cf && !ce) {
        line[i] = FIL;
        changed++;
      }
    }
  }
  return changed;
}

const bpPE = new Float64Array(MAX_L);
const bpPF = new Float64Array(MAX_L);
const bpEmpPref = new Float64Array(MAX_L + 1);
const bpFilPref = new Float64Array(MAX_L + 1);
const bpEmpZ = new Int32Array(MAX_L + 1);
const bpFilZ = new Int32Array(MAX_L + 1);
const bpDpF = new Float64Array((MAX_K + 1) * (MAX_L + 1));
const bpDpB = new Float64Array((MAX_K + 1) * (MAX_L + 1));
const bpDiff = new Float64Array(MAX_L + 1);

function lineMarginals(
  L: number,
  clues: number[],
  wEmp: Float64Array,
  wFil: Float64Array,
  outFil: Float64Array,
): boolean {
  const K = clues.length;
  if (K === 0) {
    outFil.fill(0, 0, L);
    return true;
  }

  bpEmpZ[0] = 0;
  bpFilZ[0] = 0;
  bpEmpPref[0] = 0;
  bpFilPref[0] = 0;
  for (let i = 0; i < L; i++) {
    const s = wEmp[i]! + wFil[i]!;
    if (s <= 0) return false;
    const pe = wEmp[i]! / s;
    const pf = wFil[i]! / s;
    bpPE[i] = pe;
    bpPF[i] = pf;
    bpEmpZ[i + 1] = bpEmpZ[i]! + (pe === 0 ? 1 : 0);
    bpFilZ[i + 1] = bpFilZ[i]! + (pf === 0 ? 1 : 0);
    bpEmpPref[i + 1] = bpEmpPref[i]! + (pe > 0 ? Math.log(pe) : 0);
    bpFilPref[i + 1] = bpFilPref[i]! + (pf > 0 ? Math.log(pf) : 0);
  }

  const prodE = (a: number, b: number) =>
    bpEmpZ[b]! - bpEmpZ[a]! > 0 ? 0 : Math.exp(bpEmpPref[b]! - bpEmpPref[a]!);
  const prodF = (a: number, b: number) =>
    bpFilZ[b]! - bpFilZ[a]! > 0 ? 0 : Math.exp(bpFilPref[b]! - bpFilPref[a]!);

  const stride = L + 1;
  bpDpF.fill(0, 0, (K + 1) * stride);
  bpDpB.fill(0, 0, (K + 1) * stride);

  for (let i = 0; i <= L; i++) bpDpF[i] = prodE(0, i);

  for (let j = 1; j <= K; j++) {
    const len = clues[j - 1]!;
    const row = j * stride;
    const prev = (j - 1) * stride;
    for (let i = 1; i <= L; i++) {
      let v = bpDpF[row + i - 1]! * bpPE[i - 1]!;
      const s = i - len;
      if (s >= 0) {
        const pf = prodF(s, i);
        if (pf > 0) {
          if (j === 1) v += prodE(0, s) * pf;
          else if (s >= 1) v += bpDpF[prev + s - 1]! * bpPE[s - 1]! * pf;
        }
      }
      bpDpF[row + i] = v;
    }
  }

  const Z = bpDpF[K * stride + L]!;
  if (!(Z > 0)) return false;

  for (let i = L; i >= 0; i--) bpDpB[K * stride + i] = prodE(i, L);

  for (let j = K - 1; j >= 0; j--) {
    const len = clues[j]!;
    const row = j * stride;
    const next = (j + 1) * stride;
    for (let i = L - 1; i >= 0; i--) {
      let v = bpDpB[row + i + 1]! * bpPE[i]!;
      const e = i + len;
      if (e <= L) {
        const pf = prodF(i, e);
        if (pf > 0) {
          if (j === K - 1) v += pf * prodE(e, L);
          else if (e + 1 <= L) v += pf * bpPE[e]! * bpDpB[next + e + 1]!;
        }
      }
      bpDpB[row + i] = v;
    }
  }

  bpDiff.fill(0, 0, L + 1);
  for (let j = 0; j < K; j++) {
    const len = clues[j]!;
    const fRow = j * stride;
    const bRow = (j + 1) * stride;
    for (let s = 0; s + len <= L; s++) {
      const e = s + len;
      const pf = prodF(s, e);
      if (pf === 0) continue;
      const left = j === 0 ? prodE(0, s) : s >= 1 ? bpDpF[fRow + s - 1]! * bpPE[s - 1]! : 0;
      if (left === 0) continue;
      const right = j === K - 1 ? prodE(e, L) : e + 1 <= L ? bpPE[e]! * bpDpB[bRow + e + 1]! : 0;
      if (right === 0) continue;
      const w = (left * pf * right) / Z;
      bpDiff[s]! += w;
      bpDiff[e]! -= w;
    }
  }

  let acc = 0;
  for (let i = 0; i < L; i++) {
    acc += bpDiff[i]!;
    outFil[i] = Math.max(0, Math.min(1, acc));
  }
  return true;
}

class Solver {
  p: Puzzle;
  w: number;
  h: number;
  rowBuf: Uint8Array;
  colBuf: Uint8Array;
  lineQ: Int32Array;
  inQ: Uint8Array;
  wE: Float64Array;
  wF: Float64Array;
  outF: Float64Array;

  constructor(p: Puzzle) {
    this.p = p;
    this.w = p.w;
    this.h = p.h;
    const m = Math.max(p.w, p.h);
    this.rowBuf = new Uint8Array(p.w);
    this.colBuf = new Uint8Array(p.h);
    this.lineQ = new Int32Array(p.w + p.h + 4);
    this.inQ = new Uint8Array(p.w + p.h);
    this.wE = new Float64Array(m);
    this.wF = new Float64Array(m);
    this.outF = new Float64Array(m);
  }

  propagate(grid: Uint8Array, seedAll = true, seedR = -1, seedC = -1): boolean {
    const { w, h, p, rowBuf, colBuf, lineQ, inQ } = this;
    inQ.fill(0);
    let qHead = 0;
    let qTail = 0;
    const cap = w + h + 4;

    const pushLine = (id: number) => {
      if (!inQ[id]) {
        inQ[id] = 1;
        lineQ[qTail] = id;
        qTail = (qTail + 1) % cap;
      }
    };

    if (seedAll) {
      for (let r = 0; r < h; r++) pushLine(r);
      for (let c = 0; c < w; c++) pushLine(h + c);
    } else {
      if (seedR >= 0) pushLine(seedR);
      if (seedC >= 0) pushLine(h + seedC);
    }

    while (qHead !== qTail) {
      const id = lineQ[qHead]!;
      qHead = (qHead + 1) % cap;
      inQ[id] = 0;

      if (id < h) {
        const r = id;
        const off = r * w;
        for (let c = 0; c < w; c++) rowBuf[c] = grid[off + c]!;
        const res = solveLine(rowBuf, w, p.rows[r]!);
        if (res < 0) return false;
        if (res > 0) {
          for (let c = 0; c < w; c++) {
            if (grid[off + c] !== rowBuf[c]) {
              grid[off + c] = rowBuf[c]!;
              pushLine(h + c);
            }
          }
        }
      } else {
        const c = id - h;
        for (let r = 0; r < h; r++) colBuf[r] = grid[r * w + c]!;
        const res = solveLine(colBuf, h, p.cols[c]!);
        if (res < 0) return false;
        if (res > 0) {
          for (let r = 0; r < h; r++) {
            if (grid[r * w + c] !== colBuf[r]) {
              grid[r * w + c] = colBuf[r]!;
              pushLine(r);
            }
          }
        }
      }
    }
    return true;
  }

  runCavityBP(grid: Uint8Array, mR: Float64Array, mC: Float64Array, iters: number, damp = 0.5): void {
    const { w, h, p, wE, wF, outF } = this;
    const keep = 1 - damp;
    for (let it = 0; it < iters; it++) {
      for (let r = 0; r < h; r++) {
        const off = r * w;
        let hasUnk = false;
        for (let c = 0; c < w; c++) {
          const g = grid[off + c]!;
          if (g === FIL) {
            wF[c] = 1;
            wE[c] = 0;
          } else if (g === EMP) {
            wF[c] = 0;
            wE[c] = 1;
          } else {
            hasUnk = true;
            const v = mC[off + c]!;
            wF[c] = v;
            wE[c] = 1 - v;
          }
        }
        if (hasUnk && lineMarginals(w, p.rows[r]!, wE, wF, outF)) {
          for (let c = 0; c < w; c++) {
            if (grid[off + c] !== UNK) continue;
            const pf = Math.max(1e-6, Math.min(1 - 1e-6, outF[c]!));
            const a = pf / Math.max(1e-6, wF[c]!);
            const b = (1 - pf) / Math.max(1e-6, wE[c]!);
            mR[off + c] = keep * mR[off + c]! + damp * (a / (a + b));
          }
        }
      }
      for (let c = 0; c < w; c++) {
        let hasUnk = false;
        for (let r = 0; r < h; r++) {
          const g = grid[r * w + c]!;
          if (g === FIL) {
            wF[r] = 1;
            wE[r] = 0;
          } else if (g === EMP) {
            wF[r] = 0;
            wE[r] = 1;
          } else {
            hasUnk = true;
            const v = mR[r * w + c]!;
            wF[r] = v;
            wE[r] = 1 - v;
          }
        }
        if (hasUnk && lineMarginals(h, p.cols[c]!, wE, wF, outF)) {
          for (let r = 0; r < h; r++) {
            if (grid[r * w + c] !== UNK) continue;
            const pf = Math.max(1e-6, Math.min(1 - 1e-6, outF[r]!));
            const a = pf / Math.max(1e-6, wF[r]!);
            const b = (1 - pf) / Math.max(1e-6, wE[r]!);
            mC[r * w + c] = keep * mC[r * w + c]! + damp * (a / (a + b));
          }
        }
      }
    }
  }

  solve(baseGrid: Uint8Array): Uint8Array | null {
    if (!this.propagate(baseGrid, true)) return null;
    const { w, h } = this;
    const total = w * h;

    const runPass = (batchFrac: number, initIters: number, maxBacktracks: number, damp = 0.5): Uint8Array | null => {
      let backtracks = 0;

      const search = (
        cur: Uint8Array,
        mR: Float64Array,
        mC: Float64Array,
        isRoot: boolean,
        allowBatch: boolean,
      ): Uint8Array | null => {
        if (backtracks > maxBacktracks) return null;

        let unk = 0;
        for (let i = 0; i < total; i++) {
          if (cur[i] === UNK) unk++;
        }
        if (unk === 0) return cur;

        const curMR = new Float64Array(mR);
        const curMC = new Float64Array(mC);
        const iters = isRoot ? initIters : unk > 300 ? 6 : unk > 40 ? 4 : 2;
        this.runCavityBP(cur, curMR, curMC, iters, damp);

        const cands: { idx: number; pf: number; conf: number }[] = [];
        for (let i = 0; i < total; i++) {
          if (cur[i] !== UNK) continue;
          const a = curMR[i]! * curMC[i]!;
          const b = (1 - curMR[i]!) * (1 - curMC[i]!);
          const pf = a / (a + b);
          cands.push({ idx: i, pf, conf: Math.abs(pf - 0.5) });
        }
        cands.sort((x, y) => y.conf - x.conf || x.idx - y.idx);

        // Try safe batch decimation when many unknowns remain
        if (allowBatch && unk > 100) {
          let take = Math.max(2, Math.floor(unk * batchFrac));
          // Only batch-fix cells with strong confidence (> 0.48, i.e., >98%)
          let highCount = 0;
          while (highCount < take && highCount < cands.length && cands[highCount]!.conf >= 0.45) {
            highCount++;
          }
          take = Math.max(1, highCount);
          if (take > 1) {
            const next = new Uint8Array(cur);
            for (let k = 0; k < take; k++) {
              next[cands[k]!.idx] = cands[k]!.pf >= 0.5 ? FIL : EMP;
            }
            if (this.propagate(next, true)) {
              const res = search(next, curMR, curMC, false, true);
              if (res) return res;
            }
            backtracks++;
            if (backtracks > maxBacktracks) return null;
            // Fallback: try half batch or single-cell branching
            if (take > 4) {
              const half = Math.floor(take / 2);
              const next2 = new Uint8Array(cur);
              for (let k = 0; k < half; k++) {
                next2[cands[k]!.idx] = cands[k]!.pf >= 0.5 ? FIL : EMP;
              }
              if (this.propagate(next2, true)) {
                const res = search(next2, curMR, curMC, false, true);
                if (res) return res;
              }
              backtracks++;
              if (backtracks > maxBacktracks) return null;
            }
          }
        }

        // When few unknowns remain, use exact 1-level probing (shaving) + MRV branching
        if (unk <= 220) {
          let bestIdx = -1;
          let bestMinG = -1;
          let bestSumG = -1;
          let bestFirst = FIL;
          let bestG1: Uint8Array | null = null;
          let bestG2: Uint8Array | null = null;
          let deduced = false;
          const limit = Math.min(cands.length, 40);
          for (let k = 0; k < limit; k++) {
            const idx = cands[k]!.idx;
            if (cur[idx] !== UNK) continue;
            const r = (idx / w) | 0;
            const c = idx % w;

            const gF = new Uint8Array(cur);
            gF[idx] = FIL;
            const okF = this.propagate(gF, false, r, c);

            const gE = new Uint8Array(cur);
            gE[idx] = EMP;
            const okE = this.propagate(gE, false, r, c);

            if (!okF && !okE) return null;
            if (!okF) {
              cur = gE;
              deduced = true;
              continue;
            }
            if (!okE) {
              cur = gF;
              deduced = true;
              continue;
            }
            let gainF = 0;
            let gainE = 0;
            let common = 0;
            for (let i = 0; i < total; i++) {
              if (cur[i] === UNK) {
                if (gF[i] !== UNK) gainF++;
                if (gE[i] !== UNK) gainE++;
                if (gF[i] !== UNK && gF[i] === gE[i]) {
                  cur[i] = gF[i]!;
                  common++;
                }
              }
            }
            if (common > 0) {
              if (!this.propagate(cur, true)) return null;
              deduced = true;
              continue;
            }
            const minG = Math.min(gainF, gainE);
            const sumG = gainF + gainE;
            if (minG > bestMinG || (minG === bestMinG && sumG > bestSumG)) {
              bestMinG = minG;
              bestSumG = sumG;
              bestIdx = idx;
              bestFirst = cands[k]!.pf >= 0.5 ? FIL : EMP;
              bestG1 = bestFirst === FIL ? gF : gE;
              bestG2 = bestFirst === FIL ? gE : gF;
            }
          }
          if (deduced) {
            return search(cur, curMR, curMC, false, allowBatch);
          }
          if (bestIdx >= 0 && bestG1 && bestG2) {
            const res1 = search(bestG1, curMR, curMC, false, false);
            if (res1) return res1;
            backtracks++;
            if (backtracks > maxBacktracks) return null;
            const res2 = search(bestG2, curMR, curMC, false, false);
            if (res2) return res2;
            backtracks++;
            return null;
          }
        }

        // Single-cell branch on highest-confidence candidate
        const best = cands[0]!;
        const r = (best.idx / w) | 0;
        const c = best.idx % w;
        const firstVal = best.pf >= 0.5 ? FIL : EMP;
        const secondVal = best.pf >= 0.5 ? EMP : FIL;

        const g1 = new Uint8Array(cur);
        g1[best.idx] = firstVal;
        if (this.propagate(g1, false, r, c)) {
          const res1 = search(g1, curMR, curMC, false, true);
          if (res1) return res1;
        }
        backtracks++;
        if (backtracks > maxBacktracks) return null;

        const g2 = new Uint8Array(cur);
        g2[best.idx] = secondVal;
        if (this.propagate(g2, false, r, c)) {
          return search(g2, curMR, curMC, false, true);
        }
        backtracks++;
        return null;
      };

      const mR = new Float64Array(total).fill(0.5);
      const mC = new Float64Array(total).fill(0.5);
      return search(new Uint8Array(baseGrid), mR, mC, true, true);
    };

    return runPass(0.10, 22, 35, 0.5) ?? runPass(0.03, 30, 50, 0.35);
  }
}

for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'puzzle.txt'), 'utf8');
  const p = parsePuzzle(text);
  const grid = new Uint8Array(p.w * p.h);
  const solver = new Solver(p);
  const sol = solver.solve(grid) ?? grid;
  const rows: string[] = [];
  for (let r = 0; r < p.h; r++) {
    let s = '';
    const off = r * p.w;
    for (let c = 0; c < p.w; c++) {
      s += sol[off + c] === FIL ? '#' : '.';
    }
    rows.push(s);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), rows.join('\n') + '\n');
}
