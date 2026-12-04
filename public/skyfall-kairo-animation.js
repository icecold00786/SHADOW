/*
 * SKYFALL KAIRO ANIMATION
 * Independent skeletal controller foundation.
 * Existing gameplay and animation files remain untouched.
 */

export class SkyfallKairoAnimation {
  constructor(THREE, options = {}) {
    if (!THREE?.Quaternion || !THREE?.Vector3) {
      throw new Error("Game THREE instance required");
    }

    this.THREE = THREE;
    this.expectedBoneCount = options.expectedBoneCount ?? 65;
    this.blendSpeed = options.blendSpeed ?? 10;
    this.bones = new Map();
    this.restPose = new Map();
    this.poseLayers = new Map();
    this.transitionPose = new Map();
    this.state = "idle";
    this.previousState = "idle";
    this.stateBlend = 1;
    this.elapsed = 0;
    this.gaitPhase = 0;
    this.movementSpeed = 0;
    this.movementIntensity = 0;
    this.bound = false;
    this.skeleton = null;
    this.human = null;
    this._axis = new THREE.Vector3();
    this._delta = new THREE.Quaternion();
    this._target = new THREE.Quaternion();
    this.installLocomotion();
  }

  bind(human) {
    if (!human?.traverse) {
      throw new Error("KAIRO GLTF human required");
    }

    let primary = null;

    human.traverse(object => {
      if (
        !primary &&
        object.isSkinnedMesh &&
        object.skeleton?.bones?.length === this.expectedBoneCount
      ) {
        primary = object.skeleton;
      }
    });

    if (!primary) {
      const sizes = [];
      human.traverse(object => {
        if (object.isSkinnedMesh && object.skeleton) {
          sizes.push(object.skeleton.bones.length);
        }
      });
      throw new Error(
        "65-bone primary skeleton not found. Skin sizes: " + sizes.join(", ")
      );
    }

    this.human = human;
    this.skeleton = primary;
    this.bones.clear();
    this.restPose.clear();

    for (const bone of primary.bones) {
      if (!bone?.name) continue;

      this.bones.set(bone.name, bone);
      this.restPose.set(bone.name, {
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
        scale: bone.scale.clone()
      });
    }

    if (this.bones.size !== this.expectedBoneCount) {
      throw new Error(
        "Bone count mismatch: " + this.bones.size +
        " / " + this.expectedBoneCount
      );
    }

    this.bound = true;
    this.resetPose();
    return this.getReport();
  }

  registerPose(name, updateFunction) {
    if (!name || typeof updateFunction !== "function") {
      throw new TypeError("Pose name and update function required");
    }
    this.poseLayers.set(name, updateFunction);
    return this;
  }

  setState(nextState) {
    const allowed = [
      "idle", "walk", "run", "jump", "fall", "land",
      "aim", "fire", "reload", "crouch", "death", "recover",
      "wave", "salute", "cheer", "dance"
    ];

    if (!allowed.includes(nextState)) {
      throw new Error("Unknown animation state: " + nextState);
    }

    if (nextState === this.state) return;

    // Snapshot the currently displayed pose before changing state.
    this.transitionPose.clear();

    if (this.bound) {
      for (const [name, bone] of this.bones) {
        this.transitionPose.set(name, {
          position: bone.position.clone(),
          quaternion: bone.quaternion.clone(),
          scale: bone.scale.clone()
        });
      }
    }

    this.previousState = this.state;
    this.state = nextState;
    this.stateBlend = 0;
  }

  resetPose() {
    if (!this.bound) return;

    for (const [name, bone] of this.bones) {
      const rest = this.restPose.get(name);
      bone.position.copy(rest.position);
      bone.quaternion.copy(rest.quaternion);
      bone.scale.copy(rest.scale);
    }
  }

  rotateBone(name, axis, radians, weight = 1) {
    const bone = this.bones.get(name);
    const rest = this.restPose.get(name);

    if (!bone || !rest || !Number.isFinite(radians)) return false;

    this._axis.set(axis.x, axis.y, axis.z).normalize();

    this._delta.setFromAxisAngle(
      this._axis,
      radians * Math.max(0, Math.min(1, weight))
    );

    bone.quaternion
      .copy(rest.quaternion)
      .multiply(this._delta)
      .normalize();

    return true;
  }

  setBoneRotation(name, quaternion, weight = 1) {
    const bone = this.bones.get(name);
    const rest = this.restPose.get(name);

    if (!bone || !rest || !quaternion?.isQuaternion) return false;

    this._target
      .copy(rest.quaternion)
      .slerp(quaternion, Math.max(0, Math.min(1, weight)));

    bone.quaternion.copy(this._target).normalize();
    return true;
  }

  update(deltaSeconds, context = {}) {
    if (!this.bound) return false;

    const dt = Math.max(
      0,
      Math.min(Number(deltaSeconds) || 0, 0.05)
    );

    this.elapsed += dt;

    const rawSpeed = Math.max(0, Number(context.speed) || 0);
    const running = !!context.running;
    const speedBlend = 1 - Math.exp(-dt * 12);
    this.movementSpeed += (rawSpeed - this.movementSpeed) * speedBlend;

    const targetIntensity = this.movementSpeed > 0.35
      ? Math.min(1, this.movementSpeed / (running ? 13.5 : 9.5))
      : 0;
    this.movementIntensity +=
      (targetIntensity - this.movementIntensity) *
      (1 - Math.exp(-dt * (targetIntensity > this.movementIntensity ? 10 : 7)));

    // Advance gait by distance travelled, not by elapsed wall-clock time.
    const strideLength = running ? 2.45 : 2.15;
    this.gaitPhase +=
      (this.movementSpeed / strideLength) * Math.PI * 2 * dt;

    const blend = 1 - Math.exp(-this.blendSpeed * dt);
    this.stateBlend += (1 - this.stateBlend) * blend;
    if (this.stateBlend > 0.9995) this.stateBlend = 1;

    this.resetPose();

    const poseContext = {
      THREE: this.THREE,
      state: this.state,
      previousState: this.previousState,
      stateBlend: this.stateBlend,
      time: this.elapsed,
      delta: dt,
      gaitPhase: this.gaitPhase,
      movementSpeed: this.movementSpeed,
      movementIntensity: this.movementIntensity,
      bones: this.bones,
      restPose: this.restPose,
      context
    };

    const layer = this.poseLayers.get(this.state);
    if (layer) layer(this, poseContext);

    // Blend every bone from the captured pose into the new target pose.
    const alpha = this.stateBlend;

    if (alpha < 1 && this.transitionPose.size) {
      for (const [name, bone] of this.bones) {
        const from = this.transitionPose.get(name);
        if (!from) continue;

        bone.position.lerpVectors(from.position, bone.position, alpha);
        bone.quaternion
          .copy(from.quaternion)
          .slerp(bone.quaternion, alpha)
          .normalize();
        bone.scale.lerpVectors(from.scale, bone.scale, alpha);
      }
    } else if (alpha >= 1) {
      this.transitionPose.clear();
    }

    return true;
  }


  installLocomotion() {
    const X = { x: 1, y: 0, z: 0 };
    const Z = { x: 0, y: 0, z: 1 };

    this.registerPose("idle", (rig, c) => {
      const breath = Math.sin(c.time * 1.7) * 0.012;
      rig.rotateBone("mixamorigSpine2", X, breath);
      rig.rotateBone("mixamorigNeck", X, -breath * 0.3);
    });

    const gait = (frequency, stride, running) => (rig, c) => {
      const phase = c.gaitPhase;
      const intensity = c.movementIntensity;
      const swing = Math.sin(phase);
      const left = swing;
      const right = -swing;

      const knee = value =>
        Math.max(0, -value) * (running ? 0.78 : 0.48) * intensity;
      const ankle = value =>
        -value * (running ? 0.24 : 0.16) * intensity;
      const stridePower = stride * intensity;

      rig.rotateBone("mixamorigLeftUpLeg", X, left * stridePower);
      rig.rotateBone("mixamorigRightUpLeg", X, right * stridePower);

      rig.rotateBone("mixamorigLeftLeg", X, knee(left));
      rig.rotateBone("mixamorigRightLeg", X, knee(right));

      rig.rotateBone("mixamorigLeftFoot", X, ankle(left));
      rig.rotateBone("mixamorigRightFoot", X, ankle(right));

      // Arms counter-swing in sync with the distance-driven leg cycle.
      rig.rotateBone("mixamorigLeftArm", X, -left * stridePower * 0.52);
      rig.rotateBone("mixamorigRightArm", X, -right * stridePower * 0.52);

      rig.rotateBone("mixamorigLeftForeArm", X, 0.10 * intensity);
      rig.rotateBone("mixamorigRightForeArm", X, 0.10 * intensity);

      rig.rotateBone("mixamorigSpine", X,
        (running ? -0.045 : -0.018) * intensity);
      rig.rotateBone("mixamorigSpine1", X,
        (running ? -0.035 : -0.012) * intensity);

      const hips = rig.bones.get("mixamorigHips");
      const rest = rig.restPose.get("mixamorigHips");
      if (hips && rest) {
        hips.position.y = rest.position.y +
          Math.abs(Math.sin(phase * 2)) *
          (running ? 1.35 : 0.65) * intensity;
      }
    };

    this.registerPose("walk", gait(6.8, 0.36, false));
    this.registerPose("run", gait(10.5, 0.58, true));
    return this;
  }

  getReport() {
    return {
      bound: this.bound,
      expectedBoneCount: this.expectedBoneCount,
      mappedBoneCount: this.bones.size,
      primarySkeletonFound: !!this.skeleton,
      state: this.state,
      registeredPoseLayers: [...this.poseLayers.keys()]
    };
  }
}
