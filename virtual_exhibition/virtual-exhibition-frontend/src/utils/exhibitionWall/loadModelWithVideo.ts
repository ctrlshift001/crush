import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createVideoScreen } from './createVideoScreen';

/**
 * 加载 glTF 模型并在模型中的名为 "screen" 的网格（或备用平面）上贴入视频纹理。
 *
 * @param scene     Three.js 场景
 * @param modelUrl  glTF / GLB 模型路径
 * @param videoUrl  视频文件路径
 * @param options   其他可选配置，例如备用平面的尺寸、位置等
 * @param onModelLoaded 模型加载完成后的回调，用于自动注册碰撞体
 */
export function loadModelWithVideo(
  scene: THREE.Scene,
  modelUrl: string,
  videoUrl: string,
  options?: {
    fallbackSize?: { width: number; height: number };
    fallbackPosition?: [number, number, number];
    padding?: number; // 贴图缩放留白，当使用 existingMesh 时生效
  },
  onModelLoaded?: (model: THREE.Object3D) => void
): void {
  const {
    fallbackSize = { width: 1.6, height: 0.9 },
    fallbackPosition = [0, 1, 0] as [number, number, number],
    padding = 0.3,
  } = options || {};

  const loader = new GLTFLoader();

  loader.load(
    modelUrl,
    (gltf) => {
      console.log('模型加载成功！');
      const model = gltf.scene;
      scene.add(model);

      // 尝试在模型层级中查找名为 "screen" 的网格，用于贴视频
      const screenMesh = model.getObjectByName('screen') as THREE.Mesh | undefined;

      if (screenMesh && (screenMesh as THREE.Mesh).isMesh) {
        console.log('成功找到 "screen" 网格，正在应用视频纹理...');
        createVideoScreen(scene, {
          videoURL: videoUrl,
          existingMesh: screenMesh,
          padding,
        });
      } else {
        console.warn('未找到名为 "screen" 的有效网格，将使用备用平面。');
        createVideoScreen(scene, {
          videoURL: videoUrl,
          width: fallbackSize.width,
          height: fallbackSize.height,
          position: fallbackPosition,
        });
      }
      
      // 通知模型已加载，用于自动注册碰撞体
      if (onModelLoaded) {
        onModelLoaded(model);
      }
    },
    undefined,
    (error) => {
      console.error('模型加载失败:', error);
    }
  );
}

