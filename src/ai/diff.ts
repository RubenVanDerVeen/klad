export interface DiffLine {
  kind: "add" | "del" | "ctx";
  text: string;
}

const GUARD = 1500; // middle block beyond this falls back to whole-block replace

/** Line diff via common prefix/suffix trim + LCS on the middle. */
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.length ? oldText.split("\n") : [];
  const b = newText.length ? newText.split("\n") : [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const out: DiffLine[] = [];
  for (let i = 0; i < start; i++) out.push({ kind: "ctx", text: a[i] });
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  if (midA.length > GUARD || midB.length > GUARD) {
    for (const l of midA) out.push({ kind: "del", text: l });
    for (const l of midB) out.push({ kind: "add", text: l });
  } else {
    diffMid(midA, midB, out);
  }
  for (let i = endA; i < a.length; i++) out.push({ kind: "ctx", text: a[i] });
  return out;
}

function diffMid(a: string[], b: string[], out: DiffLine[]): void {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j]
        ? dp[(i + 1) * w + j + 1] + 1
        : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "ctx", text: a[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      out.push({ kind: "del", text: a[i] });
      i++;
    } else {
      out.push({ kind: "add", text: b[j] });
      j++;
    }
  }
  while (i < n) {
    out.push({ kind: "del", text: a[i] });
    i++;
  }
  while (j < m) {
    out.push({ kind: "add", text: b[j] });
    j++;
  }
}

/** Group diff lines into hunks: changes within 2*context+1 lines share a hunk, each padded with context. */
export function toUnifiedHunks(lines: DiffLine[], context = 3): DiffLine[][] {
  const changes: number[] = [];
  lines.forEach((l, i) => {
    if (l.kind !== "ctx") changes.push(i);
  });
  const hunks: DiffLine[][] = [];
  let i = 0;
  while (i < changes.length) {
    let j = i;
    while (j + 1 < changes.length && changes[j + 1] - changes[j] <= 2 * context + 1) j++;
    const from = Math.max(0, changes[i] - context);
    const to = Math.min(lines.length, changes[j] + context + 1);
    hunks.push(lines.slice(from, to));
    i = j + 1;
  }
  return hunks;
}
