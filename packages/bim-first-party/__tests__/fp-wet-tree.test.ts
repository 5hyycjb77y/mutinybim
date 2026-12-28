/** @jest-environment node */
import { PACK_READ_POINT, PackSet, WHOLE_MODEL_READ_SCOPE } from "@permitzip/bim-kernel/packs";
import { GEOMETRY_SOLID_PROGRAM_2_FEATURE, canonicalJson, pipeDims, specOfSize, sha256HexOf, PARTS_UNIT_CODES_FEATURE, CONNECTOR_ROLE_FEATURE, withUpgradePolicy, SERVICES_REGISTRY_FEATURE, asElementId, asRevision, commandSchema, DEFAULT_SETTINGS, executeCommand, validateModel, type ModelState, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { FIRST_PARTY_ADDONS, installFirstPartyAddOns } from "../src/index";
import { fpDeviceType } from "@permitzip/bim-library";
import { measure } from "@permitzip/bim-units";

installFirstPartyAddOns();

function applyCommand(model: ModelState, input: unknown) {
  const cmd = commandSchema.parse(input);
  const r = withUpgradePolicy(f => f === GEOMETRY_SOLID_PROGRAM_2_FEATURE || f === SERVICES_REGISTRY_FEATURE || f === CONNECTOR_ROLE_FEATURE || f === PARTS_UNIT_CODES_FEATURE, () => executeCommand(model, cmd));
  if (!r.ok) throw Error(cmd.type + " " + r.error.message);
  return { ...r.model, revision: asRevision(model.revision + 1) };
}

function fixture(levelElevation: number) {
  let model: ModelState = {
    modelId: "fp-tee-qa", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS,
  };
  const apply = (input: unknown) => { model = applyCommand(model,input); };
  const wet = "fire_protection_wet";
  apply({ type: "create_level", levelId: "deck", name: "Deck", elevationMm: levelElevation });
  apply({ type: "route_run", idPrefix: "fp", levelId: "deck", domain: "pipe", elevationMm: 2500,
    system: { id: "s", kind: wet, name: "FP wet" },
    size: { shape: "pipe", nominalMm: 25.4, material: "black_steel", spec: "sch40" },
    points: [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 4000 }] });
  const elbow = model.elements["fp-f1"];
  if (elbow?.kind !== "run_fitting") throw Error("Missing elbow");
  const through = elbow.ports.find(p => p.link?.elementId === "fp-s1")?.id;
  apply({ type: "elbow_to_tee", fittingId: elbow.id, through, idPrefix: "tee" });
  apply({ type: "set_system_design", systemId: "s", design: { pipe: { hazenC: 120, frictionMethod: "hazen_williams" } } });
  for (const [id, run] of [["QA-1", "fp-s1"], ["QA-2", "fp-s2"]] as const) {
    const pipe = model.elements[run];
    if (pipe?.kind !== "run_segment") throw Error("Missing run " + run);
    const { x, y, z } = pipe.end;
    const base: PartTypeDefinition = {
      familyName: "QA", typeName: id, category: "pipe_accessory",
      typeParams: [], typeValues: {}, instanceParams: [], tagFields: ["mark"],
      source: { kind: "builtin", libraryVersion: "test" },
      geometry: [{ kind: "cylinder", center: [0,0,-10], axis: "z", radius: 10, height: 20 }],
      symbol: [{ kind: "circle", center: [0,0], radius: 10 }],
      connectors: [{ id: "inlet", label: "Inlet", domain: "pipe", systemKind: wet,
        position: [0,0,0], direction: id === "QA-1" ? [-1,0,0] : [0,-1,0], shape: "round", diameter: 25.4, flowDirection: "in", role: "load" }],
    };
    apply({ type: "place_part", partId: id, typeId: id + "-type", levelId: "deck", mark: id,
      partType: fpDeviceType(base, "sprinkler", measure("k_factor",5.6,"gpm/psi^0.5"), measure("pressure",7,"psi")), position: { x, y }, offsetMm: z });
    apply({ type: "connect_runs", a: { elementId: run, port: "end" }, b: { elementId: id, port: "inlet" } });
  }
  expect(validateModel(model)).toEqual([]);
  return model;
}

const read = PackSet.create(FIRST_PARTY_ADDONS).rowsByPack(PACK_READ_POINT)
  .flatMap(p => p.rows).find(p => p.id === "fire_protection.hydraulic_schedule");
function pin(m: ModelState) {
  return { modelId:m.modelId, revision:m.revision, snapshotSha256:sha256HexOf(canonicalJson(m)), systemId:"s" };
}
function run(m: ModelState, input: unknown = pin(m)) {
  if (!read) throw Error("Missing native wet-tree read");
  return read.run(m,input,WHOLE_MODEL_READ_SCOPE);
}

test.each([0,1000])("native wet tree at level %s mm", elevation => {
  const m = fixture(elevation);
  const before = canonicalJson(m);
  const result = run(m);
  expect(result).toMatchObject({systemId:"s",receipt:{snapshotSha256:pin(m).snapshotSha256}});
  expect(result).toHaveProperty("rows.length",4);
  expect(result).toHaveProperty("audit.criticalPaths.0.sectionIds",[0,2,3]);
  expect(result).toHaveProperty("audit.junctions.0",expect.objectContaining({
    id:"tee-b-f1",hostId:"fp-s1",stationMm:6000,parent:0,children:[1,2],loss:"tee loss omitted"
  }));
  expect(run(JSON.parse(before))).toEqual(result);
  expect(canonicalJson(m)).toBe(before);
});

test("scope, exact snapshot, receipt and unsupported inputs", () => {
  const m = fixture(1000);
  const pinned = pin(m);
  const edited = JSON.parse(JSON.stringify(m)) as ModelState;
  const type = edited.elements["QA-1-type"];
  if (type?.kind !== "part_type") throw Error("missing type");
  Object.assign(type.definition.typeValues, {fp_min_psi:14});
  expect(run(edited,pinned)).toHaveProperty("refused",expect.stringContaining("STALE_SNAPSHOT"));
  expect(run(edited)).toHaveProperty("audit.criticalPaths.0.sectionIds",[0,1]);
  const result = run(m);
  if (!result || typeof result !== "object" || !("receipt" in result)) throw Error("missing receipt");
  const {receipt,modelId,revision,...solved} = result as Record<string,unknown>;
  const snapshotSha256 = pinned.snapshotSha256;
  const studySha256 = sha256HexOf(canonicalJson(pinned));
  expect(receipt).toEqual({snapshotSha256,studySha256,resultSha256:sha256HexOf(canonicalJson({snapshotSha256,studySha256,solved}))});
  expect({modelId,revision}).toEqual({modelId:m.modelId,revision:m.revision});
  for (const extra of [{supply:{}},{fittings:[]},{pipes:[]},{revision:0},{modelId:"other"}])
    expect(run(m,{...pinned,...extra})).toHaveProperty("refused");
  expect(read?.run(m,pinned,{complete:false,holdsAll:()=>true})).toHaveProperty("refused");
  expect(read?.run(m,pinned,{complete:true,holdsAll:k=>k!=="level"})).toHaveProperty("refused");
});

for (const id of ["QA-1","QA-2"]) {
  test(id + " requires a compatible round inlet", () => {
    const m = fixture(1000);
    for (const [profile,accept] of [
      [{shape:"none",diameter:undefined},false], [{shape:"rect"},false],
      [{values:{"kernel.run_material":"copper"}},false],
      [{values:{"kernel.run_material":"black_steel"}},true],
      ...[undefined,0,-1,NaN,Infinity,40,25.901].map(diameter => [{diameter},false] as const),
      [{diameter:25.4},true],[{diameter:25.899},true]
    ] as const) {
      const edited = JSON.parse(JSON.stringify(m)) as ModelState;
      const type = edited.elements[id+"-type"];
      if (type?.kind !== "part_type") throw Error("missing type");
      Object.assign(type.definition.connectors[0]!,profile);
      if (accept) expect(run(edited)).toHaveProperty("receipt");
      else expect(run(edited)).toHaveProperty("refused");
    }
  });

  test(id + " resolves level-relative geometry and refuses planned or deleted heads", () => {
    const m = fixture(1000);
    const head = m.elements[id];
    const level = m.elements.deck;
    if (head?.kind !== "part" || level?.kind !== "level") throw Error("missing fixture");
    const other = {...level,id:asElementId("other"),elevationMm:2000};
    const onOther = {...head,levelId:other.id};
    for (const change of [{planned:true},{deleted:true},{levelId:other.id},{links:{}},{offsetMm:2501}]) {
      const edited = JSON.parse(JSON.stringify(m)) as ModelState;
      Object.assign(edited.elements,{other});
      Object.assign(edited.elements[id]!,change);
      expect(run(edited)).toHaveProperty("refused");
    }
    const compensated = {...m,elements:{...m.elements,other,[id]:{...onOther,offsetMm:1500}}};
    expect(run(compensated)).toHaveProperty("receipt");
  });
}

test("unsupported host, continuation or detached geometry refuses without repair", () => {
  const m = fixture(0);
  for (const [id,change] of [
    ["tee-b-f1",{host:undefined}],["tee-b-f1",{ports:[]}],["tee-b-f1",{fittingType:"accessory"}],
    ["fp-s2",{links:{}}],["fp-s2",{start:{x:6000,y:80,z:2500}}],
    ["fp-s1",{branches:[]}],["s",{design:{}}],
    ["s",{design:{pipe:{frictionMethod:"hazen_williams",hazenC:500}}}],
    ["s",{design:{pipe:{frictionMethod:"hazen_williams",hazenC:120,fixedLossesPsi:7}}}]
  ] as const) {
    const edited = JSON.parse(JSON.stringify(m)) as ModelState;
    Object.assign(edited.elements[id]!,change);
    const before = canonicalJson(edited);
    expect(run(edited)).toHaveProperty("refused");
    expect(canonicalJson(edited)).toBe(before);
  }
});

test("moving the branch and its port together cannot bypass the host station", () => {
  const m = JSON.parse(JSON.stringify(fixture(0))) as ModelState;
  const tee = m.elements["tee-b-f1"], stub = m.elements["tee-b-s1"];
  if (tee?.kind !== "run_fitting" || stub?.kind !== "run_segment") throw Error("missing tee");
  Object.assign(tee.ports[0]!.position!,{y:50});
  Object.assign(stub.start,{y:50});
  expect(run(m)).toHaveProperty("refused");
});

test("actual sprinkler inlet direction must face the pipe despite preserved reciprocal links", () => {
  for (const id of ["QA-1","QA-2"]) {
    for (const rotationDeg of [0,1,2,2.56,2.57,3,90,180,270,360]) {
      const m = JSON.parse(JSON.stringify(fixture(1000))) as ModelState;
      const head = m.elements[id];
      if (head?.kind !== "part") throw Error("missing head");
      Object.assign(head,{rotationDeg});
      if (rotationDeg <= 2.56 || rotationDeg === 360) {
        expect(run(m)).toHaveProperty("receipt");
      } else {
        expect(run(m)).toHaveProperty("refused",expect.stringContaining("does not face"));
        // Fresh native connector command refuses the same geometry after
        // removing the old reciprocal link. A saved link alone is not proof.
        const link=head.links?.inlet;
        if (!link) throw Error("missing link");
        const pipe=m.elements[link.elementId];
        if (pipe?.kind !== "run_segment") throw Error("missing pipe");
        Object.assign(head,{links:{}});
        Object.assign(pipe,{links:{...pipe.links,end:undefined}});
        const cmd=commandSchema.parse({type:"connect_runs",
          a:{elementId:pipe.id,port:"end"},b:{elementId:head.id,port:"inlet"}});
        const result=withUpgradePolicy(()=>true,()=>executeCommand(m,cmd));
        if (result.ok) throw Error("native wrong-facing connection unexpectedly succeeded");
        expect(result.error.message).toContain("don't face each other");
      }
    }
    const m=JSON.parse(JSON.stringify(fixture(1000))) as ModelState;
    const type=m.elements[id+"-type"];
    if (type?.kind!=="part_type") throw Error("missing type");
    Object.assign(type.definition.connectors[0]!,{direction:[0,0,0]});
    expect(run(m)).toHaveProperty("refused");
  }
});

test("only valid supported hosted tee geometry and listed branch sizes may enter the scenario", () => {
  for (const change of [
    {family:"pipe.valve.ball"}, {family:"unregistered.family"}, {family:undefined},
    {params:{joint:"fictional",takeout_mm:0}},
  ]) {
    const m=JSON.parse(JSON.stringify(fixture(0))) as ModelState;
    const tee=m.elements["tee-b-f1"];
    if (tee?.kind!=="run_fitting") throw Error("missing tee");
    Object.assign(tee,change);
    expect(run(m)).toHaveProperty("refused");
  }
  for (const nominalMm of [6.35,12.7,25.4,25.5,50.8]) {
    const m=JSON.parse(JSON.stringify(fixture(0))) as ModelState;
    const tee=m.elements["tee-b-f1"], stub=m.elements["tee-b-s1"], tail=m.elements["fp-s2"], type=m.elements["QA-2-type"];
    if (tee?.kind!=="run_fitting"||stub?.kind!=="run_segment"||tail?.kind!=="run_segment"||type?.kind!=="part_type")
      throw Error("missing branch");
    for (const size of [tee.ports[0]?.size,stub.size,tail.size]) {
      if (size?.shape!=="pipe") throw Error("missing pipe size");
      Object.assign(size,{nominalMm});
    }
    Object.assign(type.definition.connectors[0]!,{diameter:nominalMm});
    if (nominalMm===12.7 || nominalMm===25.4) expect(run(m)).toHaveProperty("receipt");
    else expect(run(m)).toHaveProperty("refused");
  }
  const m=JSON.parse(JSON.stringify(fixture(0))) as ModelState;
  const tee=m.elements["tee-b-f1"], stub=m.elements["tee-b-s1"], tail=m.elements["fp-s2"],
    head=m.elements["QA-2"], type=m.elements["QA-2-type"];
  if (tee?.kind!=="run_fitting"||stub?.kind!=="run_segment"||tail?.kind!=="run_segment"||
      head?.kind!=="part"||type?.kind!=="part_type") throw Error("missing branch");
  Object.assign(stub.end,{x:6075,y:0});
  Object.assign(tail.start,{x:6075,y:0});
  Object.assign(tail.end,{x:10000,y:0});
  Object.assign(head.position,{x:10000,y:0});
  Object.assign(type.definition.connectors[0]!,{direction:[-1,0,0]});
  Object.assign(tee.ports[0]!,{direction:{x:1,y:0,z:0}});
  expect(run(m)).toHaveProperty("refused",expect.stringContaining("perpendicular"));
});

test("a listed non-pressure drainage bore cannot produce a wet-tree receipt", () => {
  const wet = "fire_protection_wet";
  const nominalMm = 1.5 * 25.4;
  let model: ModelState = { modelId:"fp-straight-pipe-service",revision:asRevision(0),
    elements:{},connections:[],settings:DEFAULT_SETTINGS };
  const author = (input: unknown) => { model = applyCommand(model,input); };
  author({ type:"create_level",levelId:"deck",name:"Deck",elevationMm:1000 });
  author({ type:"route_run",idPrefix:"fp",levelId:"deck",domain:"pipe",elevationMm:2500,
    system:{id:"s",kind:wet,name:"FP wet"},
    size:{shape:"pipe",nominalMm,material:"black_steel",spec:"sch40"},
    points:[{x:0,y:0},{x:3048,y:0}] });
  author({ type:"set_system_design",systemId:"s",design:{pipe:{hazenC:120,frictionMethod:"hazen_williams"}} });
  const pipe = model.elements["fp-s1"];
  if (pipe?.kind !== "run_segment" || pipe.size.shape !== "pipe") throw Error("Missing native run");
  const base: PartTypeDefinition = {
    familyName:"QA",typeName:"Straight service fixture",category:"pipe_accessory",
    typeParams:[],typeValues:{},instanceParams:[],tagFields:["mark"],
    source:{kind:"builtin",libraryVersion:"test"},
    geometry:[{kind:"cylinder",center:[0,0,-10],axis:"z",radius:10,height:20}],
    symbol:[{kind:"circle",center:[0,0],radius:10}],
    connectors:[{id:"inlet",label:"Inlet",domain:"pipe",systemKind:wet,
      position:[0,0,0],direction:[-1,0,0],shape:"round",diameter:nominalMm,flowDirection:"in",role:"load"}],
  };
  author({type:"place_part",partId:"QA",typeId:"QA-type",levelId:"deck",mark:"QA",
    partType:fpDeviceType(base,"sprinkler",measure("k_factor",5.6,"gpm/psi^0.5"),measure("pressure",7,"psi")),
    position:{x:pipe.end.x,y:pipe.end.y},offsetMm:pipe.end.z});
  author({type:"connect_runs",a:{elementId:"fp-s1",port:"end"},b:{elementId:"QA",port:"inlet"}});
  expect(validateModel(model)).toEqual([]);
  expect(run(model)).toHaveProperty("receipt");

  // Reopen a stale material/spec edit while keeping the physically coincident,
  // equal-nominal outlet and all reciprocal native links. The catalogue does
  // have an exact bore, but explicitly identifies it as drainage-only.
  const edited = JSON.parse(JSON.stringify(model)) as ModelState;
  const r = edited.elements["fp-s1"];
  if (r?.kind !== "run_segment") throw Error("Missing reopened run");
  const drainage = {shape:"pipe",nominalMm,material:"pvc",spec:"dwv_sch40"} as const;
  expect(pipeDims(drainage).listed).toBe(true);
  const product = specOfSize(drainage);
  expect(product?.services).toEqual(["drainage"]);
  Object.assign(r,{size:drainage});
  const snapshot = canonicalJson(edited);
  expect(run(edited)).toEqual({refused:expect.stringContaining("not listed for water service")});
  expect(canonicalJson(edited)).toBe(snapshot);
  expect(run(model)).toHaveProperty("receipt");
});
