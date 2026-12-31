/** @jest-environment node */
/** Odd, broken and hostile DIGGS files. All data is made up. A file that says two things, or nothing where something is expected, must not become a log in silence. */
import { diggsBoringLog, GEOTECH_COMMAND, readDiggs, type DiggsHole, type DiggsLogOptions, type DiggsRead } from "../src";
import { diggsFile, LAYER, LAYERS, READING, type DiggsParts } from "./fixtures/diggs";
import { Site } from "./fixtures/site";

function open(text: string): DiggsRead {
  const done = readDiggs(text, "made-up.xml");
  if (!done.ok) throw new Error(done.refused);
  return done;
}
/** The made-up file with one passage changed. Fails when the passage isn't there, so no test is empty. */
function swap(text: string, from: string | RegExp, to: string): string {
  const out = text.replace(from, () => to);
  if (out === text) throw new Error(`nothing replaced: ${String(from)}`);
  return out;
}
const read = (parts: DiggsParts = {}) => open(diggsFile(parts));
const first = (d: DiggsRead): DiggsHole => d.holes[0]!;
const lineOf = (text: string, words: string) => text.slice(0, text.indexOf(words)).split("\n").length;
const said = (d: DiggsRead, o?: DiggsLogOptions): string => {
  const made = diggsBoringLog(first(d), o);
  return [...d.notes.map((n) => n.message), ...(made.ok ? [] : made.problems)].join("\n");
};
const isOk = (d: DiggsRead, o?: DiggsLogOptions) => diggsBoringLog(first(d), o).ok;
const SRS = 'srsDimension="3" srsName="urn:diggs:def:crs:DIGGS:0.1:4326_5702" uomLabels="dega dega ftUS" axisLabels="latitude longitude height"';
const REF = /<referencePoint>.*?<\/referencePoint>/;
const CENTRE = /<centerLine>.*?<\/centerLine>/;
const point = (h: number, srs = SRS) => `<referencePoint><PointLocation><gml:pos ${srs}>10.5 20.25 ${h}</gml:pos></PointLocation></referencePoint>`;

const make = (d: DiggsRead, o?: DiggsLogOptions) => diggsBoringLog(first(d), o);
const why = (d: DiggsRead, o?: DiggsLogOptions): readonly string[] => { const m = make(d, o); return m.ok ? [] : m.problems; };
/** Everything the reader tells a person: notes, what it passed over, and why there is no log. */
const told = (d: DiggsRead, o?: DiggsLogOptions) => [...d.notes.map((n) => n.message), ...d.notRead.map((n) => n.element), ...why(d, o)].join("\n");
/** A log that is called good, with nothing said beyond what the untouched file already says. */
const silent = (d: DiggsRead) => make(d).ok && told(d) === told(read());

const reading = (inside: string) => `<postStrikeReading><WaterStrikeReading>${inside}<dateTime>2026-03-02</dateTime></WaterStrikeReading></postStrikeReading>`;
const status = (words: string) => diggsFile({ water: reading(`<status>${words}</status>`) });
/** Why the file's one hole gives no log. Empty when it gives one. */
const stopped = (text: string): string => {
  const done = readDiggs(text, "made-up.xml");
  if (!done.ok) return done.refused;
  const hole = done.holes[0];
  if (!hole) return "no hole";
  const log = diggsBoringLog(hole);
  return log.ok ? "" : log.problems.join("\n");
};
const CENTRE_END = "</gml:posList></LinearExtent></centerLine>";

describe("a file that could be read wrongly", () => {
  it("doesn't read a depth labelled in metres as feet", () => {
    const d = open(swap(diggsFile(), 'srsName="#lsr-1" srsDimension="1">9\n  20<', 'srsName="#lsr-1" srsDimension="1" uomLabels="m">9\n  20<'));
    const wrong = first(d).layers.some((l) => l.top === 9 && l.bottom === 20) && !/\bm\b|label/i.test(said(d));
    expect(wrong).toBe(false);
  });

  it("doesn't pass a collar in silence when one unit label stands for every axis and disagrees with the EPSG code", () => {
    const text = diggsFile().replaceAll('uomLabels="dega dega ftUS"', 'uomLabels="m"').replaceAll("4326_5702", "26917_6360");
    const d = open(text);
    // EPSG 6360 is ftUS, the label says m. The two-labels case is refused as a conflict, so this one can't pass in silence.
    expect({ unit: first(d).collar?.unit, noted: /labelled|label|"m"/.test(said(d)) }).not.toEqual({ unit: "ftUS", noted: false });
  });

  it("refuses a total depth that overflows", () => {
    const d = read({ depth: '<totalMeasuredDepth uom="ft">1e400</totalMeasuredDepth>' });
    expect(isOk(d)).toBe(false);
    expect(first(d).totalDepth?.value).not.toBe(Infinity);
  });

  it("refuses an elevation that overflows, in words", () => {
    const d = read({ position: "10.5 20.25 1e999", centreLine: "10.5 20.25 1e999 10.5 20.25 670" });
    expect(isOk(d)).toBe(false);
  });

  it("says so when a hole has two collars", () => {
    const d = open(swap(diggsFile(), REF, point(700.5) + point(712)));
    expect(said(d)).toMatch(/2 .*(position|collar|point)|712/i);
  });

  it("says so when the centre line is in another datum than the collar", () => {
    const line = `<centerLine><LinearExtent gml:id="cl-1"><gml:posList ${SRS.replace("5702", "6360")}>10.5 20.25 700.5 10.5 20.25 670</gml:posList></LinearExtent></centerLine>`;
    expect(said(open(swap(diggsFile(), CENTRE, line)))).toMatch(/NAVD88|datum/);
  });

  it("takes a collar in feet and a centre line in metres as one height when they are", () => {
    const line = `<centerLine><LinearExtent gml:id="cl-1"><gml:posList ${SRS.replace("5702", "7968").replace("ftUS", "m")}>10.5 20.25 300 10.5 20.25 290</gml:posList></LinearExtent></centerLine>`;
    const text = swap(swap(diggsFile({ depth: '<totalMeasuredDepth uom="ft">32.81</totalMeasuredDepth>' }), CENTRE, line), REF, point(984.25));
    // 984.25 ftUS is exactly 300 m.
    expect(said(open(text))).not.toMatch(/starts at 300, but its collar is at 984\.25/);
  });

  it("says so when the centre line is in a different place from the collar", () => {
    const d = read({ position: "10.5 20.25 700.5", centreLine: "44.1 -93.2 700.5 44.1 -93.2 670" });
    expect(said(d)).toMatch(/centre line/);
  });

  it("refuses a centre line that runs up, whatever a person says of it", () => {
    const d = read({ centreLine: "10.5 20.25 700.5 10.5 20.25 731" });
    expect(isOk(d, { vertical: true })).toBe(false);
  });

  it("doesn't pass a sloped centre line written as one pos for each point", () => {
    const line = `<centerLine><LinearExtent gml:id="cl-1"><gml:pos ${SRS}>10.5 20.25 700.5</gml:pos><gml:pos ${SRS}>10.6 20.35 680</gml:pos></LinearExtent></centerLine>`;
    const d = open(swap(diggsFile(), CENTRE, line));
    expect({ shape: first(d).shape, noted: /centre line/.test(said(d)), ok: isOk(d, { vertical: true }) }).not.toEqual({ shape: "unknown", noted: false, ok: true });
  });

  it("doesn't call a rounding of three ten-thousandths of a foot a slope", () => {
    const srs = 'srsDimension="3" srsName="urn:def:crs:DIGGS:0.1:3734_6360"';
    const line = `<centerLine><LinearExtent gml:id="cl-1"><gml:posList ${srs}>1500.25 2500.1234 700.5 1500.25 2500.123 550.5</gml:posList></LinearExtent></centerLine>`;
    const text = swap(swap(diggsFile({ depth: '<totalMeasuredDepth uom="ft">150</totalMeasuredDepth>' }), CENTRE, line), REF, `<referencePoint><PointLocation><gml:pos ${srs}>1500.25 2500.1234 700.5</gml:pos></PointLocation></referencePoint>`);
    expect(isOk(open(text), { vertical: true })).toBe(true);
  });

  it("takes a collar a person gives in place of a wrong one in the file", () => {
    const d = read({ position: "10.5 20.25 70.05" });
    expect(isOk(d)).toBe(false);
    expect(isOk(d, { collar: { elevation: 700.5, unit: "ftUS", datum: "NGVD29" } })).toBe(true);
  });

  it("won't make a log without a layer whose depth it couldn't read", () => {
    const layers = LAYERS.replace(/>9\n  20</, ">9,0\n  20,0<");
    const d = read({ layers });
    expect(first(d).layers).toHaveLength(2);
    expect(isOk(d)).toBe(false);
  });

  it("won't make a log with no layers when a scale's name lacks its #", () => {
    const d = read({ layers: LAYERS.replaceAll('srsName="#lsr-1"', 'srsName="lsr-1"') });
    expect(first(d).layers.length === 0 && isOk(d)).toBe(false);
  });

  it("reads or notes a layer's second stretch", () => {
    const twice = LAYER(0, 9, "Loose silty sand", "SM").replace("</location>", '</location><location><LinearExtent><gml:posList srsName="#lsr-1" srsDimension="1">20 30.5</gml:posList></LinearExtent></location>');
    const d = read({ layers: `${twice}${LAYER(9, 20, "Stiff clay")}` });
    expect(first(d).layers.length === 3 || /2 |location|20/.test(said(d))).toBe(true);
  });

  it("keeps a soil class given in classificationCode", () => {
    const layers = LAYERS.replace('<classificationSymbol codeSpace="USCS">SM</classificationSymbol>', "<classificationCode>SM</classificationCode>");
    const d = read({ layers });
    const kept = JSON.stringify(first(d).layers).includes('"SM"');
    const told = d.notRead.some((n) => /classificationCode/.test(n.element)) || /SM|class/.test(said(d));
    expect(kept || told).toBe(true);
  });

  it("doesn't say a layer has no description when the file gives details that aren't read", () => {
    const words = "<classificationCode/><lithDescription/><color><Color><colorName>brown</colorName></Color></color><constituent><Constituent><codeValue>silt and clay</codeValue></Constituent></constituent><fieldProperties><FieldProperties><consistency>hard</consistency></FieldProperties></fieldProperties>";
    const d = read({ layers: LAYERS.replace("<lithDescription>Weathered shale</lithDescription>", words) });
    expect(first(d).layers.at(-1)?.description).not.toBe("No description in the file");
  });

  it("notes a sample that names no known sampling activity", () => {
    const after = '<sample><Sample gml:id="sample-2"><gml:name>SS-2</gml:name><samplingActivityRef xlink:href="#act-gone"/></Sample></sample>';
    const text = diggsFile({ after });
    const d = open(text);
    expect(d.notes).toContainEqual({ line: lineOf(text, '<Sample gml:id="sample-2"'), message: expect.any(String) });
  });

  it("reads a sample taken at one depth", () => {
    const text = swap(diggsFile(), /<samplingLocation>.*?<\/samplingLocation>/, '<samplingLocation><PointLocation srsName="#lsr-1" srsDimension="1"><gml:pos>4.5</gml:pos></PointLocation></samplingLocation>');
    const d = open(text);
    expect(said(d)).not.toMatch(/has no depth that can be read/);
    expect(first(d).samples).toMatchObject([{ id: "SS-1", top: 4.5 }]);
  });

  it("keeps the words of a dry reading", () => {
    const water = "<initialWaterStrikeReading><WaterStrikeReading><status>Dry at completion</status><dateTime>2026-03-02</dateTime></WaterStrikeReading></initialWaterStrikeReading>";
    const d = read({ water });
    expect(JSON.stringify(first(d).water) + said(d)).toMatch(/Dry at completion/);
  });

  it("doesn't merge two sets of layers that share an id", () => {
    const after = `<observation><LithologySystem gml:id="lith-1"><samplingFeatureRef xlink:href="#hole-1"/>${LAYER(20, 30.5, "Another logger's shale")}</LithologySystem></observation>`;
    const text = diggsFile({ after, layers: `${LAYER(0, 9, "Sand")}${LAYER(9, 20, "Clay")}` });
    const done = readDiggs(text);
    const merged = done.ok && first(done).layers.length === 3 && isOk(done, { system: "lith-1" }) && !/lith-1/.test(said(done));
    expect(merged).toBe(false);
  });

  it("says so when a hole has two centre lines", () => {
    const other = `<centerLine><LinearExtent gml:id="cl-2"><gml:posList ${SRS}>10.5 20.25 700.5 10.9 20.25 680</gml:posList></LinearExtent></centerLine><linearReferencing>`;
    expect(said(open(swap(diggsFile(), "<linearReferencing>", other)))).toMatch(/centre line/);
  });

  it("says so when one reading gives two water depths", () => {
    const more = '</waterLocation><waterLocation><PointLocation><gml:pos srsName="#lsr-1" srsDimension="1">11.25</gml:pos></PointLocation></waterLocation>';
    const d = read({ water: READING(6, "2026-03-02", "At time of drilling").replace("</waterLocation>", more) });
    expect(first(d).water.some((w) => w.depth === 11.25) || /water/i.test(said(d))).toBe(true);
  });

  it("says so when the depth scale starts somewhere other than the collar", () => {
    const text = swap(diggsFile(), '<glr:linearElement xlink:href="#cl-1"/>', '<glr:linearElement xlink:href="#cl-1"><glr:LinearElement><glr:startValue uom="ft">5</glr:startValue></glr:LinearElement></glr:linearElement>');
    const d = open(text);
    expect(/start/i.test(said(d)) || d.notRead.some((n) => /startValue|LinearElement/i.test(n.element))).toBe(true);
  });

  it("takes a plunge of 90 degrees down as vertical", () => {
    const text = swap(diggsFile({ inHole: '<plunge uom="dega">-90</plunge>' }), /<gml:posList srsDimension="3".*?<\/gml:posList>/, "");
    expect(said(open(text))).not.toMatch(/doesn't show that it is vertical/);
  });

  it("refuses an entity named like a built-in property", () => {
    const done = readDiggs(swap(diggsFile(), "Loose silty sand", "Loose &constructor; sand"));
    const got = done.ok ? first(done).layers[0]?.description : "refused";
    expect(got).toBe("refused");
  });

  it("gives the line of a bad entity inside a long description", () => {
    const text = swap(diggsFile(), "Loose silty sand", "Loose\nsilty\nsand &nbsp; with\ngravel");
    const done = readDiggs(text);
    expect(done).toMatchObject({ ok: false, refused: expect.stringContaining(`(line ${lineOf(text, "&nbsp;")})`) });
  });

  it("lists 75,000 skipped elements without slowing to a crawl", () => {
    const text = diggsFile({ after: "<measurement/>\n".repeat(75_000) });
    const began = Date.now();
    const d = open(text);
    expect(d.notRead.find((n) => n.element === "Diggs/measurement")?.lines).toHaveLength(75_000);
    expect(Date.now() - began).toBeLessThan(10_000);
  }, 300_000);

  it("isn't held up by one long run of digits", () => {
    const text = diggsFile({ depth: `<totalMeasuredDepth uom="ft">${"1".repeat(120_000)}x</totalMeasuredDepth>` });
    const began = Date.now();
    readDiggs(text);
    expect(Date.now() - began).toBeLessThan(10_000);
  }, 300_000);
});

describe("files that are odd but sound, or plainly wrong", () => {
  const good = () => diggsBoringLog(first(read()));

  it("reads the same through CRLF, a byte order mark, comments and CDATA, with the same lines", () => {
    const text = diggsFile();
    expect(open(`\uFEFF${text.replaceAll("\n", "\r\n")}`)).toEqual(open(text));
    const odd = swap(swap(text, "30.50<", "<!-- 99 -->30<!-- x -->.50<"), "Weathered shale", "<![CDATA[Weathered shale]]>");
    expect(diggsBoringLog(first(open(odd)))).toEqual(good());
  });
  it("reads the same whatever prefixes the file uses", () => {
    expect(diggsBoringLog(first(open(diggsFile().replaceAll("gml:", "g:").replaceAll("glr:", "")))) ).toEqual(good());
  });
  it("refuses numbers that aren't: 6,5 and NaN and a negative total", () => {
    for (const bad of ["6,5", "NaN", "-30.5", "0x1E", "30.5 ft"]) expect(isOk(read({ depth: `<totalMeasuredDepth uom="ft">${bad}</totalMeasuredDepth>` }))).toBe(false);
  });
  it("won't make a log with a water reading that is lost, on another scale, or above the ground", () => {
    expect(isOk(read({ water: READING(6, "2026-03-02", "x").replace("#lsr-1", "#lsr-2") }))).toBe(false);
    expect(isOk(read({ water: READING(-1, "2026-03-02", "x") }))).toBe(false);
    expect(isOk(read({ water: READING(6, "03/02/2026", "x") }))).toBe(false);
  });
  it("says so when the label and the EPSG code disagree on the collar's unit", () => {
    const d = open(diggsFile().replaceAll("ftUS", "m"));
    expect(first(d).collar?.unit).toBeNull();
    expect(isOk(d)).toBe(false);
  });
  it("converts a total depth in metres to the depths' feet", () => {
    const made = diggsBoringLog(first(read({ depth: '<totalMeasuredDepth uom="m">12.192</totalMeasuredDepth>' })));
    if (!made.ok) throw new Error(made.problems.join());
    expect(made.log.totalDepth).toBeCloseTo(40, 9);
  });
  it("refuses a relative scale, an unknown depth unit, and a scale on another line", () => {
    expect(isOk(open(swap(diggsFile(), "<glr:type>absolute", "<glr:type>relative")))).toBe(false);
    expect(isOk(read({ units: "in" }))).toBe(false);
    expect(isOk(open(swap(diggsFile(), 'xlink:href="#cl-1"', 'xlink:href="#cl-2"')))).toBe(false);
  });
  it("reads a straight centre line with three points, and refuses one that bends", () => {
    expect(isOk(read({ centreLine: "10.5 20.25 700.5 10.5 20.25 690 10.5 20.25 670" }))).toBe(true);
    expect(isOk(read({ centreLine: "10.5 20.25 700.5 10.5 20.25 690 10.7 20.25 670" }), { vertical: true })).toBe(false);
  });
  it("isn't upset by a hole called __proto__", () => {
    const d = open(diggsFile().replaceAll("hole-1", "__proto__"));
    expect(first(d)).toMatchObject({ id: "__proto__", layers: { length: 3 }, samples: { length: 1 } });
  });
  it("leaves out a layer of this hole measured down another hole's scale", () => {
    const d = read({ layers: `${LAYER(0, 9, "Sand")}${LAYER(9, 20, "Clay", "", "lsr-9")}` });
    expect(first(d).layers).toHaveLength(1);
    expect(said(d)).toMatch(/#lsr-9/);
  });
  it("refuses elements nested too deep, and a file of too many", () => {
    expect(readDiggs(diggsFile({ after: "<a>".repeat(5_000) + "</a>".repeat(5_000) })).ok).toBe(false);
    expect(readDiggs(diggsFile({ after: "<a/>".repeat(200_001) })).ok).toBe(false);
  });
});

describe("a file with something missing or unread", () => {
  it("a layer given by a link, not in place, must be noted or stop the log", () => {
    const d = read({ layers: `${LAYER(0, 9, "Sand")}<lithologyObservation xlink:href="#lo-2"/>${LAYER(20, 30.5, "Shale")}` });
    expect(silent(d)).toBe(false);
  });
  it("a water reading given by a link must be noted or stop the log", () => {
    const d = read({ water: '<postStrikeReading xlink:href="#wsr-2"/>' });
    expect(silent(d)).toBe(false);
  });
  it("a whole set of layers given by a link must be noted or stop the log", () => {
    const d = open(swap(diggsFile(), /<observation>[^]*?<\/observation>/, '<observation xlink:href="#lith-1"/>'));
    expect(silent(d)).toBe(false);
  });
  it("a second stretch inside one location must be read or noted", () => {
    const two = LAYER(0, 9, "Sand").replace("</LinearExtent></location>", '</LinearExtent><LinearExtent><gml:posList srsName="#lsr-1" srsDimension="1">20 30.5</gml:posList></LinearExtent></location>');
    const d = read({ layers: `${two}${LAYER(9, 20, "Clay")}` });
    expect(silent(d) && first(d).layers.length === 2).toBe(false);
  });
  it("a collar labelled in a length that isn't read must not take the EPSG code's unit in silence", () => {
    const text = diggsFile().replaceAll('uomLabels="dega dega ftUS"', 'uomLabels="feet"').replaceAll("4326_5702", "26917_5703");
    const d = open(text);
    expect({ unit: first(d).collar?.unit, noted: /feet/.test(told(d)) }).not.toEqual({ unit: "m", noted: false });
  });
  it("a reading with no depth, 'not dry' or in 'dry weather', must not become a hole with no water", () => {
    const water = (status: string) => first(read({ water: `<postStrikeReading><WaterStrikeReading><status>${status}</status><dateTime>2026-03-02</dateTime></WaterStrikeReading></postStrikeReading>` })).water;
    expect([water("Not dry, level not measured"), water("After 24 hours, dry weather")]).toEqual([[], []]);
  });
  it("the stated uncertainty of the collar must be listed as not read", () => {
    const d = open(swap(diggsFile(), "</gml:pos></PointLocation></referencePoint>", '</gml:pos><uncertainty uom="ft">5</uncertainty></PointLocation></referencePoint>'));
    expect(told(d)).toMatch(/uncertainty/);
  });
  it("a remark at 30.5 ft in a 30.5 m hole is not at the hole's end, so it may be a layer with an end missing", () => {
    const d = read({ depth: '<totalMeasuredDepth uom="m">30.5</totalMeasuredDepth>', layers: `${LAYER(0, 9, "Sand")}${LAYER(30.5, 30.5, "Till").replace("30.5\n  30.5", "30.5")}` });
    expect(first(d).lostLayers).toHaveLength(1);
  });
  it("must not print 'No description in the file' on a layer whose description stands beside its lithology", () => {
    const d = read({ layers: LAYERS.replace("<primaryLithology><Lithology><lithDescription>Weathered shale</lithDescription></Lithology></primaryLithology>", "<gml:description>Weathered shale</gml:description>") });
    expect(first(d).layers.at(-1)?.description).not.toBe("No description in the file");
  });
  it("layers whose reference to the hole lacks its # must not leave a good log with no layers", () => {
    const d = open(swap(diggsFile(), /(<LithologySystem gml:id="lith-1"><samplingFeatureRef xlink:href=")#/, '<LithologySystem gml:id="lith-1"><samplingFeatureRef xlink:href="'));
    expect(first(d).layers.length === 0 && make(d).ok).toBe(false);
  });
});

describe("good files that must not be refused", () => {
  it("a scale that states it starts at 0 is a scale from the collar", () => {
    const d = open(swap(diggsFile(), '<glr:linearElement xlink:href="#cl-1"/>', '<glr:linearElement xlink:href="#cl-1"><glr:LinearElement><glr:startValue uom="ft">0</glr:startValue></glr:LinearElement></glr:linearElement>'));
    expect(why(d)).toEqual([]);
  });
  it("a rounding in the third decimal on a small site grid in feet is not a slope", () => {
    const srs = 'srsDimension="3" srsName="urn:diggs:def:crs:DIGGS:0.1:0_6360" uomLabels="ftUS ftUS ftUS" axisLabels="easting northing height"';
    let text = diggsFile({ position: "120.25 80.1234 700.5", centreLine: "120.25 80.1234 700.5 120.25 80.123 670" });
    text = text.replaceAll(/srsDimension="3" srsName="[^"]*" uomLabels="[^"]*" axisLabels="[^"]*"/g, srs);
    expect(why(open(text), { vertical: true })).toEqual([]);
  });
  it("a remark at the end of the hole is one whatever unit the total depth is in", () => {
    const end = LAYER(30.5, 30.5, "End of boring").replace("30.5\n  30.5", "30.5");
    expect(why(read({ depth: '<totalMeasuredDepth uom="m">9.2964</totalMeasuredDepth>', layers: `${LAYERS}${end}` }))).toEqual([]);
  });
  it("a log it calls good can be placed: a long class name", () => {
    const long = "Poorly graded sand with silt, gravel, cobbles and boulders (fill)";
    const m = make(read({ layers: LAYERS.replace(">SM<", `>${long}<`) }));
    const placed = m.ok ? new Site().try({ type: GEOTECH_COMMAND.placeBoring, id: "b1", levelId: "L1", position: { x: 0, y: 0 }, log: m.log }) : null;
    // Either the reader says what stops it, or it can be placed.
    expect(m.ok && placed && !placed.ok ? placed.message : "").toBe("");
  });
  it("a remark written as a stretch from 5 to 5 is a remark", () => {
    expect(why(read({ layers: `${LAYERS}${LAYER(5, 5, "Rig chatter")}` }))).toEqual([]);
  });
});

describe("a message", () => {
  it("quotes only the start of something very long", () => {
    const long = "damp ".repeat(100_000);
    const water = `<postStrikeReading><WaterStrikeReading><status>${long}</status></WaterStrikeReading></postStrikeReading>`;
    const d = read({ water, layers: `${LAYERS}${LAYER(5, 5, long)}${LAYER(20, 40, long)}` });
    expect(why(d)).toEqual(expect.arrayContaining([expect.stringMatching(/water reading on line \d+/)]));
    expect(Math.max(...told(d).split("\n").map((line) => line.length))).toBeLessThan(1_000);
    expect(stopped(`<${"D".repeat(5_000)}/>`).length).toBeLessThan(1_000);
  });
});

describe("empty holders, dry holes and declared counts", () => {
  it("still reads the unchanged file", () => {
    expect(stopped(diggsFile())).toBe("");
    const d = open(diggsFile());
    expect(d.holes[0]).toMatchObject({ shape: "vertical", collar: { elevation: 700.5, unit: "ftUS", datum: "NGVD29" } });
    expect(d.holes[0]?.layers).toHaveLength(3);
    expect(d.holes[0]?.water.map((w) => w.depth)).toEqual([6, 7.5]);
  });

  it.each([
    ["an empty layer holder", diggsFile({ layers: `${LAYER(0, 9, "Sand")}<lithologyObservation/>${LAYER(20, 30.5, "Shale")}` }), /lithologyObservation on line \d+ is empty/],
    ["an empty reading holder", diggsFile({ water: "<postStrikeReading/>" }), /postStrikeReading on line \d+ is empty/],
    ["an empty strike holder", swap(diggsFile(), "<waterStrike>", "<waterStrike/><waterStrike>"), /waterStrike on line \d+ is empty/],
    ["a strike with no reading", diggsFile({ water: "" }), /WaterStrike on line \d+ holds no reading/],
    ["a second, empty place for one layer", diggsFile({ layers: `${LAYER(0, 9, "Sand").replace("</location>", "</location><location/>")}${LAYER(20, 30.5, "Shale")}` }), /has no depth/],
  ])("stops at %s", (_what, text, why) => {
    expect(stopped(text)).toMatch(why);
  });

  it("notes a set of layers that holds none", () => {
    expect(open(diggsFile({ layers: "" })).notes.map((n) => n.message)).toContain("The set of layers lith-1 for X-1 holds no layers.");
  });

  it("lists what sits beside the part it reads in one holder", () => {
    const d = open(diggsFile({ layers: `${LAYER(0, 9, "Sand").replace("<lithologyObservation>", "<lithologyObservation><Other/>")}${LAYER(9, 30.5, "Clay")}` }));
    expect(d.notRead.map((n) => n.element)).toContain("lithologyObservation/Other");
  });

  it.each([
    "Dry at first but groundwater observed later, level unknown", "Dry at 6 ft", "Dry until casing removal", "Dry on completion, wet after 24 hours", "No water at 6, seen at 9",
    "Dry after drilling; damp", "Dry?", "Probably dry", "No water level measured", "No water reading taken", "Dry at time of drilling and flooded", "Not dry",
  ])("doesn't take %p as no water", (words) => {
    expect(stopped(status(words))).toMatch(/water reading on line \d+/);
    expect(open(status(words)).holes[0]?.water).toEqual([]);
  });

  it.each([
    "Dry", "dry.", "Dry hole", "Hole dry", "Borehole was dry at completion", "Dry at completion", "Dry at time of drilling", "Dry after 24 hours", "Dry during drilling and after 24 hrs",
    "Dry 24 h after completion", "No water", "No water seen", "No groundwater encountered during drilling", "No ground water observed upon completion", "Dry on 2026-03-02", "Dry (after casing removal)",
  ])("takes %p as no water", (words) => {
    expect(stopped(status(words))).toBe("");
    expect(open(status(words)).holes[0]?.water).toMatchObject([{ depth: null, method: words }]);
  });

  it.each(["Dry", "Dry at completion", "Hole dry", "No water seen", "No groundwater encountered"])("refuses %p beside a measured depth", (words) => {
    expect(stopped(diggsFile({ water: READING(6, "2026-03-02", words) }))).toMatch(/speaks of a dry hole but also gives a place for the water/);
  });
  it.each(["Not dry on completion", "After 24 hours, dry weather"])("keeps a depth measured with %p", (words) => {
    expect(stopped(diggsFile({ water: READING(6, "2026-03-02", words) }))).toBe("");
  });

  it("chooses neither a posList nor a pos when a place has both", () => {
    const both = swap(diggsFile(), CENTRE_END, "</gml:posList><gml:pos>10.5 20.25 700.5</gml:pos><gml:pos>11 21 670</gml:pos></LinearExtent></centerLine>");
    expect(stopped(both)).toMatch(/doesn't show that it is vertical/);
    expect(open(both).notes.map((n) => n.message).join()).toMatch(/written both as a posList and as a pos/);
    const water = READING(6, "2026-03-02", "At time of drilling").replace("</gml:pos>", '</gml:pos><gml:posList srsName="#lsr-1">9</gml:posList>');
    expect(stopped(diggsFile({ water }))).toMatch(/both as a posList and as a pos/);
  });

  it("refuses an id used twice when anything refers to it, whatever carries it", () => {
    const line = '<centerLine><LinearExtent gml:id="cl-1"><gml:posList srsDimension="3">10.5 20.25 700.5 11 21 688.25</gml:posList></LinearExtent></centerLine>';
    expect(stopped(swap(diggsFile(), "<gml:name>C-1</gml:name>", `<gml:name>C-1</gml:name>${line}`))).toMatch(/the id cl-1 is used on lines/);
    expect(stopped(swap(diggsFile(), 'gml:id="cone-1"', 'gml:id="hole-1"'))).toMatch(/the id hole-1 is used on lines/);
    expect(stopped(swap(diggsFile(), 'gml:id="cone-1"', 'gml:id="lsr-1"'))).toMatch(/the id lsr-1 is used on lines/);
  });
  it("reads on when an id used twice is one that nothing refers to", () => {
    expect(stopped(swap(diggsFile(), 'gml:id="cone-1"', 'gml:id="sample-1"'))).toBe("");
  });

  it("holds a place to the dimension it declares, on itself or on what holds it", () => {
    expect(stopped(diggsFile().replaceAll('srsDimension="1"', 'srsDimension="2"'))).toMatch(/declared as 2-dimensional, not 1/);
    const onHolder = swap(diggsFile(), '<LinearExtent gml:id="cl-1"><gml:posList srsDimension="3"', '<LinearExtent gml:id="cl-1" srsDimension="2"><gml:posList');
    expect(stopped(onHolder)).toMatch(/doesn't show that it is vertical/);
    expect(stopped(swap(diggsFile(), '<gml:pos srsDimension="3"', '<gml:pos srsDimension="2"'))).toMatch(/no collar elevation that can be read/);
    expect(stopped(diggsFile().replaceAll(/ srsDimension="\d"/g, ""))).toBe("");
  });
  it("holds a list to the count of points it declares", () => {
    const counted = (n: string) => swap(diggsFile(), '<LinearExtent gml:id="cl-1"><gml:posList', `<LinearExtent gml:id="cl-1"><gml:posList count="${n}"`);
    expect(stopped(counted("2"))).toBe("");
    expect(stopped(counted("3"))).toMatch(/doesn't show that it is vertical/);
  });
});
