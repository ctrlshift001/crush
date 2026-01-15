import { CharacterController, CharacterState } from './loadCharacter';
import * as THREE from 'three';

export interface KeyboardMovementOptions {
  walkSpeed?: number; // units per second
  runSpeed?: number; // units per second
  followCamera?: boolean; // 是否按摄像机朝向
}

/**
 * WASD+Shift+Space 键盘控制器
 */
export class KeyboardCharacterMovement {
  private keyState: Record<string, boolean> = {};
  private walkSpeed: number;
  private runSpeed: number;
  private followCamera: boolean;

  constructor(
    public readonly controller: CharacterController,
    options: KeyboardMovementOptions = {},
    dom: Window = window,
    private readonly camera?: THREE.Camera
  ) {
    this.walkSpeed = options.walkSpeed ?? 4;
    this.runSpeed = options.runSpeed ?? 8.5;
    this.followCamera = options.followCamera ?? true;

    dom.addEventListener('keydown', this.onKeyDown);
    dom.addEventListener('keyup', this.onKeyUp);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    this.keyState[e.key.toLowerCase()] = true;
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keyState[e.key.toLowerCase()] = false;
  };

  update(delta: number) {
    const model = this.controller.model;

    // ---- 1. 计算移动方向 ----
    const dir = new THREE.Vector3();
    const forward = new THREE.Vector3(0, 0, -1);
    const right = new THREE.Vector3(1, 0, 0);

    if (this.followCamera && this.camera) {
      // 从摄像机获取 forward 和 right
      this.camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      right.copy(forward).cross(new THREE.Vector3(0, 1, 0)).normalize();
    }

    if (this.keyState['w']) dir.add(forward);
    if (this.keyState['s']) dir.sub(forward);
    if (this.keyState['d']) dir.add(right);
    if (this.keyState['a']) dir.sub(right);

    let currentSpeed = 0;
    if (dir.lengthSq() > 0) {
      dir.normalize();
      currentSpeed = this.keyState['shift'] ? this.runSpeed : this.walkSpeed;
      model.position.addScaledVector(dir, currentSpeed * delta);
      // 朝向行进方向
      const lookTarget = model.position.clone().add(dir);
      model.lookAt(lookTarget);
    }

    // ---- 2. 切换动画 ----
    let state: CharacterState = 'idle';
    if (currentSpeed > 0) {
      state = this.keyState['shift'] ? 'running' : 'walking';
    }
    if (this.keyState[' ']) state = 'jump';
    this.controller.setState(state);
  }

  dispose(dom: Window = window) {
    dom.removeEventListener('keydown', this.onKeyDown);
    dom.removeEventListener('keyup', this.onKeyUp);
  }
}
