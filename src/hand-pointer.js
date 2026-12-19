import { Quaternion, Vector3 } from 'three';

// The XR runtime supplies a comfortable far-pointer direction. Sample it when
// the whole hand moves, since some runtimes also shift it during finger curls.
export class HandPointer {
  constructor() {
    this.origin = new Vector3();
    this.wristOffset = null;
    this.samplePosition = new Vector3();
    this.sampleRotation = new Quaternion();
    this.sampled = false;
    this.point = null;
    this.surfaceY = null;
  }

  trackOrigin(hand) {
    const wrist = hand.joints.wrist;
    if (!wrist?.visible) return false;
    if (!this.wristOffset) {
      // At the thumb side of the index knuckle. Calibrate once, then carry
      // this point rigidly with the wrist even when either finger bends.
      const index = hand.joints['index-finger-phalanx-proximal'];
      const pinky = hand.joints['pinky-finger-phalanx-proximal'];
      if (!index?.visible || !pinky?.visible) return false;
      const knuckle = index.getWorldPosition(new Vector3());
      const acrossPalm = knuckle.clone().sub(pinky.getWorldPosition(new Vector3()));
      this.wristOffset = wrist.worldToLocal(knuckle.addScaledVector(acrossPalm, .25));
    }
    wrist.localToWorld(this.origin.copy(this.wristOffset));
    return true;
  }

  remember(wrist, point, surfaceY) {
    wrist.getWorldPosition(this.samplePosition);
    wrist.getWorldQuaternion(this.sampleRotation);
    this.surfaceY = surfaceY;
    this.sampled = true;
    this.point = point?.clone() ?? null;
    return this.point;
  }

  aim(wrist, targetRay, surfaceY) {
    if (!targetRay.visible) {
      this.sampled = false;
      this.point = null;
      return null;
    }
    if (this.sampled && this.surfaceY === surfaceY &&
        wrist.getWorldPosition(new Vector3()).distanceTo(this.samplePosition) < .005 &&
        wrist.getWorldQuaternion(new Quaternion()).angleTo(this.sampleRotation) < Math.PI / 120) {
      return this.point;
    }
    targetRay.updateWorldMatrix(true, false);
    const direction = new Vector3(0, 0, -1).transformDirection(targetRay.matrixWorld);
    const distance = (surfaceY - this.origin.y) / direction.y;
    const hit = Math.abs(direction.y) > .02 && distance >= 0 && distance <= 5
      ? this.origin.clone().addScaledVector(direction, distance)
      : null;
    return this.remember(wrist, hit, surfaceY);
  }
}
