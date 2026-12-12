// @mutinybim-bare-kernel: the stage receives records and generated leaf primitives, without a save path.
import * as THREE from "three";
import { bookcaseAnchor, mountLeafStudy } from "../bookcase-stage";
import { mm, optionAv2 } from "../bookcases";

const room = {
  w: { kind: "wall", start: { x: 0, y: 0 }, end: { x: 0, y: 4000 }, thickness: 100 },
  o: { kind: "opening", mark: "LIV", hostId: "w", position: { x: 0, y: 2000 } },
  f: { kind: "slab", values: { mark: "FF-LIVING-DINING" }, placement: { offsetMm: 120 }, thickness: 90 },
};
it("uses the native opening, wall face and finished floor without mutating them", () => {
  const before = JSON.stringify(room);
  expect(bookcaseAnchor(room)).toEqual({ x: 50, y: 2000, floor: 120 });
  expect(bookcaseAnchor({ ...room, o: undefined })).toBeUndefined();
  expect(bookcaseAnchor({ ...room, o2: room.o })).toBeUndefined();
  expect(bookcaseAnchor({ ...room, w: { ...room.w, end: { x: 100, y: 4000 } } })).toBeUndefined();
  expect(bookcaseAnchor({ ...room, f: undefined })).toBeUndefined();
  expect(JSON.stringify(room)).toBe(before);
});

it("moves one A2 leaf at a time from parked, never accumulates, and disposes only its helper", () => {
  const scene = new THREE.Scene(), original = new THREE.Group(), invalidate = jest.fn(), frame = jest.fn();
  scene.add(original);
  const layout = optionAv2({ openingWidth: 52 });
  const study = mountLeafStudy({ scene, frame, invalidate, anchor: bookcaseAnchor(room)! }, layout);
  const group = scene.children[1];
  expect(group.userData.nonPickable).toBe(true);
  const [tv, book] = group.children, home = tv.position.clone(), parked = book.position.clone();
  expect(home.z).toBeCloseTo(-mm(layout.tvParked) / 1000);
  expect(tv.children.length).toBeGreaterThan(20);
  const dispose = jest.spyOn((tv.children[0] as THREE.Mesh).geometry, "dispose");
  study.pose("tv", 500);
  study.pose("tv", 500);
  expect(tv.position.z).toBeCloseTo(home.z - 0.5);
  expect(book.position).toEqual(parked);
  study.pose("book", -300);
  expect(tv.position).toEqual(home);
  expect(book.position.z).toBeCloseTo(parked.z + 0.3);
  expect(invalidate).toHaveBeenCalled();
  expect(frame).toHaveBeenCalledTimes(1);
  study.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(scene.children).toEqual([original]);
});
