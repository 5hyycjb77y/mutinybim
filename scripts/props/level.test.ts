/** @jest-environment node */
import { decide, empty, level, wall } from "./base";

it("cannot undo a level while a later wall still uses its placement",()=>{
  const a=decide(empty(),[],level);
  if (!a.ok) throw Error(a.error.message);
  const b=decide(a.model,[a.changeset],wall,"b");
  if (!b.ok) throw Error(b.error.message);
  const d=decide(b.model,[a.changeset,b.changeset],{type:"undo",revision:1});
  expect(d.ok).toBe(false);
  if (!d.ok) expect(d.error).toMatchObject({code:"undo_refused",elementIds:["w"]});
});
it("removes a level with its last wall in the same undo",()=>{
  const a=decide(empty(),[],{type:"batch_edits",commands:[level,wall]});
  if (!a.ok) throw Error(a.error.message);
  const d=decide(a.model,[a.changeset],{type:"undo",revision:1});
  expect(d.ok && Object.keys(d.model.elements)).toEqual([]);
});
