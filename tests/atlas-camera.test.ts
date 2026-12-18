import { expect, test } from "bun:test";
import { cameraChange, type Camera } from "../src/journey/camera.ts";

function project(camera: Camera, { x, y }: { x: number; y: number }) {
  return { x: x * camera.scale + camera.tx, y: y * camera.scale + camera.ty };
}

test("a pointer still hits the same atlas point during a combined pinch and pan", () => {
  const point = { x: 500, y: 307 };
  const cameras = [
    { tx: -70, ty: 14, scale: 0.36 },
    { tx: 240, ty: -810, scale: 2.9 },
    { tx: -3100, ty: 750, scale: 12.75 },
  ];
  for (const from of cameras) {
    for (const to of cameras) {
      const before = project(from, point);
      const after = cameraChange(from, to).inverse(project(to, point));
      expect(after.x).toBeCloseTo(before.x, 8);
      expect(after.y).toBeCloseTo(before.y, 8);
    }
  }
});

test("a transformed world is refreshed before a clipped edge enters the atlas", () => {
  const a = { tx: 0, ty: 0, scale: 1 };
  const covers = (change: Partial<Camera>) => cameraChange(a, { ...a, ...change }).covers(800, 500, 150);
  expect(covers({ tx: 149, ty: -149 })).toBeTrue();
  for (const offset of [-151, 151]) {
    expect(covers({ tx: offset })).toBeFalse();
    expect(covers({ ty: offset })).toBeFalse();
  }
  expect(covers({ tx: 70, ty: 40, scale: 0.8 })).toBeTrue();
  expect(covers({ tx: 50, ty: 20, scale: 0.7 })).toBeFalse();
  expect(covers({ scale: 2.5 })).toBeFalse();
});
