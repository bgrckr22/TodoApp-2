import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';

// A character that can be posed by rotating named joints. Both the built-in
// procedural mannequin and an uploaded VRM expose the same vocabulary, so the
// editor UI (joint picker, sliders, presets) works identically for either.
//
// Joint names follow the VRM humanoid bone naming so a VRM maps 1:1 with no
// translation layer.

export const JOINT_NAMES = [
  'hips',
  'spine',
  'neck',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
  'rightUpperLeg',
  'rightLowerLeg',
  'rightFoot',
] as const;

export type JointName = typeof JOINT_NAMES[number];

export const JOINT_LABELS: Record<string, string> = {
  hips: 'Kalça (tüm vücut)',
  spine: 'Gövde',
  neck: 'Boyun',
  head: 'Kafa',
  leftUpperArm: 'Sol omuz',
  leftLowerArm: 'Sol dirsek',
  leftHand: 'Sol el',
  rightUpperArm: 'Sağ omuz',
  rightLowerArm: 'Sağ dirsek',
  rightHand: 'Sağ el',
  leftUpperLeg: 'Sol kalça',
  leftLowerLeg: 'Sol diz',
  leftFoot: 'Sol ayak',
  rightUpperLeg: 'Sağ kalça',
  rightLowerLeg: 'Sağ diz',
  rightFoot: 'Sağ ayak',
};

// Pose presets, expressed as euler angles in DEGREES per joint. Tuned for the
// mannequin's rest convention (arms hanging along -Y); they apply to VRMs too,
// though a VRM's art-specific rest pose may look slightly different.
export const POSE_PRESETS: Record<string, Record<string, [number, number, number]>> = {
  rest: {},
  tpose: {
    leftUpperArm: [0, 0, -92],
    rightUpperArm: [0, 0, 92],
  },
  wave: {
    rightUpperArm: [-12, 0, 118],
    rightLowerArm: [-78, 0, 0],
    leftUpperArm: [0, 0, -10],
  },
  sit: {
    leftUpperLeg: [-86, 0, 0],
    rightUpperLeg: [-86, 0, 0],
    leftLowerLeg: [92, 0, 0],
    rightLowerLeg: [92, 0, 0],
    spine: [8, 0, 0],
  },
  run: {
    leftUpperLeg: [-38, 0, 0],
    rightUpperLeg: [32, 0, 0],
    leftLowerLeg: [55, 0, 0],
    rightLowerLeg: [18, 0, 0],
    leftUpperArm: [38, 0, 0],
    rightUpperArm: [-38, 0, 0],
    leftLowerArm: [-65, 0, 0],
    rightLowerArm: [-65, 0, 0],
    spine: [10, 0, 0],
  },
};

export const PRESET_LABELS: Record<string, string> = {
  rest: 'Dik dur',
  tpose: 'T-pozu',
  wave: 'El salla',
  sit: 'Otur',
  run: 'Koşu',
};

export interface PosableCharacter {
  readonly source: 'mannequin' | 'vrm' | 'gltf';
  /** The root object added to the scene graph. */
  readonly root: THREE.Object3D;
  /** Joints that actually exist on this character. */
  readonly jointNames: string[];
  /** Returns the pivot/bone node for a joint, or null if absent. */
  getJoint(name: string): THREE.Object3D | null;
  /** Meshes eligible for click-selection; each carries userData.jointName. */
  readonly selectables: THREE.Object3D[];
  /** Per-frame update (VRM needs this; mannequin is a no-op). */
  update(dt: number): void;
  dispose(): void;
}

const SKIN = 0x7f77dd;

// ---------------------------------------------------------------------------
// Procedural mannequin — built from primitives, always available, no asset
// needed. Identical rig to the in-chat prototype.
// ---------------------------------------------------------------------------
export class ProceduralMannequin implements PosableCharacter {
  readonly source = 'mannequin' as const;
  readonly root = new THREE.Group();
  readonly selectables: THREE.Object3D[] = [];

  private joints: Record<string, THREE.Group> = {};
  private meshByJoint: Record<string, THREE.Mesh> = {};
  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[] = [];

  constructor() {
    this.build();
  }

  get jointNames(): string[] {
    return Object.keys(this.joints);
  }

  getJoint(name: string): THREE.Object3D | null {
    return this.joints[name] ?? null;
  }

  update(_dt: number): void { /* static rig */ }

  dispose(): void {
    this.geometries.forEach(g => g.dispose());
    this.materials.forEach(m => m.dispose());
    this.root.removeFromParent();
  }

  private joint(parent: THREE.Object3D, name: string, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    this.joints[name] = g;
    return g;
  }

  private limb(pivot: THREE.Group, jointName: string, length: number, radius: number, dir: number): THREE.Mesh {
    const r = Math.min(radius, length / 2 - 0.001);
    const geo = new THREE.CapsuleGeometry(r, length - 2 * r, 6, 14);
    const mat = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.55, metalness: 0.05 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = dir * length / 2;
    mesh.userData['jointName'] = jointName;
    pivot.add(mesh);
    this.selectables.push(mesh);
    this.meshByJoint[jointName] = mesh;
    this.geometries.push(geo);
    this.materials.push(mat);
    return mesh;
  }

  private build(): void {
    const hips = this.joint(this.root, 'hips', 0, 0.95, 0);
    this.part(hips, 'hips', new THREE.BoxGeometry(0.34, 0.18, 0.2), 0, 0, 0);

    const spine = this.joint(hips, 'spine', 0, 0.06, 0);
    this.limb(spine, 'spine', 0.42, 0.14, 1);

    const neck = this.joint(spine, 'neck', 0, 0.44, 0);
    this.limb(neck, 'neck', 0.1, 0.05, 1);
    const head = this.joint(neck, 'head', 0, 0.1, 0);
    this.part(head, 'head', new THREE.SphereGeometry(0.13, 20, 16), 0, 0.12, 0);

    const lShoulder = this.joint(spine, 'leftUpperArm', -0.22, 0.4, 0);
    this.limb(lShoulder, 'leftUpperArm', 0.28, 0.06, -1);
    const lElbow = this.joint(lShoulder, 'leftLowerArm', 0, -0.28, 0);
    this.limb(lElbow, 'leftLowerArm', 0.26, 0.05, -1);
    const lWrist = this.joint(lElbow, 'leftHand', 0, -0.26, 0);
    this.part(lWrist, 'leftHand', new THREE.BoxGeometry(0.07, 0.13, 0.05), 0, -0.06, 0);

    const rShoulder = this.joint(spine, 'rightUpperArm', 0.22, 0.4, 0);
    this.limb(rShoulder, 'rightUpperArm', 0.28, 0.06, -1);
    const rElbow = this.joint(rShoulder, 'rightLowerArm', 0, -0.28, 0);
    this.limb(rElbow, 'rightLowerArm', 0.26, 0.05, -1);
    const rWrist = this.joint(rElbow, 'rightHand', 0, -0.26, 0);
    this.part(rWrist, 'rightHand', new THREE.BoxGeometry(0.07, 0.13, 0.05), 0, -0.06, 0);

    const lHip = this.joint(hips, 'leftUpperLeg', -0.1, -0.06, 0);
    this.limb(lHip, 'leftUpperLeg', 0.42, 0.08, -1);
    const lKnee = this.joint(lHip, 'leftLowerLeg', 0, -0.42, 0);
    this.limb(lKnee, 'leftLowerLeg', 0.4, 0.07, -1);
    const lAnkle = this.joint(lKnee, 'leftFoot', 0, -0.4, 0);
    this.part(lAnkle, 'leftFoot', new THREE.BoxGeometry(0.1, 0.06, 0.22), 0, -0.03, 0.07);

    const rHip = this.joint(hips, 'rightUpperLeg', 0.1, -0.06, 0);
    this.limb(rHip, 'rightUpperLeg', 0.42, 0.08, -1);
    const rKnee = this.joint(rHip, 'rightLowerLeg', 0, -0.42, 0);
    this.limb(rKnee, 'rightLowerLeg', 0.4, 0.07, -1);
    const rAnkle = this.joint(rKnee, 'rightFoot', 0, -0.4, 0);
    this.part(rAnkle, 'rightFoot', new THREE.BoxGeometry(0.1, 0.06, 0.22), 0, -0.03, 0.07);
  }

  private part(pivot: THREE.Group, jointName: string, geo: THREE.BufferGeometry, ox: number, oy: number, oz: number): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.55, metalness: 0.05 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(ox, oy, oz);
    mesh.userData['jointName'] = jointName;
    pivot.add(mesh);
    this.selectables.push(mesh);
    this.meshByJoint[jointName] = mesh;
    this.geometries.push(geo);
    this.materials.push(mat);
    return mesh;
  }

  /** Tint the selected limb; pass null to clear all highlights. */
  highlight(jointName: string | null): void {
    Object.values(this.meshByJoint).forEach(m => {
      ((m.material as THREE.MeshStandardMaterial).emissive).setHex(0x000000);
    });
    if (jointName && this.meshByJoint[jointName]) {
      ((this.meshByJoint[jointName].material as THREE.MeshStandardMaterial).emissive).setHex(0xd85a30);
    }
  }
}

// ---------------------------------------------------------------------------
// VRM character — wraps a loaded VRM and exposes its humanoid bones through the
// same interface. Posing is done on the normalized bone nodes.
// ---------------------------------------------------------------------------
export class VrmCharacter implements PosableCharacter {
  readonly source = 'vrm' as const;
  readonly selectables: THREE.Object3D[] = [];

  constructor(private vrm: VRM, public displayName: string) {}

  get root(): THREE.Object3D {
    return this.vrm.scene;
  }

  get jointNames(): string[] {
    return JOINT_NAMES.filter(n => !!this.getJoint(n));
  }

  getJoint(name: string): THREE.Object3D | null {
    return this.vrm.humanoid?.getNormalizedBoneNode(name as any) ?? null;
  }

  update(dt: number): void {
    this.vrm.update(dt);
  }

  dispose(): void {
    this.vrm.scene.removeFromParent();
  }
}

// ---------------------------------------------------------------------------
// Generic rigged glTF/GLB character — wraps ANY model that carries a skeleton
// (skinned mesh + bones), not just VRM. Bone names are whatever the artist /
// exporter used (e.g. "mixamorigLeftArm", "spine_01", "Bip01_L_UpperArm"), so
// the joint picker lists them raw. This is what makes arbitrary uploaded
// models (Sketchfab, Blender, Mixamo→GLB) posable.
// ---------------------------------------------------------------------------
export class GltfCharacter implements PosableCharacter {
  readonly source = 'gltf' as const;
  readonly selectables: THREE.Object3D[];
  private boneMap = new Map<string, THREE.Object3D>();

  constructor(
    public root: THREE.Object3D,
    public displayName: string,
    bones: THREE.Object3D[],
    skinnedMeshes: THREE.Object3D[],
  ) {
    bones.forEach(b => {
      if (b.name && !this.boneMap.has(b.name)) this.boneMap.set(b.name, b);
    });
    // Click-selection targets: the skinned meshes (visible geometry). Picking
    // a specific bone on a single skinned mesh is ambiguous, so a click selects
    // the character and the bone is chosen from the dropdown.
    this.selectables = skinnedMeshes.length ? skinnedMeshes : [root];
  }

  get jointNames(): string[] {
    return [...this.boneMap.keys()];
  }

  getJoint(name: string): THREE.Object3D | null {
    return this.boneMap.get(name) ?? null;
  }

  update(_dt: number): void { /* skinning auto-updates from bone matrices */ }

  dispose(): void {
    this.root.removeFromParent();
  }
}
