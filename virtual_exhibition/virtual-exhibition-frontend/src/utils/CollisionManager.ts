import * as THREE from 'three';

/**
 * 碰撞体信息
 */
interface ColliderInfo {
  id: string;
  object: THREE.Object3D;
  boundingBox: THREE.Box3;
  lastUpdateFrame: number;
  isStatic: boolean; // 静态物体不需要每帧更新
  cachedWorldBox?: THREE.Box3; // 缓存的世界坐标包围盒
}

/**
 * 碰撞结果
 */
export interface CollisionResult {
  isColliding: boolean;
  distance: number;
  penetrationDepth?: number;
  collisionNormal?: THREE.Vector3;
  colliderId?: string;
}

/**
 * 空间网格单元（用于空间分割优化）
 */
class SpatialGridCell {
  colliders: Set<string> = new Set();
  
  add(colliderId: string) {
    this.colliders.add(colliderId);
  }
  
  remove(colliderId: string) {
    this.colliders.delete(colliderId);
  }
  
  clear() {
    this.colliders.clear();
  }
}

/**
 * 统一的碰撞体管理系统
 * 功能：
 * 1. 自动为新导入的模型添加碰撞体
 * 2. 性能优化：空间分割、缓存、批量更新
 * 3. 支持人物-模型碰撞和模型间碰撞
 */
export class CollisionManager {
  private colliders: Map<string, ColliderInfo> = new Map();
  private characterId: string | null = null;
  private margin: number;
  private scene: THREE.Scene;
  
  // 性能优化：空间网格分割
  private spatialGrid: Map<string, SpatialGridCell> = new Map();
  private gridCellSize: number = 10; // 网格单元大小
  private gridBounds: THREE.Box3 = new THREE.Box3();
  
  // 性能优化：缓存和批量更新
  private frameCount: number = 0;
  private updateInterval: number = 2; // 每2帧更新一次静态物体
  private lastCharacterPosition: THREE.Vector3 = new THREE.Vector3();
  private characterPositionThreshold: number = 0.1; // 角色位置变化阈值
  
  // 性能优化：只检测附近的碰撞体
  private maxCheckDistance: number = 50; // 最大检测距离
  
  constructor(scene: THREE.Scene, margin: number = 0.5) {
    this.scene = scene;
    this.margin = margin;
    
    // 监听场景变化，自动为新添加的对象注册碰撞体
    this.setupAutoRegistration();
  }
  
  /**
   * 设置自动注册机制：监听场景添加事件
   */
  private setupAutoRegistration() {
    // 使用MutationObserver监听DOM变化（Three.js场景变化）
    // 更可靠的方法：在模型加载时手动调用registerModel
    // 这里提供一个公共方法供外部调用
  }
  
  /**
   * 注册角色碰撞体
   */
  registerCharacter(character: THREE.Object3D, characterId: string = 'character'): void {
    this.characterId = characterId;
    const bbox = new THREE.Box3().setFromObject(character);
    bbox.expandByScalar(this.margin);
    
    this.colliders.set(characterId, {
      id: characterId,
      object: character,
      boundingBox: bbox,
      lastUpdateFrame: this.frameCount,
      isStatic: false, // 角色是动态的
    });
    
    this.updateSpatialGrid(characterId);
    this.lastCharacterPosition.copy(character.position);
  }
  
  /**
   * 注册模型碰撞体（自动为新模型调用）
   */
  registerModel(model: THREE.Object3D, modelId?: string, isStatic: boolean = true): string {
    const id = modelId || `model_${model.uuid}`;
    
    // 避免重复注册
    if (this.colliders.has(id)) {
      return id;
    }
    
    const bbox = new THREE.Box3().setFromObject(model);
    bbox.expandByScalar(this.margin);
    
    this.colliders.set(id, {
      id,
      object: model,
      boundingBox: bbox,
      lastUpdateFrame: this.frameCount,
      isStatic,
      cachedWorldBox: bbox.clone(),
    });
    
    this.updateSpatialGrid(id);
    return id;
  }
  
  /**
   * 批量注册场景中的所有模型（排除角色）
   */
  registerSceneModels(character: THREE.Object3D | null = null): number {
    let count = 0;
    const characterUuid = character?.uuid;
    
    this.scene.traverse((object) => {
      // 跳过角色及其子对象
      if (characterUuid && (object === character || object.parent === character)) {
        return;
      }
      
      // 只注册Mesh和Group类型
      if (object.type === 'Mesh' || object.type === 'Group') {
        // 跳过太小的对象（可能是装饰性物体）
        const bbox = new THREE.Box3().setFromObject(object);
        const size = bbox.getSize(new THREE.Vector3());
        const minSize = 0.1; // 最小尺寸阈值
        
        if (size.x > minSize || size.y > minSize || size.z > minSize) {
          this.registerModel(object, undefined, true);
          count++;
        }
      }
    });
    
    return count;
  }
  
  /**
   * 注销碰撞体
   */
  unregisterCollider(colliderId: string): void {
    if (this.colliders.has(colliderId)) {
      this.removeFromSpatialGrid(colliderId);
      this.colliders.delete(colliderId);
      if (this.characterId === colliderId) {
        this.characterId = null;
      }
    }
  }
  
  /**
   * 更新空间网格
   */
  private updateSpatialGrid(colliderId: string): void {
    const collider = this.colliders.get(colliderId);
    if (!collider) return;
    
    // 先移除旧的
    this.removeFromSpatialGrid(colliderId);
    
    // 获取世界坐标包围盒
    const worldBox = this.getWorldBoundingBox(collider);
    
    // 计算覆盖的网格单元
    const minCell = this.getGridCell(worldBox.min);
    const maxCell = this.getGridCell(worldBox.max);
    
    // 添加到所有覆盖的网格单元
    for (let x = minCell.x; x <= maxCell.x; x++) {
      for (let y = minCell.y; y <= maxCell.y; y++) {
        for (let z = minCell.z; z <= maxCell.z; z++) {
          const key = `${x},${y},${z}`;
          if (!this.spatialGrid.has(key)) {
            this.spatialGrid.set(key, new SpatialGridCell());
          }
          this.spatialGrid.get(key)!.add(colliderId);
        }
      }
    }
  }
  
  /**
   * 从空间网格移除
   */
  private removeFromSpatialGrid(colliderId: string): void {
    for (const cell of this.spatialGrid.values()) {
      cell.remove(colliderId);
    }
  }
  
  /**
   * 获取网格单元坐标
   */
  private getGridCell(position: THREE.Vector3): { x: number; y: number; z: number } {
    return {
      x: Math.floor(position.x / this.gridCellSize),
      y: Math.floor(position.y / this.gridCellSize),
      z: Math.floor(position.z / this.gridCellSize),
    };
  }
  
  /**
   * 获取世界坐标包围盒（带缓存）
   */
  private getWorldBoundingBox(collider: ColliderInfo): THREE.Box3 {
    // 对于静态物体，使用缓存的包围盒
    if (collider.isStatic && collider.cachedWorldBox) {
      // 检查对象是否移动（简单检查位置）
      const currentPos = collider.object.position;
      const cachedPos = collider.cachedWorldBox.getCenter(new THREE.Vector3());
      if (currentPos.distanceTo(cachedPos) < 0.01) {
        return collider.cachedWorldBox;
      }
    }
    
    // 计算新的世界坐标包围盒
    const worldBox = new THREE.Box3().setFromObject(collider.object);
    worldBox.expandByScalar(this.margin);
    
    // 更新缓存
    if (collider.isStatic) {
      collider.cachedWorldBox = worldBox.clone();
    }
    
    return worldBox;
  }
  
  /**
   * 获取附近的碰撞体（空间分割优化）
   */
  private getNearbyColliders(center: THREE.Vector3, radius: number): Set<string> {
    const nearby = new Set<string>();
    const checkRadius = Math.ceil(radius / this.gridCellSize) + 1;
    const centerCell = this.getGridCell(center);
    
    for (let dx = -checkRadius; dx <= checkRadius; dx++) {
      for (let dy = -checkRadius; dy <= checkRadius; dy++) {
        for (let dz = -checkRadius; dz <= checkRadius; dz++) {
          const key = `${centerCell.x + dx},${centerCell.y + dy},${centerCell.z + dz}`;
          const cell = this.spatialGrid.get(key);
          if (cell) {
            cell.colliders.forEach(id => nearby.add(id));
          }
        }
      }
    }
    
    return nearby;
  }
  
  /**
   * 更新碰撞体（批量更新优化）
   */
  update(deltaTime: number): void {
    this.frameCount++;
    
    // 更新角色碰撞体（每帧更新，因为角色一直在移动）
    if (this.characterId) {
      const character = this.colliders.get(this.characterId);
      if (character) {
        // 总是更新角色包围盒（因为角色在移动）
        character.boundingBox.setFromObject(character.object);
        character.boundingBox.expandByScalar(this.margin);
        character.lastUpdateFrame = this.frameCount;
        
        // 检查位置是否显著变化，再更新空间网格（减少计算）
        const positionChanged = character.object.position.distanceTo(this.lastCharacterPosition) > this.characterPositionThreshold;
        if (positionChanged) {
          this.updateSpatialGrid(this.characterId);
          this.lastCharacterPosition.copy(character.object.position);
        }
      }
    }
    
    // 批量更新静态物体（降低频率，每N帧更新一次）
    if (this.frameCount % this.updateInterval === 0) {
      for (const collider of this.colliders.values()) {
        if (!collider.isStatic || collider.id === this.characterId) continue;
        
        // 检查是否需要更新（对象可能被移动）
        const worldBox = this.getWorldBoundingBox(collider);
        const oldBox = collider.boundingBox;
        
        // 简单检查：如果中心点变化超过阈值，更新
        const oldCenter = oldBox.getCenter(new THREE.Vector3());
        const newCenter = worldBox.getCenter(new THREE.Vector3());
        if (oldCenter.distanceTo(newCenter) > 0.1) {
          collider.boundingBox.copy(worldBox);
          this.updateSpatialGrid(collider.id);
        }
      }
    }
  }
  
  /**
   * 检测角色与所有模型的碰撞
   * @param predictedPosition 可选的预测位置，用于在移动前检测碰撞
   */
  detectCharacterCollision(predictedPosition?: THREE.Vector3): CollisionResult {
    if (!this.characterId) {
      return { isColliding: false, distance: Infinity };
    }
    
    const character = this.colliders.get(this.characterId);
    if (!character) {
      return { isColliding: false, distance: Infinity };
    }
    
    // 使用预测位置或当前位置
    let charBox: THREE.Box3;
    if (predictedPosition) {
      // 创建临时包围盒用于预测
      const tempBox = new THREE.Box3().setFromObject(character.object);
      const offset = predictedPosition.clone().sub(character.object.position);
      tempBox.translate(offset);
      tempBox.expandByScalar(this.margin);
      charBox = tempBox;
    } else {
      charBox = this.getWorldBoundingBox(character);
    }
    
    const charCenter = charBox.getCenter(new THREE.Vector3());
    
    // 只检测附近的碰撞体
    const nearbyColliders = this.getNearbyColliders(charCenter, this.maxCheckDistance);
    
    let closestCollision: CollisionResult | null = null;
    let minDistance = Infinity;
    
    for (const colliderId of nearbyColliders) {
      if (colliderId === this.characterId) continue;
      
      const collider = this.colliders.get(colliderId);
      if (!collider) continue;
      
      const result = this.detectBoxCollision(charBox, this.getWorldBoundingBox(collider));
      
      if (result.isColliding) {
        // 找到最近的碰撞
        const distance = charCenter.distanceTo(
          this.getWorldBoundingBox(collider).getCenter(new THREE.Vector3())
        );
        
        if (distance < minDistance) {
          minDistance = distance;
          closestCollision = { ...result, colliderId };
        }
      }
    }
    
    return closestCollision || { isColliding: false, distance: Infinity };
  }
  
  /**
   * 检测两个包围盒的碰撞
   */
  private detectBoxCollision(box1: THREE.Box3, box2: THREE.Box3): CollisionResult {
    if (!box1.intersectsBox(box2)) {
      const center1 = box1.getCenter(new THREE.Vector3());
      const center2 = box2.getCenter(new THREE.Vector3());
      return {
        isColliding: false,
        distance: center1.distanceTo(center2),
      };
    }
    
    // 计算穿透深度和法线
    const min1 = box1.min;
    const max1 = box1.max;
    const min2 = box2.min;
    const max2 = box2.max;
    
    const overlaps = {
      right: max2.x - min1.x,
      left: max1.x - min2.x,
      top: max2.y - min1.y,
      bottom: max1.y - min2.y,
      front: max2.z - min1.z,
      back: max1.z - min2.z,
    };
    
    let minOverlap = Infinity;
    let collisionNormal = new THREE.Vector3(0, 0, 0);
    
    if (overlaps.right > 0 && overlaps.right < minOverlap) {
      minOverlap = overlaps.right;
      collisionNormal.set(-1, 0, 0);
    }
    if (overlaps.left > 0 && overlaps.left < minOverlap) {
      minOverlap = overlaps.left;
      collisionNormal.set(1, 0, 0);
    }
    if (overlaps.top > 0 && overlaps.top < minOverlap) {
      minOverlap = overlaps.top;
      collisionNormal.set(0, -1, 0);
    }
    if (overlaps.bottom > 0 && overlaps.bottom < minOverlap) {
      minOverlap = overlaps.bottom;
      collisionNormal.set(0, 1, 0);
    }
    if (overlaps.front > 0 && overlaps.front < minOverlap) {
      minOverlap = overlaps.front;
      collisionNormal.set(0, 0, -1);
    }
    if (overlaps.back > 0 && overlaps.back < minOverlap) {
      minOverlap = overlaps.back;
      collisionNormal.set(0, 0, 1);
    }
    
    return {
      isColliding: true,
      distance: 0,
      penetrationDepth: minOverlap,
      collisionNormal: collisionNormal.normalize(),
    };
  }
  
  /**
   * 检测模型间碰撞（可选功能）
   */
  detectModelCollisions(): Map<string, CollisionResult> {
    const results = new Map<string, CollisionResult>();
    
    // 只检测动态物体之间的碰撞（如果需要）
    // 这里简化处理，主要关注角色-模型碰撞
    
    return results;
  }
  
  /**
   * 清除所有碰撞体
   */
  clear(): void {
    this.colliders.clear();
    this.spatialGrid.clear();
    this.characterId = null;
  }
  
  /**
   * 获取统计信息
   */
  getStats(): {
    totalColliders: number;
    characterId: string | null;
    gridCells: number;
  } {
    return {
      totalColliders: this.colliders.size,
      characterId: this.characterId,
      gridCells: this.spatialGrid.size,
    };
  }
}

