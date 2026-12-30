import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { applyEntranceLens, entranceFraming } from '../src/art/world/entrance';
import { makeStudents, promenades, promenadePose } from '../src/art/world/students';
import { makeVerge } from '../src/art/world/verge';
import { readWeather, settings, sunOffset, surfaceNoise } from '../src/art/world/atmosphere';

describe('Outdoor lighting and artwork', () => {
  it.each([[548, 183], [686, 229], [568, 320], [800, 360], [844, 390], [926, 428]])(
    'keeps the raised name in frame and the planters above the controls at %i × %i',
    (width, height) => {
      const view = new T.PerspectiveCamera(70.4, width / height, 0.2, 900);
      view.position.set(1.26, 1.55, 8.45);
      view.rotation.set(0.015, 0, 0, 'YXZ');
      applyEntranceLens(view, view.position.y, height, entranceFraming(1.26, 8.45, 1, view.aspect));
      view.updateMatrixWorld();
      // Front corners of the original raised lettering in G0 coordinates.
      for (const x of [1.24 - 6.73, 1.24 + 6.73]) {
        const sign = new T.Vector3(x, 8.62 + 0.595 / 2, 1.175).project(view);
        expect(Math.abs(sign.x)).toBeLessThan(1);
        expect((1 - sign.y) * height / 2).toBeGreaterThan(8);
      }
      for (const x of [5.55, 8.53]) {
        const base = new T.Vector3(x, 0.13, 1.7).project(view);
        expect((1 + base.y) * height / 2).toBeGreaterThan(56);
      }
    },
  );

  it('preserves the normal laptop projection', () => {
    const view = new T.PerspectiveCamera(70.4, 16 / 9, 0.2, 900);
    applyEntranceLens(view, 1.55, 864, 1);
    expect(view.fov).toBeCloseTo(70.4);
    expect(view.view?.offsetY).toBeCloseTo(-0.163);
  });

  it('eases out of the entrance framing while walking in, turning away or switching to portrait', () => {
    const frame = (z: number, dot = 1, x = 1.26, aspect = 16 / 9) => entranceFraming(x, z, dot, aspect);
    expect(frame(8.45)).toBe(1);
    expect(frame(4.225)).toBeCloseTo(0.5);
    expect(frame(0)).toBe(0);
    expect(frame(-14)).toBe(0);
    expect(frame(8.45, -1)).toBe(0);
    expect(frame(8.45, 1, 7)).toBe(0);
    expect(frame(8.45, 1, 1.26, 390 / 844)).toBe(0);
  });

  it('only accepts supported settings and keeps the sun in front of the shadow camera', () => {
    expect(readWeather('rain')).toBe('rain');
    expect(readWeather('gold')).toBe('gold');
    expect(readWeather('constructor')).toBe('day');
    expect(readWeather(null)).toBe('day');
    for (const key of Object.keys(settings)) {
      const offset = sunOffset(readWeather(key));
      expect(offset.length()).toBeCloseTo(142);
      expect(offset.y).toBeGreaterThan(0);
    }
  });

  it('keeps ground patches stable after returning to the scene', () => {
    const one = surfaceNoise(),
      two = surfaceNoise();
    expect(one.image.data.slice(0, 2048)).toEqual(two.image.data.slice(0, 2048));
    expect(one.wrapS).toBe(T.RepeatWrapping);
    one.dispose();
    two.dispose();
  });

  it('does not add any ground hits or paths through the planting', () => {
    const art = makeVerge();
    art.paths.updateMatrixWorld();
    const ray = new T.Raycaster(new T.Vector3(38.7, 12, -19), new T.Vector3(0, -1, 0));
    expect(ray.intersectObject(art.paths, true)).toHaveLength(0);
    expect(art.paths.children.length).toBe(2);
    art.dispose();
  });

  it('keeps every pedestrian loop continuous through its turns and wrap point', () => {
    for (const route of promenades) {
      const length = 2 * (route[1] - route[2] + Math.PI * route[3]);
      const first = promenadePose(route, 0);
      const last = promenadePose(route, length);
      expect(last.x).toBeCloseTo(first.x);
      expect(last.z).toBeCloseTo(first.z);
      let prev = first;
      for (let distance = 0.15; distance < length + 0.3; distance += 0.15) {
        const next = promenadePose(route, distance);
        if (Math.hypot(next.x - prev.x, next.z - prev.z) > 0.151) throw new Error('Discontinuous route');
        prev = next;
      }
    }
  });

  it('moves the walkers and skips them when looking away without raycasting per frame', () => {
    let samples = 0;
    const people = makeStudents(() => {
      samples++;
      return 0.176;
    });
    const count = samples;
    const view = new T.PerspectiveCamera(74, 16 / 9, 0.2, 900);
    view.position.set(33.2, 1.55, 8.45);
    view.updateMatrixWorld();
    expect(people.update(0, view)).toBeGreaterThan(0);
    const matrix = (people.group.children[0] as T.InstancedMesh).instanceMatrix;
    const z = matrix.array[14];
    people.update(0.65, view);
    expect(matrix.array[14]).not.toBeCloseTo(z);
    view.rotateY(Math.PI);
    view.updateMatrixWorld();
    expect(people.update(1, view)).toBe(0);
    expect(samples).toBe(count);
    people.dispose();
  });
});
