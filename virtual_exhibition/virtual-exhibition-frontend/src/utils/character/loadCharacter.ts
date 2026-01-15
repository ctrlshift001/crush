import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type CharacterState = 'idle' | 'walking' | 'running' | 'jump';

export interface CharacterController {
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Record<CharacterState, THREE.AnimationAction>;
  setState(state: CharacterState): void;
  update(delta: number): void;
}

export interface LoadCharacterOptions {
  position?: THREE.Vector3 | [number, number, number];
  /** 单值代表等比缩放，数组代表 xyz 缩放 */
  scale?: number | [number, number, number];
}

/**
 * 加载带动画的人物模型，返回 CharacterController。
 * 模型应包含名称含 Idle / Walk / Run / Jump 的 AnimationClip。
 * 
 * @param onCharacterLoaded 角色加载完成后的回调，用于自动注册碰撞体
 */
export function loadCharacter(
  scene: THREE.Scene,
  url: string,
  options: LoadCharacterOptions = {},
  onCharacterLoaded?: (model: THREE.Object3D) => void
): Promise<CharacterController> {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(
      url,
      (gltf) => {
        const model = gltf.scene;

        // 设置出生点
        if (options.position) {
          if (Array.isArray(options.position)) {
            model.position.set(...options.position);
          } else {
            model.position.copy(options.position);
          }
        }

        // 设置缩放
        if (options.scale !== undefined) {
          if (Array.isArray(options.scale)) {
            model.scale.set(...options.scale);
          } else {
            model.scale.setScalar(options.scale);
          }
        }

        scene.add(model);

        // ---------- 动画处理 ----------
        const mixer = new THREE.AnimationMixer(model);
        const clips = gltf.animations;
        const find = (k: string) => clips.find((c) => c.name.toLowerCase().includes(k));

        const actions: Record<CharacterState, THREE.AnimationAction> = {
          idle: mixer.clipAction(find('idle')!) ,
          walking: mixer.clipAction(find('walk')!),
          running: mixer.clipAction(find('run')!),
          jump: mixer.clipAction(find('jump') || find('jumping')!),
        } as any;

        Object.values(actions).forEach((a) => a?.stop());
        let current: CharacterState = 'idle';
        actions.idle?.play();

        const setState = (state: CharacterState) => {
          if (state === current) return;
          actions[current]?.fadeOut(0.2);
          actions[state]?.reset().fadeIn(0.2).play();
          current = state;
        };

        // 通知角色已加载，用于自动注册碰撞体
        if (onCharacterLoaded) {
          onCharacterLoaded(model);
        }

        resolve({
          model,
          mixer,
          actions,
          setState,
          update: (d) => mixer.update(d),
        });
      },
      undefined,
      (e) => reject(e)
    );
  });
}
