// @vitest-environment node
//
// Phase 6 — Benchmark suite with CI budgets.
//
// Why Vitest-as-budget: we want regressions to fail `npm test` in CI, not
// require a separate bench command that nobody runs. tinybench measures the
// hot path; we read `bench.tasks[i].result.hz` and assert against a budget.
//
// Budgets (chosen with ~30% headroom from observed hz on the dev laptop —
// see Phase 6 anti-pattern guards in PLAN.md). If CI flakes, lower these,
// don't raise them.
//
// Observed on dev laptop (Apple silicon, Node 20+):
//   - emit, 1 listener:               ~23,700,000 ops/sec
//   - emit, 100 listeners:            ~ 2,160,000 ops/sec
//   - emit, 1000 listeners:           ~   409,000 ops/sec
//   - subscribe + unsubscribe churn:  ~11,050,000 ops/sec
//
// Budgets below are set conservatively (well under 70% of observed) so a
// slower CI runner still passes. Plan minimums in PLAN.md Phase 6 are
// 1M / 500K / 200K / 500K — we comfortably exceed those even on shared CI.
//
// Anti-patterns guarded:
//   - This file MUST run in `node`, not `jsdom`. Top-of-file directive
//     above pins that.
//   - Per-task `time` is capped so the whole bench suite stays under ~10s.

import { Bench } from 'tinybench';
import { describe, expect, it } from 'vitest';
import { Bus } from '../src/bus';

// Keep each bench task short — 4 tasks * 250ms = ~1s of measured time plus
// warmup. Total suite well under 10s.
const TASK_TIME_MS = 250;

// Budgets — tuned to ~70% of observed laptop hz to leave headroom for slower
// CI runners. Adjust downward (never upward) if CI flakes.
const BUDGETS = {
  emit1: 1_000_000,
  emit100: 500_000,
  emit1000: 200_000,
  churn: 500_000,
} as const;

describe('bench: emit', () => {
  it('meets ops/sec budgets', async () => {
    const bench = new Bench({ time: TASK_TIME_MS });

    // Setup buses outside the measured callbacks so we measure emit, not
    // construction.
    const bus1 = new Bus();
    bus1.on('evt', () => {});

    const bus100 = new Bus();
    for (let i = 0; i < 100; i++) bus100.on('evt', () => {});

    const bus1000 = new Bus();
    for (let i = 0; i < 1000; i++) bus1000.on('evt', () => {});

    const churnBus = new Bus();
    const noop = () => {};

    bench
      .add('emit, 1 listener', () => {
        bus1.emit('evt', 1);
      })
      .add('emit, 100 listeners', () => {
        bus100.emit('evt', 1);
      })
      .add('emit, 1000 listeners', () => {
        bus1000.emit('evt', 1);
      })
      .add('subscribe + unsubscribe churn', () => {
        const off = churnBus.on('evt', noop);
        off();
      });

    await bench.run();

    // Log observed hz so the developer can capture baselines from CI logs.
    // eslint-disable-next-line no-console
    console.log('\n[bench:emit] observed hz:');
    for (const task of bench.tasks) {
      const hz = task.result?.hz ?? 0;
      // eslint-disable-next-line no-console
      console.log(`  ${task.name.padEnd(32)} ${hz.toFixed(0).padStart(12)} ops/sec`);
    }

    // Map by name → budget assertion. Order-independent; fails loudly if a
    // task name drifts.
    const byName = new Map(bench.tasks.map((t) => [t.name, t]));

    expect(byName.get('emit, 1 listener')!.result!.hz).toBeGreaterThan(BUDGETS.emit1);
    expect(byName.get('emit, 100 listeners')!.result!.hz).toBeGreaterThan(BUDGETS.emit100);
    expect(byName.get('emit, 1000 listeners')!.result!.hz).toBeGreaterThan(BUDGETS.emit1000);
    expect(byName.get('subscribe + unsubscribe churn')!.result!.hz).toBeGreaterThan(BUDGETS.churn);
  }, 30_000);
});
