import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import {
  POSE_PRESETS,
  ProceduralMannequin,
  VrmCharacter,
  GltfCharacter,
  type PosableCharacter,
} from './posable-character';
import {
  emptyScene,
  type CharacterPlacement,
  type ObjectPlacement,
  type StoryboardScene,
  type Vec3,
} from '../model/storyboard-scene';

interface CharacterEntry {
  id: string;
  name: string;
  source: 'mannequin' | 'vrm' | 'gltf';
  url?: string;
  character: PosableCharacter;
}

export type LoadKind = 'vrm' | 'rigged' | 'static';

interface ObjectEntry {
  id: string;
  name: string;
  url: string;
  root: THREE.Object3D;
}

const D2R = THREE.MathUtils.degToRad;
const R2D = THREE.MathUtils.radToDeg;

// Self-contained Three.js engine for the storyboard editor. Knows nothing
// about Angular — the component drives it. Everything the editor saves can be
// reconstructed from serialize(); snapshot() produces the preview frame.
export class StoryboardEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private gizmo!: TransformControls;
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private frameHandle = 0;

  private characters: CharacterEntry[] = [];
  private objects: ObjectEntry[] = [];

  selectedCharacterId: string | null = null;
  selectedJoint: string | null = null;

  /** Fired after selection changes so the UI can refresh sliders. */
  onSelectionChange: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.camera.position.set(1.7, 1.25, 2.6);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 0.9, 0);
    this.controls.enablePan = true;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 12;

    // Rotation gizmo for direct mouse posing of the selected joint.
    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setMode('rotate');
    this.gizmo.setSpace('local');
    this.gizmo.setSize(0.8);
    this.gizmo.addEventListener('dragging-changed', (e: any) => { this.controls.enabled = !e.value; });
    this.gizmo.addEventListener('objectChange', () => this.onSelectionChange?.());
    this.scene.add(this.gizmo.getHelper());

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 1.1));
    const dir = new THREE.DirectionalLight(0xffffff, 1.4);
    dir.position.set(2.5, 4, 3);
    this.scene.add(dir);

    const grid = new THREE.GridHelper(8, 16, 0x8a83c0, 0xcfccea);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    this.scene.add(grid);
  }

  //#region characters & objects

  addMannequin(name = 'Manken'): string {
    const id = crypto.randomUUID();
    const character = new ProceduralMannequin();
    character.selectables.forEach(s => (s.userData['charId'] = id));
    this.scene.add(character.root);
    this.characters.push({ id, name, source: 'mannequin', character });
    this.selectCharacter(id);
    return id;
  }

  // Unified loader for any uploaded model. Auto-detects what it is:
  //   - a real VRM           -> VrmCharacter (humanoid bones)
  //   - any other rigged glTF -> GltfCharacter (raw bones, still posable)
  //   - no skeleton           -> added as a static prop (not posable)
  async loadCharacter(url: string, name = 'Karakter'): Promise<{ id: string; kind: LoadKind; joints: number }> {
    const loader = new GLTFLoader();
    loader.register(parser => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(url);

    // 1) Real VRM?
    const vrm = gltf.userData['vrm'] as VRM | undefined;
    if (vrm) {
      const utils = VRMUtils as any;
      utils.removeUnnecessaryVertices?.(gltf.scene);
      utils.combineSkeletons?.(gltf.scene);
      const id = crypto.randomUUID();
      const character = new VrmCharacter(vrm, name);
      character.root.rotation.y = Math.PI; // face the +Z camera
      this.scene.add(character.root);
      this.characters.push({ id, name, source: 'vrm', url, character });
      this.selectCharacter(id);
      return { id, kind: 'vrm', joints: character.jointNames.length };
    }

    // 2) Generic rig? Gather bones from skinned meshes (preferred) or loose Bone nodes.
    const skinned: THREE.Object3D[] = [];
    const looseBones: THREE.Object3D[] = [];
    gltf.scene.traverse(o => {
      if ((o as any).isSkinnedMesh) skinned.push(o);
      else if ((o as any).isBone) looseBones.push(o);
    });
    const bones: THREE.Object3D[] = [];
    const seen = new Set<THREE.Object3D>();
    (skinned as THREE.SkinnedMesh[]).forEach(sm =>
      sm.skeleton?.bones.forEach(b => { if (!seen.has(b)) { seen.add(b); bones.push(b); } }));
    if (!bones.length) looseBones.forEach(b => bones.push(b));

    if (bones.length) {
      const id = crypto.randomUUID();
      const character = new GltfCharacter(gltf.scene, name, bones, skinned);
      this.fitToGround(gltf.scene, 1.7);
      character.selectables.forEach(s => (s.userData['charId'] = id));
      this.scene.add(gltf.scene);
      this.characters.push({ id, name, source: 'gltf', url, character });
      this.selectCharacter(id);
      return { id, kind: 'rigged', joints: bones.length };
    }

    // 3) No skeleton -> static prop.
    const id = crypto.randomUUID();
    this.fitToGround(gltf.scene);
    this.scene.add(gltf.scene);
    this.objects.push({ id, name, url, root: gltf.scene });
    return { id, kind: 'static', joints: 0 };
  }

  async loadObject(url: string, name = 'Obje'): Promise<string> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    const id = crypto.randomUUID();
    this.fitToGround(gltf.scene);
    this.scene.add(gltf.scene);
    this.objects.push({ id, name, url, root: gltf.scene });
    return id;
  }

  // Center a model over the origin and drop it onto the ground plane (y=0).
  // When targetHeight is given (characters), also rescale to that height so
  // wildly-scaled uploads (tiny or giant) appear at a sane size.
  private fitToGround(root: THREE.Object3D, targetHeight?: number): void {
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    box.getSize(size);
    if (targetHeight && size.y > 0) {
      root.scale.multiplyScalar(targetHeight / size.y);
    }
    const fitted = new THREE.Box3().setFromObject(root);
    const center = new THREE.Vector3();
    fitted.getCenter(center);
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= fitted.min.y;
  }

  get characterList(): { id: string; name: string; source: string }[] {
    return this.characters.map(c => ({ id: c.id, name: c.name, source: c.source }));
  }

  get objectList(): { id: string; name: string }[] {
    return this.objects.map(o => ({ id: o.id, name: o.name }));
  }

  private selected(): CharacterEntry | null {
    return this.characters.find(c => c.id === this.selectedCharacterId) ?? null;
  }

  get selectedJointNames(): string[] {
    return this.selected()?.character.jointNames ?? [];
  }

  //#endregion

  //#region selection & posing

  selectCharacter(id: string | null): void {
    this.selectedCharacterId = id;
    const entry = this.selected();
    const joints = entry?.character.jointNames ?? [];
    if (!this.selectedJoint || !joints.includes(this.selectedJoint)) {
      this.selectedJoint = joints[0] ?? null;
    }
    this.applyHighlight();
    this.updateGizmo();
    this.onSelectionChange?.();
  }

  selectJoint(name: string): void {
    this.selectedJoint = name;
    this.applyHighlight();
    this.updateGizmo();
    this.onSelectionChange?.();
  }

  private applyHighlight(): void {
    this.characters.forEach(c => {
      if (c.character instanceof ProceduralMannequin) {
        c.character.highlight(c.id === this.selectedCharacterId ? this.selectedJoint : null);
      }
    });
  }

  // Attach the rotation gizmo to the currently selected joint's node.
  private updateGizmo(): void {
    const node = this.selectedJoint ? this.selected()?.character.getJoint(this.selectedJoint) : null;
    if (node) this.gizmo.attach(node);
    else this.gizmo.detach();
  }

  /** Screen-space pick (normalized device coords). Selects a limb if hit. */
  raycastSelect(nx: number, ny: number): boolean {
    if (this.gizmo.dragging) return false;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const targets = this.characters.flatMap(c => c.character.selectables);
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    if (!hit) return false;

    // Walk up to the nearest node tagged with a joint or character id.
    let obj: THREE.Object3D | null = hit.object;
    while (obj && !obj.userData['jointName'] && !obj.userData['charId']) {
      obj = obj.parent;
    }
    if (!obj) return false;

    if (obj.userData['jointName']) {
      this.selectedCharacterId = obj.userData['charId'] ?? this.selectedCharacterId;
      this.selectedJoint = obj.userData['jointName'];
      this.applyHighlight();
      this.onSelectionChange?.();
      return true;
    }
    // Rigged glTF: a click selects the character; bone chosen via dropdown.
    this.selectCharacter(obj.userData['charId']);
    return true;
  }

  getJointRotationDeg(jointName: string): Vec3 {
    const node = this.selected()?.character.getJoint(jointName);
    if (!node) return [0, 0, 0];
    return [Math.round(R2D(node.rotation.x)), Math.round(R2D(node.rotation.y)), Math.round(R2D(node.rotation.z))];
  }

  setJointAxisDeg(jointName: string, axis: 0 | 1 | 2, deg: number): void {
    const node = this.selected()?.character.getJoint(jointName);
    if (!node) return;
    const e = node.rotation;
    const rad = D2R(deg);
    if (axis === 0) e.x = rad; else if (axis === 1) e.y = rad; else e.z = rad;
  }

  applyPreset(presetKey: string): void {
    const entry = this.selected();
    if (!entry) return;
    const preset = POSE_PRESETS[presetKey] ?? {};
    if (presetKey === 'rest') {
      entry.character.jointNames.forEach(n => entry.character.getJoint(n)?.rotation.set(0, 0, 0));
    } else {
      // Only touch the joints this preset defines, so a rig whose bones are
      // named differently (e.g. a Mixamo GLB) is left intact rather than
      // collapsing — humanoid joint names simply won't resolve and are skipped.
      Object.keys(preset).forEach(jn => {
        const node = entry.character.getJoint(jn);
        if (node) {
          const [x, y, z] = preset[jn];
          node.rotation.set(D2R(x), D2R(y), D2R(z));
        }
      });
    }
    this.onSelectionChange?.();
  }

  //#endregion

  //#region serialize / load / snapshot

  serialize(): StoryboardScene {
    const characters: CharacterPlacement[] = this.characters.map(entry => {
      const root = entry.character.root;
      const pose: Record<string, Vec3> = {};
      entry.character.jointNames.forEach(jn => {
        const node = entry.character.getJoint(jn);
        if (!node) return;
        const e: Vec3 = [Math.round(R2D(node.rotation.x)), Math.round(R2D(node.rotation.y)), Math.round(R2D(node.rotation.z))];
        if (e[0] || e[1] || e[2]) pose[jn] = e;
      });
      return {
        id: entry.id,
        name: entry.name,
        source: entry.source,
        url: entry.url,
        position: [round(root.position.x), round(root.position.y), round(root.position.z)],
        rotation: [Math.round(R2D(root.rotation.x)), Math.round(R2D(root.rotation.y)), Math.round(R2D(root.rotation.z))],
        scale: round(root.scale.x),
        pose,
      };
    });

    const objects: ObjectPlacement[] = this.objects.map(o => ({
      id: o.id,
      name: o.name,
      url: o.url,
      position: [round(o.root.position.x), round(o.root.position.y), round(o.root.position.z)],
      rotation: [Math.round(R2D(o.root.rotation.x)), Math.round(R2D(o.root.rotation.y)), Math.round(R2D(o.root.rotation.z))],
      scale: round(o.root.scale.x),
    }));

    return {
      version: 1,
      characters,
      objects,
      camera: {
        position: [round(this.camera.position.x), round(this.camera.position.y), round(this.camera.position.z)],
        target: [round(this.controls.target.x), round(this.controls.target.y), round(this.controls.target.z)],
      },
    };
  }

  async load(scene: StoryboardScene): Promise<void> {
    this.clearScene();
    for (const c of scene.characters) {
      if (c.source === 'mannequin' || !c.url) {
        const id = this.addMannequin(c.name);
        const entry = this.characters.find(e => e.id === id)!;
        this.applyTransform(entry.character.root, c.position, c.rotation, c.scale);
        this.applyPose(entry, c.pose);
        continue;
      }
      const res = await this.loadCharacter(c.url, c.name);
      if (res.kind === 'static') {
        const obj = this.objects.find(o => o.id === res.id);
        if (obj) this.applyTransform(obj.root, c.position, c.rotation, c.scale);
      } else {
        const entry = this.characters.find(e => e.id === res.id);
        if (entry) {
          this.applyTransform(entry.character.root, c.position, c.rotation, c.scale);
          this.applyPose(entry, c.pose);
        }
      }
    }
    for (const o of scene.objects) {
      const id = await this.loadObject(o.url, o.name);
      const entry = this.objects.find(e => e.id === id)!;
      this.applyTransform(entry.root, o.position, o.rotation, o.scale);
    }
    this.camera.position.set(...scene.camera.position);
    this.controls.target.set(...scene.camera.target);
    this.controls.update();
    this.selectCharacter(this.characters[0]?.id ?? null);
  }

  /** Render once and capture the frame as a PNG data URL. */
  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private applyTransform(root: THREE.Object3D, p: Vec3, r: Vec3, s: number): void {
    root.position.set(...p);
    root.rotation.set(D2R(r[0]), D2R(r[1]), D2R(r[2]));
    root.scale.setScalar(s || 1);
  }

  private applyPose(entry: CharacterEntry, pose: Record<string, Vec3>): void {
    Object.keys(pose).forEach(jn => {
      const node = entry.character.getJoint(jn);
      if (node) {
        const [x, y, z] = pose[jn];
        node.rotation.set(D2R(x), D2R(y), D2R(z));
      }
    });
  }

  private clearScene(): void {
    this.gizmo.detach();
    this.characters.forEach(c => c.character.dispose());
    this.objects.forEach(o => o.root.removeFromParent());
    this.characters = [];
    this.objects = [];
    this.selectedCharacterId = null;
    this.selectedJoint = null;
  }

  //#endregion

  //#region lifecycle

  start(): void {
    const tick = () => {
      this.frameHandle = requestAnimationFrame(tick);
      const dt = this.clock.getDelta();
      this.controls.update();
      this.characters.forEach(c => c.character.update(dt));
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    cancelAnimationFrame(this.frameHandle);
    this.clearScene();
    this.gizmo.detach();
    this.gizmo.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }

  //#endregion
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}
