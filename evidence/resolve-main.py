from pathlib import Path
import re
import subprocess

paths = subprocess.check_output(["git", "diff", "--name-only", "--diff-filter=U"], text=True).splitlines()
conflict = re.compile(r"^<<<<<<< HEAD\n(.*?)^=======\n(.*?)^>>>>>>> [^\n]+\n", re.M | re.S)

def read_hunks(path):
    data = Path(path).read_text()
    matches = list(conflict.finditer(data))
    return data, [m.groups() for m in matches]

def write(path, data, hunks):
    choices = iter(hunks)
    data = conflict.sub(lambda _: next(choices), data)
    assert next(choices, None) is None
    Path(path).write_text(data)

path = "packages/bim-kernel/src/commands/site.ts"
data, h = read_hunks(path)
assert len(h) == 8
location_case = h[6][1].replace(
    '          surveyPoint: before.surveyPoint,\n',
    '          surveyPoint: before.surveyPoint,\n          ...(before.crs !== undefined ? { crs: before.crs } : {}),\n',
)
assert location_case != h[6][1]
final = (
    h[7][0].split('    if (authored.length')[0]
    + h[7][1].replace(
        '          : command.type === "set_site_location"',
        '          : command.type === "set_site_crs"\n            ? "Nothing would change: the site coordinate reference system is already that"\n            : command.type === "set_site_location"',
    ).replace(
        'designConditions: _d, ...restSite',
        'designConditions: _d, crs: _crs, ...restSite',
    ).replace(
        '      ...restSite,\n',
        '      ...restSite,\n      ...(next.crs !== undefined ? { crs: next.crs } : {}),\n',
    )
)
write(path, data, [
    h[0][0] + h[0][1], h[1][0] + h[1][1], h[2][0] + "\n" + h[2][1],
    h[3][0] + "  }),\n  z.object({\n" + h[3][1], h[4][0], h[5][0],
    h[6][0] + "        break;\n      }\n" + location_case, final,
])

path = "packages/bim-kernel/src/site.ts"
data, h = read_hunks(path)
assert len(h) == 3
write(path, data, [
    h[0][0] + "}\n\n" + h[0][1],
    h[1][0] + h[1][1],
    h[2][1].replace('"workingAngleDeg" |', '"workingAngleDeg" | "crs" |'),
])

path = "packages/bim-lint/__tests__/c6x-lint-order.test.ts"
data, h = read_hunks(path)
assert len(h) == 2
write(path, data, [
    h[0][1].replace('!ADDED_ENVELOPE.includes(r.id),', '!ADDED_ENVELOPE.includes(r.id) &&\n          r.id !== OPEN_RUN_END,'),
    h[1][1].replace('!ADDED_ENVELOPE.includes(id)', '!ADDED_ENVELOPE.includes(id) && id !== OPEN_RUN_END'),
])

for path in ["packages/bim-script/src/kit-building.ts", "packages/bim-script/src/slice.ts"]:
    data, h = read_hunks(path)
    write(path, data, [a + b for a, b in h])

path = "packages/bim-sync/src/protocol-version.ts"
data, h = read_hunks(path)
assert len(h) == 2 and "SITE_LOCATION_FEATURE," in data
write(path, data, [
    h[0][0] + h[0][1],
    h[1][0].replace("PROTOCOL_FEATURES.siteCrs, PROTOCOL_FEATURES.viewProfile];", "PROTOCOL_FEATURES.siteCrs, PROTOCOL_FEATURES.viewProfile, PROTOCOL_FEATURES.siteLocation];"),
])

code_paths = [path for path in paths if not path.startswith("docs/")]
subprocess.check_call(["git", "add", "--", *code_paths])
