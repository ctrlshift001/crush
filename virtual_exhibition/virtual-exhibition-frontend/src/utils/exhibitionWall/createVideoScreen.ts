import * as THREE from 'three';

export interface CreateVideoScreenOptions {
  videoURL: string;
  /** 当未提供 existingMesh 时使用的平面宽度 */
  width?: number;
  /** 当未提供 existingMesh 时使用的平面高度 */
  height?: number;
  /** 当未提供 existingMesh 时使用的平面位置 */
  position?: THREE.Vector3 | [number, number, number];
  /** 首次交互后自动播放 */
  autoPlay?: boolean;
  /** 已存在的网格；若提供则会把视频贴到该网格而不是创建新平面 */
  existingMesh?: THREE.Mesh;
  /** 贴图留白 (0 ~ 0.49)，值越大视频越小 */
  padding?: number;
}

export interface CreateVideoScreenResult {
  mesh: THREE.Mesh;
  video: HTMLVideoElement;
  texture: THREE.VideoTexture;
}

/**
 * 创建视频屏幕并返回对应的 mesh / video / texture。
 * 采用 Promise 风格，便于与异步加载模型等流程串联。
 */
export function createVideoScreen(
  scene: THREE.Scene,
  {
    videoURL,
    width = 1.6,
    height = 0.9,
    position = new THREE.Vector3(0, 1, 0),
    autoPlay = true,
    existingMesh,
    padding = 0,
  }: CreateVideoScreenOptions
): Promise<CreateVideoScreenResult> {
  return new Promise((resolve, reject) => {
    try {
      // 1. 创建 <video> 元素
      const video = Object.assign(document.createElement('video'), {
        src: videoURL,
        muted: true,
        loop: true,
        playsInline: true,
        crossOrigin: 'anonymous',
      }) as HTMLVideoElement;

      // 2. 创建视频纹理
      const texture = new THREE.VideoTexture(video);
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.format = THREE.RGBAFormat;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;

      // 3. 根据 metadata 调整裁剪 / 填充
      video.addEventListener('loadedmetadata', () => {
        const videoAspect = video.videoWidth / video.videoHeight;
        const targetAspect = 16 / 9;

        let scaleX = 1;
        let scaleY = 1;
        if (videoAspect > targetAspect) {
          scaleY = targetAspect / videoAspect;
        } else {
          scaleX = videoAspect / targetAspect;
        }

        const safePadding = Math.max(0, Math.min(0.49, padding));
        scaleX *= 1 - safePadding * 2;
        scaleY *= 1 - safePadding * 2;

        texture.repeat.set(scaleX, scaleY);
        texture.offset.set((1 - scaleX) / 2, (1 - scaleY) / 2);
      });

      // 4. 生成或复用 Mesh
      let mesh: THREE.Mesh;
      if (existingMesh) {
        existingMesh.material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
        mesh = existingMesh;
      } else {
        const geometry = new THREE.PlaneGeometry(width, height);
        const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
        mesh = new THREE.Mesh(geometry, material);
        if (Array.isArray(position)) {
          mesh.position.set(position[0], position[1], position[2]);
        } else {
          mesh.position.copy(position);
        }
        scene.add(mesh);
      }

      // 5. 自动播放（需一次用户交互才能播放）
      if (autoPlay) {
        const onFirstInteraction = () => {
          video.play().catch(console.error);
          window.removeEventListener('pointerdown', onFirstInteraction);
          window.removeEventListener('touchstart', onFirstInteraction);
        };
        window.addEventListener('pointerdown', onFirstInteraction, { once: true });
        window.addEventListener('touchstart', onFirstInteraction, { once: true });
      }

      resolve({ mesh, video, texture });
    } catch (err) {
      reject(err);
    }
  });
}
