import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { HandPointer } from '../src/hand-pointer.js';

function fixture() {
  const joints = {};
  for (const name of ['wrist', 'index-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal', 'index-finger-tip', 'thumb-tip']) {
    joints[name] = new Group();
  }
  joints.wrist.position.set(0, 1, 0);
  joints['index-finger-phalanx-proximal'].position.set(-.03, 1, -.08);
  joints['pinky-finger-phalanx-proximal'].position.set(.03, 1, -.08);
  const ray = new Group();
  ray.rotation.x = -Math.PI / 4;
  const pointer = new HandPointer();
  pointer.trackOrigin({ joints });
  return { pointer, joints, ray };
}

test('curling fingers and changing the native ray with a stationary wrist leaves beam and aim steady', () => {
  const { pointer, joints, ray } = fixture();
  const origin = pointer.origin.clone();
  const point = pointer.aim(joints.wrist, ray, .8).clone();
  assert.ok(origin.x < -.03);
  assert.ok(Math.abs(point.z - (origin.z - .2)) < 1e-6);
  for (const [name, joint] of Object.entries(joints)) {
    if (name !== 'wrist') joint.position.set(.5, .85, -.25);
  }
  ray.rotation.set(-.5, .4, 0);
  pointer.trackOrigin({ joints });
  assert.deepEqual(pointer.origin, origin);
  assert.deepEqual(pointer.aim(joints.wrist, ray, .8), point);

  // Tiny wrist tracking noise also stays within the original hover target.
  joints.wrist.position.x += .002;
  joints.wrist.rotation.y += .01;
  pointer.trackOrigin({ joints });
  assert.deepEqual(pointer.aim(joints.wrist, ray, .8), point);
});

test('intentional hand motion updates aim, and opening the pinch keeps the last drag cell', () => {
  const { pointer, joints, ray } = fixture();
  const point = pointer.aim(joints.wrist, ray, .8).clone();
  joints.wrist.position.x += .1;
  pointer.trackOrigin({ joints });
  assert.ok(Math.abs(pointer.aim(joints.wrist, ray, .8).x - point.x - .1) < 1e-6);
  const dragEnd = point.clone();
  dragEnd.z += .1;
  pointer.remember(joints.wrist, dragEnd, .8);
  ray.rotation.x = -.65;
  assert.deepEqual(pointer.aim(joints.wrist, ray, .8), dragEnd);
  joints.wrist.rotation.x -= .1;
  pointer.trackOrigin({ joints });
  assert.ok(pointer.aim(joints.wrist, ray, .8).distanceTo(dragEnd) > .05);
});

test('missing ray clears a stale hit and reacquisition works even at a stationary wrist', () => {
  const { pointer, joints, ray } = fixture();
  assert.ok(pointer.aim(joints.wrist, ray, .8));
  ray.visible = false;
  assert.equal(pointer.aim(joints.wrist, ray, .8), null);
  ray.visible = true;
  ray.rotation.x = .4;
  assert.equal(pointer.aim(joints.wrist, ray, .8), null);
  joints.wrist.visible = false;
  assert.equal(pointer.trackOrigin({ joints }), false);
});
