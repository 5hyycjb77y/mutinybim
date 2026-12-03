#!/usr/bin/env python3
"""Build report tables from the archived raw observations or a fresh results directory."""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
from statistics import median


def statistics(values):
    if not values:
        return "0 | — | — | — | —"
    values = sorted(values)
    stats = [values[0], median(values), values[math.ceil(len(values) * 0.95) - 1], values[-1]]
    return f"{len(values)} | " + " | ".join(f"{number:.3f}" for number in stats)


def failure_type(row):
    if row.get("operator_note"):
        return "observer setup, stopped by operator"
    if "runner_error" in row:
        return "runner"
    if any("is not a function" in line and ("observer." in line or "require(...).value" in line)
           for failure in row.get("failures", []) for line in failure["detail"]):
        return "observer setup"
    return None


def run_id(row):
    return f"{row['series']}/{row['iteration']:02d}-{row['mode']}"


def processes(row):
    for observation in row["observations"]:
        if observation["type"] == "process":
            yield observation


def tables(rows):
    by_group = defaultdict(list)
    invalid = []
    totals = Counter()
    for row in rows:
        totals[(row['series'], row['mode'], row['exit'])] += 1
        problem = failure_type(row)
        if problem:
            invalid.append((row, problem))
            continue
        series = row['series']
        if series.endswith('-replacement'):
            series = series.removesuffix('-replacement').removesuffix('-paired').removesuffix('-relative')
        by_group[(series, row['mode'])].append(row)

    print("| Series | Mode | Exit | Attempts |\n|---|---|---:|---:|")
    for (series, mode, code), count in sorted(totals.items()):
        print(f"| {series} | {mode} | {code} | {count} |")
    if invalid:
        print("\n| Excluded attempt | Cause |\n|---|---|")
        for row, problem in invalid:
            print(f"| {run_id(row)} | {problem} |")

    print("\n| Series | Mode | Target assertion | Pass / observed | Missing cases | n (timings) | Min | Median | p95 | Max |")
    print("|---|---|---|---:|---:|---:|---:|---:|---:|---:|")
    for (series, mode), group in sorted(by_group.items()):
        cases = defaultdict(list)
        timings = defaultdict(list)
        for row in group:
            for case in row.get("cases", []):
                if case["file"].endswith("/e12-perf.test.ts") and row["scope"] != "e12":
                    continue
                cases[case['test']].append(case['status'])
            for item in row['observations']:
                if item['type'] == 'timing':
                    timings[item['metric']].append(item['ms'])
        for case, statuses in sorted(cases.items()):
            values = {}
            if case.startswith('a 500-word note'):
                values = {'note_ms': timings['note_ms']}
            elif case.startswith('evaluates a 20-room'):
                values = {metric: timings[metric] for metric in ('patch_ms', 'cavity_ms')}
            elif case.startswith('answers within 4 / 8 ms'):
                values = {'e12_forced_ms': timings['e12_forced_ms']}
            passed = statuses.count('passed')
            observed = passed + statuses.count('failed')
            for metric, samples in (values or {'': []}).items():
                suffix = f' ({metric})' if metric else ''
                print(f"| {series} | {mode} | {case}{suffix} | {passed}/{observed} | {len(group) - observed} | {statistics(samples)} |")

    print("\n| Series | Mode | Process case | Limit | n | Min | Median | p95 | Max | Final Z with PPID 1 | Final ENOENT |")
    print("|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|")
    for (series, mode), group in sorted(by_group.items()):
        waits = defaultdict(list)
        last_states = defaultdict(Counter)
        for row in group:
            for proc in processes(row):
                test = proc['name'].removeprefix('agent processes stop with the runner ')
                for event in proc['events']:
                    if event['kind'] == 'wait':
                        waits[(test, event['limit_ms'])].append(event['elapsed_ms'])
                    if event.get('signal_zero') == 'afterEach snapshot':
                        last_states[test]['zombie'] += event.get('state') == 'Z' and event.get('ppid') == 1
                        last_states[test]['gone'] += event.get('proc_error') == 'ENOENT'
        for (case, limit), values in sorted(waits.items()):
            if limit == 10000:
                state = last_states[case]
                print(f"| {series} | {mode} | {case} | {limit} | {statistics(values)} | {state['zombie']} | {state['gone']} |")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    parser.add_argument('--archive', type=Path)
    args = parser.parse_args()
    files = sorted(args.input.glob('*/ledger.ndjson')) if args.input.is_dir() else [args.input]
    rows = []
    for file in files:
        for line in file.read_text().splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            if args.input.is_dir():
                tag = f"{row['iteration']:02d}-{row['mode']}"
                note = file.parent / tag / 'stopped-reason.txt'
                if note.exists():
                    row['operator_note'] = note.read_text().splitlines()
            rows.append(row)
    rows.sort(key=lambda row: row['started_utc'])
    if args.archive:
        args.archive.write_text(''.join(json.dumps(row, separators=(',', ':')) + '\n' for row in rows))
    tables(rows)


if __name__ == '__main__':
    main()
