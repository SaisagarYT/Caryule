import fs from 'node:fs';
import path from 'node:path';
import { fetchAndExtractPage } from './services/browserBridge.mjs';

const trialsArg = process.argv.find((a) => a.startsWith('--trials='));
const TRIALS = Math.max(1, Number(trialsArg?.split('=')[1] || 3));

const BENCHMARK_TASKS = [
  { name: 'Example Domain', url: 'https://example.com' },
  { name: 'IANA Reserved', url: 'https://www.iana.org/domains/reserved' },
  { name: 'HTTPBin HTML', url: 'https://httpbin.org/html' },
  { name: 'Wikipedia Web Browser', url: 'https://en.wikipedia.org/wiki/Web_browser' },
];

async function runSequential(tasks) {
  const start = Date.now();
  const results = [];
  for (const task of tasks) {
    try {
      const res = await fetchAndExtractPage(task.url);
      results.push({ name: task.name, ok: res.ok, chars: res.charCount, ms: res.elapsedMs });
    } catch (err) {
      results.push({ name: task.name, ok: false, chars: 0, ms: 0, error: err.message });
    }
  }
  return { totalMs: Date.now() - start, results };
}

async function runConcurrent(tasks) {
  const start = Date.now();
  const results = await Promise.all(
    tasks.map(async (task) => {
      try {
        const res = await fetchAndExtractPage(task.url);
        return { name: task.name, ok: res.ok, chars: res.charCount, ms: res.elapsedMs };
      } catch (err) {
        return { name: task.name, ok: false, chars: 0, ms: 0, error: err.message };
      }
    })
  );
  return { totalMs: Date.now() - start, results };
}

function stats(values) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return {
    mean: Math.round(mean),
    min,
    max,
    stdDev: Math.round(Math.sqrt(variance)),
  };
}

console.log(`Caryule Multi-Trial Benchmark (Warmup + ${TRIALS} trials across ${BENCHMARK_TASKS.length} live targets)...\n`);

// 1. Warmup pass so cold DNS/TLS handshakes do not skew Trial 1
await runConcurrent(BENCHMARK_TASKS);

const trialRows = [];
for (let i = 1; i <= TRIALS; i++) {
  const seq = await runSequential(BENCHMARK_TASKS);
  const conc = await runConcurrent(BENCHMARK_TASKS);
  const seqOk = seq.results.filter((r) => r.ok).length;
  const concOk = conc.results.filter((r) => r.ok).length;
  const speedup = conc.totalMs > 0 ? Number((seq.totalMs / conc.totalMs).toFixed(2)) : 0;

  trialRows.push({
    trial: i,
    seqMs: seq.totalMs,
    concMs: conc.totalMs,
    speedup,
    seqOk: `${seqOk}/${BENCHMARK_TASKS.length}`,
    concOk: `${concOk}/${BENCHMARK_TASKS.length}`,
  });
}

const seqStats = stats(trialRows.map((r) => r.seqMs));
const concStats = stats(trialRows.map((r) => r.concMs));
const meanSpeedup = Number((seqStats.mean / Math.max(1, concStats.mean)).toFixed(2));

console.table(trialRows);
console.log(`Sequential Mean: ${seqStats.mean} ms (min=${seqStats.min}, max=${seqStats.max}, sd=${seqStats.stdDev})`);
console.log(`Concurrent Mean: ${concStats.mean} ms (min=${concStats.min}, max=${concStats.max}, sd=${concStats.stdDev})`);
console.log(`Mean Speedup (T_seq / T_conc): ${meanSpeedup}x`);

const reportMd = `# Caryule Empirical Benchmark Results

> **Generated:** ${new Date().toISOString()}  
> **Protocol:** 1 discarded warmup pass + ${TRIALS} alternating Sequential vs. Concurrent trials across ${BENCHMARK_TASKS.length} live endpoints (\`example.com\`, \`iana.org\`, \`httpbin.org\`, \`en.wikipedia.org\`).

## Aggregate Summary

| Mode | Mean (ms) | Min (ms) | Max (ms) | Std Dev (ms) |
| :--- | :---: | :---: | :---: | :---: |
| **Sequential ($T_{\\text{seq}}$)** | ${seqStats.mean} | ${seqStats.min} | ${seqStats.max} | ${seqStats.stdDev} |
| **Concurrent ($T_{\\text{conc}}$)** | ${concStats.mean} | ${concStats.min} | ${concStats.max} | ${concStats.stdDev} |
| **Mean Speedup ($T_{\\text{seq}} / T_{\\text{conc}}$)** | **${meanSpeedup}×** | — | — | — |

## Per-Trial Breakdown

| Trial | $T_{\\text{seq}}$ (ms) | $T_{\\text{conc}}$ (ms) | Speedup | Seq Success | Conc Success |
| :---: | :---: | :---: | :---: | :---: | :---: |
${trialRows.map((r) => `| ${r.trial} | ${r.seqMs} | ${r.concMs} | ${r.speedup}× | ${r.seqOk} | ${r.concOk} |`).join('\n')}
`;

const outPath = path.resolve(process.cwd(), 'docs', 'BENCHMARK_RESULTS.md');
fs.writeFileSync(outPath, reportMd, 'utf8');
console.log(`\nSaved benchmark report to ${outPath}`);
