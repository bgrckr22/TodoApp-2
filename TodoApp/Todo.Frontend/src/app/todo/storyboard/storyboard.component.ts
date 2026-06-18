import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  Inject,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { StoryboardEngine } from './engine/storyboard-engine';
import { JOINT_LABELS, POSE_PRESETS, PRESET_LABELS } from './engine/posable-character';
import { StoryboardService } from './service/storyboard.service';
import { emptyScene } from './model/storyboard-scene';

@Component({
  selector: 'app-storyboard',
  templateUrl: './storyboard.component.html',
  styleUrls: ['./storyboard.component.scss'],
})
export class StoryboardComponent implements AfterViewInit, OnDestroy {
  @ViewChild('viewport', { static: false }) viewportRef!: ElementRef<HTMLDivElement>;
  @ViewChild('canvas', { static: false }) canvasRef!: ElementRef<HTMLCanvasElement>;

  private engine?: StoryboardEngine;
  private readonly isBrowser: boolean;
  private resizeObserver?: ResizeObserver;

  storyboardId = 'local';
  name = 'Yeni storyboard';

  characters: { id: string; name: string; source: string }[] = [];
  jointNames: string[] = [];
  selectedCharacterId: string | null = null;
  selectedJoint: string | null = null;

  sliders = { x: 0, y: 0, z: 0 };
  poseJson = '{ }';
  statusMsg = '';
  panelOpen = true;

  readonly jointLabels = JOINT_LABELS;
  readonly presetKeys = Object.keys(POSE_PRESETS);
  readonly presetLabels = PRESET_LABELS;

  constructor(
    @Inject(PLATFORM_ID) platformId: object,
    private zone: NgZone,
    private route: ActivatedRoute,
    private storyboardService: StoryboardService,
  ) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    this.storyboardId = this.route.snapshot.paramMap.get('id') ?? 'local';

    const engine = new StoryboardEngine(this.canvasRef.nativeElement);
    this.engine = engine;
    engine.onSelectionChange = () => this.zone.run(() => this.refreshFromEngine());

    this.resizeToContainer();
    this.zone.runOutsideAngular(() => engine.start());

    // Re-fit the canvas whenever the viewport changes size (window resize,
    // panel collapse, layout shifts).
    this.resizeObserver = new ResizeObserver(() => this.resizeToContainer());
    this.resizeObserver.observe(this.viewportRef.nativeElement);

    const saved = this.storyboardService.loadLocal(this.storyboardId);
    if (saved) {
      this.name = saved.name;
      engine.load(saved.scene).then(() => this.refreshFromEngine());
    } else {
      engine.addMannequin('Manken 1');
      this.refreshFromEngine();
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.engine?.dispose();
  }

  togglePanel(): void {
    this.panelOpen = !this.panelOpen;
    setTimeout(() => this.resizeToContainer(), 220);
  }

  //#region scene building

  addMannequin(): void {
    this.engine?.addMannequin(`Manken ${this.characters.length + 1}`);
    this.refreshFromEngine();
  }

  onModelSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.engine) return;
    const url = URL.createObjectURL(file);
    this.status('Model yükleniyor…');
    this.engine.loadCharacter(url, file.name)
      .then(res => {
        this.refreshFromEngine();
        if (res.kind === 'static') this.status('Model rigsiz (0 kemik) — obje olarak eklendi, pozlanamaz.');
        else if (res.kind === 'vrm') this.status(`VRM karakter yüklendi — ${res.joints} eklem.`);
        else this.status(`Rigli model yüklendi — ${res.joints} kemik bulundu. EKLEM listesinden seçip büküp pozla.`);
      })
      .catch(err => this.status('Yüklenemedi: ' + (err?.message ?? err)));
    input.value = '';
  }

  onObjectSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.engine) return;
    const url = URL.createObjectURL(file);
    this.status('Obje yükleniyor…');
    this.engine.loadObject(url, file.name)
      .then(() => { this.refreshFromEngine(); this.status('Obje eklendi.'); })
      .catch(err => this.status('Obje yüklenemedi: ' + err?.message));
  }

  //#endregion

  //#region selection & posing

  onCharacterChange(id: string): void {
    this.engine?.selectCharacter(id);
  }

  onJointChange(name: string): void {
    this.engine?.selectJoint(name);
  }

  onSlider(axis: 0 | 1 | 2, value: number): void {
    if (!this.engine || !this.selectedJoint) return;
    this.engine.setJointAxisDeg(this.selectedJoint, axis, value);
    if (axis === 0) this.sliders.x = value;
    else if (axis === 1) this.sliders.y = value;
    else this.sliders.z = value;
    this.updatePoseJson();
  }

  applyPreset(key: string): void {
    this.engine?.applyPreset(key);
    this.refreshFromEngine();
  }

  onPointerDown(event: PointerEvent): void {
    if (!this.engine) return;
    const canvas = this.canvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.engine.raycastSelect(nx, ny);
  }

  //#endregion

  //#region save / export

  save(): void {
    if (!this.engine) return;
    const scene = this.engine.serialize();
    const previewDataUrl = this.engine.snapshot();
    this.storyboardService.saveLocal(this.storyboardId, { name: this.name, scene, previewDataUrl });
    this.status('Kaydedildi (yerel). Backend bağlanınca sunucuya gidecek.');
  }

  exportJson(): void {
    if (!this.engine) return;
    this.storyboardService.downloadScene(this.name, this.engine.serialize());
  }

  exportPng(): void {
    if (!this.engine) return;
    this.storyboardService.downloadPreview(this.name, this.engine.snapshot());
  }

  //#endregion

  @HostListener('window:resize')
  onResize(): void {
    this.resizeToContainer();
  }

  private resizeToContainer(): void {
    if (!this.engine || !this.viewportRef) return;
    const el = this.viewportRef.nativeElement;
    this.engine.resize(el.clientWidth, el.clientHeight);
  }

  private refreshFromEngine(): void {
    if (!this.engine) return;
    this.characters = this.engine.characterList;
    this.jointNames = this.engine.selectedJointNames;
    this.selectedCharacterId = this.engine.selectedCharacterId;
    this.selectedJoint = this.engine.selectedJoint;
    if (this.selectedJoint) {
      const [x, y, z] = this.engine.getJointRotationDeg(this.selectedJoint);
      this.sliders = { x, y, z };
    }
    this.updatePoseJson();
  }

  private updatePoseJson(): void {
    if (!this.engine) return;
    this.poseJson = JSON.stringify(this.engine.serialize().characters.map(c => ({ name: c.name, pose: c.pose })), null, 2);
  }

  private status(msg: string): void {
    this.statusMsg = msg;
  }
}
