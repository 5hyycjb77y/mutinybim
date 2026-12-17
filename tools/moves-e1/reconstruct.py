"""Independent diagnostic for one pristine stock paving. No repository imports.
Input JSON: {"grid":[4,6,8],"maxLevel":3,"evaluated":N,"keys":[[L,i,j,k],...]}
Keys must be the complete ordered leaf-key projection of a valid stock witness.
A successful return says nothing about the geometry or the candidate by itself.
"""
import json
import math
import sys


def require(ok, message):
    if not ok:
        raise ValueError(message)


def reconstruct(data):
    grid, depth, reported, keys = (data[k] for k in ("grid", "maxLevel", "evaluated", "keys"))
    require(type(grid) is list and 1 <= len(grid) <= 3, "drivers")
    require(all(type(x) is int and x > 0 for x in grid) and math.prod(grid) <= 4096, "grid")
    require(type(depth) is int and 0 <= depth <= 10, "depth")
    require(type(reported) is int and reported > 0 and type(keys) is list and keys, "receipt")
    n, roots = len(grid), math.prod(grid)
    leaves, internal, slots = set(), set(), set()
    volume = 0
    for row in keys:
        require(type(row) is list and len(row) == n + 1 and all(type(x) is int for x in row), "key shape")
        level, *pos = row
        require(0 <= level <= depth and all(0 <= i < g * 2**level for i, g in zip(pos, grid)), "key range")
        key = tuple(row)
        require(key not in leaves, "duplicate leaf")
        leaves.add(key)
        volume += 2**(n * (depth - level))
        for shift in range(1, level + 1):
            internal.add((level - shift, *(i >> shift for i in pos)))
    require(leaves.isdisjoint(internal), "ancestor overlaps a leaf")
    require(volume == roots * 2**(n * depth), "missing coverage")
    visits = len(leaves) + len(internal)
    require(visits == roots + (2**n) * len(internal), "incomplete split")
    require(visits == reported, "solver visit count disagrees")
    bypass = 0
    for level, *pos in leaves | internal:
        for d, i in enumerate(pos):
            if grid[d] * 2**level <= 128:
                slots.add((d, level, i))
            else:
                bypass += 1
    return dict(roots=roots, leaves=len(leaves), splits=len(internal), visits=visits,
                stockCalls=visits*n, misses=len(slots), bypass=bypass,
                hits=visits*n-len(slots)-bypass, candidateCalls=len(slots)+bypass)


if __name__ == "__main__":
    print(json.dumps(reconstruct(json.load(sys.stdin)), sort_keys=True))
