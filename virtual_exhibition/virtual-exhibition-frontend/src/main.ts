import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadModelWithVideo } from './utils/exhibitionWall/loadModelWithVideo';
import { loadCharacter } from './utils/character/loadCharacter';
import { KeyboardCharacterMovement } from './utils/character/characterMovement';
import { CollisionManager } from './utils/CollisionManager';

// ==================== 初始化 ====================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111111);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 5, 15);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// ==================== 控制器 ====================
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0);
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.keyPanSpeed = 7.0;

// ==================== 灯光 ====================
scene.add(new THREE.AmbientLight(0xffffff, 1));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
dirLight.position.set(5, 10, 7.5);
scene.add(dirLight);

// ==================== 碰撞管理系统 ====================
const collisionManager = new CollisionManager(scene, 0.8);

// ==================== 角色系统 ====================
let charMovement: KeyboardCharacterMovement | null = null;
let characterObject: THREE.Object3D | null = null;
let velocity = new THREE.Vector3(0, 0, 0);
const GRAVITY = -0.02;
const GROUND_Y = 0;
let isGrounded = false;
let prevCharacterPosition = new THREE.Vector3();

// 加载角色并自动注册碰撞体
loadCharacter(scene, '/models/user.glb', {
  position: [0, 2.4, 0],
  scale: 1.0,
}, (model) => {
  // 自动注册角色碰撞体
  collisionManager.registerCharacter(model, 'character');
  characterObject = model;
  prevCharacterPosition.copy(model.position);
  
  console.log('✅ 角色加载完成，碰撞体已注册');
  console.log('📍 位置:', model.position);
  
  const charSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  console.log('📏 尺寸:', charSize.x.toFixed(2), 'x', charSize.y.toFixed(2), 'x', charSize.z.toFixed(2));
}).then((ctrl) => {
  charMovement = new KeyboardCharacterMovement(ctrl, { 
    walkSpeed: 2.0,
    runSpeed: 4.0
  }, window, camera);
  
  // 注册场景中已有的所有模型
  const modelCount = collisionManager.registerSceneModels(characterObject);
  console.log(`📦 自动注册了 ${modelCount} 个模型碰撞体`);
  console.log('🚀 碰撞系统就绪');
});

// ==================== 电视墙 ====================
loadModelWithVideo(scene, '/models/test_scene_new.glb', '/videos/intro.mp4', {
  fallbackSize: { width: 1.6, height: 0.9 },
  fallbackPosition: [0, 1, 0],
  padding: 0.3,
}, (model) => {
  // 自动为新加载的模型注册碰撞体
  collisionManager.registerModel(model, undefined, true);
  console.log('📦 新模型碰撞体已自动注册');
});

// ==================== 物理系统 ====================
const MAX_VELOCITY = 5.0;
function applyPhysics() {
  if (!characterObject) return;
  if (!isGrounded) {
    velocity.y += GRAVITY;
  }
  velocity.x = THREE.MathUtils.clamp(velocity.x, -MAX_VELOCITY, MAX_VELOCITY);
  velocity.z = THREE.MathUtils.clamp(velocity.z, -MAX_VELOCITY, MAX_VELOCITY);
  characterObject.position.add(velocity);
  const FOOT_HEIGHT = 2.4; // 角色脚部的偏移值
  const footPosition = characterObject.position.y - FOOT_HEIGHT;
  if (footPosition <= GROUND_Y && velocity.y <= 0) {
    characterObject.position.y = GROUND_Y + FOOT_HEIGHT;
    velocity.y = 0;
    isGrounded = true;
  }
}

// ==================== 主循环 ====================
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.1); // 限制最大delta
  
  // 更新角色移动和物理
  if (charMovement) {
    charMovement.controller.update(delta);
    charMovement.update(delta);
  }
  applyPhysics();
  
  // 更新碰撞管理器
  collisionManager.update(delta);
  
  // 碰撞检测和处理
  if (characterObject) {
    const collision = collisionManager.detectCharacterCollision();
    if (collision.isColliding) {
      // 回退到上一个安全位置
      characterObject.position.copy(prevCharacterPosition);
      velocity.set(0, 0, 0);
    } else {
      // 更新安全位置
      prevCharacterPosition.copy(characterObject.position);
    }
  }
  
  controls.update();
  renderer.render(scene, camera);
}

// ==================== 启动 ====================
animate();

// ==================== 窗口调整 ====================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ==================== 调试帮助 ====================
console.log('🎮 使用 WASD 移动角色');
console.log('🚫 遇到墙壁会自动停止');
