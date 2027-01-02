# The pump swap bay

One small made-up service bay. Swap its pump with one edit, and each discipline
reads its own answer again from the same model.

| Pump A | Pump B, too big on purpose |
| --- | --- |
| ![Pump A fits the door, has room for service and a big enough breaker](pump-a.png) | ![Pump B won't fit the door, has no room for service and overloads its breaker](pump-b.png) |

Both pictures are the example's own saved 3D view, from the same camera. The two
near walls are hidden so you can see in. The notes are part of the view. Their
headings and colors follow what the checks found. Under them, the weight,
horsepower, amps and breaker are read from the model. The sizes come from the
made-up pump cards, not from measuring, and the picture says so. The room at the
seal is simple arithmetic.

`Pump access` and `Door approach` cover the clear spaces declared right beside the
pump and the door. They don't check a route in or out of the room.

## Run it

```bash
npm run example -- service-bay-swap
```

It reports every answer with pump A and with pump B. It also tries a pump whose
connections have moved, which must be refused, and goes back to pump A. Set
`pump` to `A` or `B` to choose which one stays.

## What changes, and what must not

| | |
| --- | --- |
| Input | One made-up bay, 6096 x 4267 mm, with a 1000 mm door. Pump A: 900 x 500 mm, 400 lb, 5 hp. Pump B: 1500 x 1100 mm, 1100 lb, 25 hp. |
| Changes | The pump's type, in one edit. |
| Stays fixed | The pump's place and mark, both pipe connections, every pipe, the breaker, the walls and the door. |
| Must fail | A pump B with each connection moved 100 mm. The swap is refused. |
| Must stay unknown | Any answer whose check was refused, came back in part or didn't run on everything. A linked model nobody read leaves access, the door and the way out not known, unless the model itself shows something in the way. A rule the project turned off does the same for access and the door. The loads are not known unless the footings carry the weight of the pump, the source and the coil, within 1 lb. The five answers the run lists as not known stay that way. |
| Must not matter | Errors elsewhere in the model. 24 unrelated clashes leave every answer the same. |

[The test](../../../packages/bim-script/__tests__/service-bay-swap.test.ts) runs the
swap, the refused pump, the turned-off rules, the unread model, a load path that leaves
the pump out and the busy model. It compares the whole model before and after, with its
connections and settings: the swap changes the pump's type and nothing else, the refused
swap changes nothing, and pump A puts everything back.

## Which pump number answers which question?

| Question | Read this |
| --- | --- |
| What would it draw at its rating? | The Rated card gives input watts at the stated flow and head. |
| What sizes the wire? | The motor circuit check uses horsepower and supply details. |
| What does the pump ask for? | The sample nameplate gives minimum circuit amps and maximum breaker amps. |
| What is the panel demand? | Use the panel calculation with the connected loads and demand rules. |
| How much heat stays in the bay? | This example puts all motor loss in the bay. Count it only once in a room allowance. |

Both pump sizes and efficiencies are made up. The supply water is 140 °F. Pump
efficiency is 70% for both. Motor efficiency is 89.5% for A and 93.6% for B.
The pump loss goes to water. Hydraulic work stays separate from both losses.
The 150 gpm loop has no calculated head. Even A's matching flow leaves its
actual draw unknown. B's 400 gpm rating gives no operating point on this loop.

The pump solver requires a pipe. The example accepts its short stand-in only
when flow and both calculated and design head match the rating exactly.
It reports no pipe checks. The stand-in has no design meaning.

## Add an answer

Write one small function in
[`service-bay-swap.ts`](../../../packages/bim-script/examples/service-bay-swap.ts),
beside `pumpAccess` and `breaker`, and name it in `ANSWERS`.

1. Ask one question, and answer it with one call MutinyBIM already has.
2. Read the pump from the model, not from the pump table, so the swap can change
   the answer. Ask only about the bay, and read the whole answer: the clash
   report lists 20 findings at a time, so `clashes` asks by id and reads every
   page.
3. Return a status and a short sentence:
   - `clear` or `finding`, when the call gives a verdict.
   - `reading`, for a number with no verdict.
   - `not known`, always with the reason. A check that didn't run is not a pass.
4. Look for the call's own ways of saying it has no full answer: `refused`, an
   `issues` list, a partial status, a not-checked list, or an empty value. Pass
   each one to `verdict` as a gap. It gives `clear` only with no gaps, and a
   finding says what wasn't checked too.
5. Name the call, and say in `limits` what it leaves out.
6. Add its two statuses to
   [the test](../../../packages/bim-script/__tests__/service-bay-swap.test.ts).
   An answer that can be `clear` needs a case where it is a `finding`. Beside each
   one, add a case where it is `not known`.
7. Run `npm run docs` and `npx jest packages/bim-script/__tests__/service-bay-swap.test.ts`.

```ts
function weight(bay: Bay): Answer {
  const lb = pumpValue(bay, "weight");
  return {
    question: "What does the pump weigh?", status: "reading", says: `${lb} lb in use.`, numbers: { lb },
    call: "ctx.model.find", limits: "The pump alone, without its pipes.",
  };
}
```

Replace a "not known" when a call can answer it. If one day a question needs a new
solver, a new store or a score, it belongs somewhere else. Don't change the bay to
make a finding appear.

## Hand checks

[`cases.py`](cases.py) works three results by hand and uses no MutinyBIM code. Run
`python3 cases.py`.

| Check | By hand | MutinyBIM |
| --- | --- | --- |
| 700 lb more, shared to footings A1, B1, A2 and B2 | 172.2, 166.9, 183.3 and 177.6 lb | 172, 167, 183 and 177 lb |
| Seal access past the wall, after the 1/2 in. the report allows | 2.77 in. | 2 3/4 in. |
| A at 150 gpm and 70 ft | 3,107.5 W | 3,103.1 W |
| B at 400 gpm and 150 ft | 16,979.2 W | 16,955.1 W |

The SI check uses water at 983.2 kg/m³. The solver uses specific gravity and
a rounded horsepower conversion. Both readings agree within 0.2%.

The picture shows the same shortfall without the 1/2 in.: pump B's seal needs
1200 mm and has 1117 mm, which is 83 mm short.

The pump cards and the motor circuit answer give different breakers. The cards
(35 A and 175 A) are made-up nameplates. The motor circuit answer (45 A and
200 A) is the most the code allows for a bare motor of that size.

The same AI agents wrote the example and the hand checks. They catch slips, not a
shared misunderstanding. Compare the pump figures with a real pump's data sheet
before you use this on a real room.

## What it leaves out

The bay is not a design. Price and carbon are made-up inputs on the pump cards, not
answers. The pump is a plain box.
