# Carule Empirical Benchmark Results

> **Generated:** 2026-12-17T11:54:37.771Z  
> **Protocol:** 1 discarded warmup pass + 3 alternating Sequential vs. Concurrent trials across 4 live endpoints (`example.com`, `iana.org`, `httpbin.org`, `en.wikipedia.org`).

## Aggregate Summary

| Mode | Mean (ms) | Min (ms) | Max (ms) | Std Dev (ms) |
| :--- | :---: | :---: | :---: | :---: |
| **Sequential ($T_{\text{seq}}$)** | 590 | 577 | 605 | 12 |
| **Concurrent ($T_{\text{conc}}$)** | 317 | 308 | 324 | 7 |
| **Mean Speedup ($T_{\text{seq}} / T_{\text{conc}}$)** | **1.86×** | — | — | — |

## Per-Trial Breakdown

| Trial | $T_{\text{seq}}$ (ms) | $T_{\text{conc}}$ (ms) | Speedup | Seq Success | Conc Success |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | 587 | 308 | 1.91× | 4/4 | 4/4 |
| 2 | 605 | 318 | 1.9× | 4/4 | 4/4 |
| 3 | 577 | 324 | 1.78× | 4/4 | 4/4 |
