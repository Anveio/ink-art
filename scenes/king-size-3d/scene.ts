// The King Size boardroom as one scene value, and the camera that frames panel 1. Browser-safe:
// the live preview imports this file too.
import type { Camera } from '../../src/scene/camera.ts';
import { type Node, group, move } from '../../src/scene/scene.ts';
import { EFFECTS } from './effects.ts';
import { mags } from './mags.ts';
import { boardroom } from './room.ts';

export const PANEL: [number, number, number, number] = [8, 8, 190, 88];
export const CAMERA: Camera = { pos: [-6, 134, 236], target: [-6, 130, 0], fov: 30, rect: PANEL };

export function scene(effect?: string): Node {
  let m = mags({ yaw: -14, headYaw: 12, headPitch: 3 });
  if (effect) m = EFFECTS[effect](m);
  return group('king-size', boardroom(), move([28, 0, 0], m));
}
