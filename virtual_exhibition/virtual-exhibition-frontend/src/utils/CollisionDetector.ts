import * as THREE from 'three';

export interface CollisionResult {
    isColliding: boolean;
    distance: number;
    penetrationDepth?: number;
    collisionNormal?: THREE.Vector3;
}

export class CollisionDetector {
    private characterBox: THREE.Box3;
    private modelBoxes: Map<string, THREE.Box3>;
    private margin: number;
    
    constructor(margin: number = 0.5) {
        this.characterBox = new THREE.Box3();
        this.modelBoxes = new Map();
        this.margin = margin;
    }
    
    updateCharacterBox(character: THREE.Object3D): void {
        this.characterBox.makeEmpty();
        this.characterBox.setFromObject(character);
        this.characterBox.expandByScalar(this.margin);
    }
    
    registerModel(modelId: string, model: THREE.Object3D): void {
        const modelBox = new THREE.Box3();
        modelBox.setFromObject(model);
        modelBox.expandByScalar(this.margin);
        this.modelBoxes.set(modelId, modelBox);
    }
    
    unregisterModel(modelId: string): void {
        this.modelBoxes.delete(modelId);
    }
    
    updateModelBox(modelId: string, model: THREE.Object3D): void {
        this.registerModel(modelId, model);
    }
    
    detectCollisionsAll(): Map<string, CollisionResult> {
        const results = new Map<string, CollisionResult>();
        for (const [modelId, modelBox] of this.modelBoxes) {
            results.set(modelId, this.detectCollision(modelBox));
        }
        return results;
    }
    
    detectCollisionWithModel(modelId: string): CollisionResult | null {
        const modelBox = this.modelBoxes.get(modelId);
        if (!modelBox) return null;
        return this.detectCollision(modelBox);
    }
    
    private detectCollision(modelBox: THREE.Box3): CollisionResult {
        if (!this.characterBox.intersectsBox(modelBox)) {
            return {
                isColliding: false,
                distance: this.characterBox.distanceToPoint(modelBox.getCenter(new THREE.Vector3()))
            };
        }
        
        // 分离轴定理 - 计算最小穿透方向和深度
        const charMin = this.characterBox.min;
        const charMax = this.characterBox.max;
        const modelMin = modelBox.min;
        const modelMax = modelBox.max;
        
        // 六个方向的穿透量
        const overlaps = {
            right: modelMax.x - charMin.x,  // 模型右边到角色左边
            left: charMax.x - modelMin.x,   // 角色右边到模型左边
            top: modelMax.y - charMin.y,    // 模型上边到角色下边
            bottom: charMax.y - modelMin.y, // 角色上边到模型下边
            front: modelMax.z - charMin.z,  // 模型前边到角色后边
            back: charMax.z - modelMin.z    // 角色前边到模型后边
        };
        
        // 找到最小正重叠
        let minOverlap = Infinity;
        let collisionNormal = new THREE.Vector3(0, 0, 0);
        
        if (overlaps.right > 0 && overlaps.right < minOverlap) {
            minOverlap = overlaps.right;
            collisionNormal.set(-1, 0, 0); // 从右边撞，向左推
        }
        if (overlaps.left > 0 && overlaps.left < minOverlap) {
            minOverlap = overlaps.left;
            collisionNormal.set(1, 0, 0); // 从左边撞，向右推
        }
        if (overlaps.top > 0 && overlaps.top < minOverlap) {
            minOverlap = overlaps.top;
            collisionNormal.set(0, -1, 0); // 从上边撞，向下推
        }
        if (overlaps.bottom > 0 && overlaps.bottom < minOverlap) {
            minOverlap = overlaps.bottom;
            collisionNormal.set(0, 1, 0); // 从下边撞，向上推
        }
        if (overlaps.front > 0 && overlaps.front < minOverlap) {
            minOverlap = overlaps.front;
            collisionNormal.set(0, 0, -1); // 从前边撞，向后推
        }
        if (overlaps.back > 0 && overlaps.back < minOverlap) {
            minOverlap = overlaps.back;
            collisionNormal.set(0, 0, 1); // 从后边撞，向前推
        }
        
        return {
            isColliding: true,
            distance: 0,
            penetrationDepth: minOverlap,
            collisionNormal: collisionNormal.normalize()
        };
    }
    
    detectFirstCollision(): { modelId: string | null; result: CollisionResult } {
        for (const [modelId, modelBox] of this.modelBoxes) {
            const result = this.detectCollision(modelBox);
            if (result.isColliding) {
                return { modelId, result };
            }
        }
        return { modelId: null, result: { isColliding: false, distance: Infinity } };
    }
    
    clearModels(): void {
        this.modelBoxes.clear();
    }
    
    getStats(): { characterBox: THREE.Box3; modelCount: number } {
        return {
            characterBox: this.characterBox.clone(),
            modelCount: this.modelBoxes.size
        };
    }
}
