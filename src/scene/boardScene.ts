import gsap from 'gsap';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Color, PieceSymbol, Square } from 'chess.js';
import {
  PIECE_HEIGHT_BY_TYPE,
  PIECE_UNICODE_BY_TYPE,
  TEAMS,
} from '../data/teams.ts';
import type { ActivePieceInstance } from '../types.ts';
import {
  buildCaptureTimeline,
  buildMovementTimeline,
  defaultFacingY,
  type AnimatablePiece3D,
  type ClipPlayOptions,
} from './captureAnimations.ts';

const TILE_SIZE = 1.16;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const MODEL_BASE_HEIGHT = 1.9; // Normalized height of all rigged GLBs in meters

interface PieceEntity extends AnimatablePiece3D {
  data: ActivePieceInstance;
  frontTex: THREE.Texture | null;
  backTex: THREE.Texture | null;
  showingBack: boolean;
  planeMat: THREE.MeshBasicMaterial | null;
  rankBadgeMesh: THREE.Mesh;
  benchIndex: number;
  modelContainer: THREE.Group;
  hitBoxMesh: THREE.Mesh;
  mixer: THREE.AnimationMixer | null;
  currentAction: THREE.AnimationAction | null;
  currentClipName: string;
  desiredClip: { name: string; opts?: ClipPlayOptions };
  loadedGlbUrl?: string;
}

export class BoardScene {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private boardGroup = new THREE.Group();
  private highlightGroup = new THREE.Group();
  private piecesGroup = new THREE.Group();
  private fxGroup = new THREE.Group();

  private tileMeshes: Map<Square, THREE.Mesh> = new Map();
  private activeTargetSquares: Set<Square> = new Set();
  private pieceEntities: Map<string, PieceEntity> = new Map();

  private textureCache: Map<string, THREE.Texture> = new Map();
  private textureLoader = new THREE.TextureLoader();
  private gltfLoader = new GLTFLoader();
  private glbTemplateCache: Map<string, Promise<THREE.Group>> = new Map();
  private sharedClips: Map<string, THREE.AnimationClip> = new Map();
  private sharedClipsPromise: Promise<void>;

  private activeTimeline: gsap.core.Timeline | null = null;
  private checkKingUid: string | null = null;
  private celebratingColor: Color | null = null;
  private clock = new THREE.Clock();
  private rafId = 0;

  public onSquareClicked: ((sq: Square) => void) | null = null;
  public onPieceHovered: ((piece: ActivePieceInstance | null) => void) | null =
    null;
  public onAnimationStateChange: ((playing: boolean) => void) | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f172a');
    this.scene.fog = new THREE.FogExp2('#0f172a', 0.015);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 130);
    this.camera.position.set(0, 9.6, 11.4);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 23.0;
    this.controls.target.set(0, 0.45, 0);

    this.setupLighting();
    this.buildBoardAndBenches();

    this.scene.add(this.boardGroup);
    this.scene.add(this.highlightGroup);
    this.scene.add(this.piecesGroup);
    this.scene.add(this.fxGroup);

    this.sharedClipsPromise = this.loadSharedAnimationLibrary();

    this.bindEvents();
    this.animate();
  }

  private async loadSharedAnimationLibrary(): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync('./modelos/animations.glb');
      for (const clip of gltf.animations) {
        this.sharedClips.set(clip.name, clip);
      }
      // Start desired clips on any 3D entities that finished loading before animations.glb
      for (const ent of this.pieceEntities.values()) {
        if (ent.mixer) {
          this.applyClipToEntity(
            ent,
            ent.desiredClip.name,
            ent.desiredClip.opts
          );
        }
      }
    } catch (err) {
      console.error('Failed to load shared 3D animations.glb:', err);
    }
  }

  private loadGlbTemplate(url: string): Promise<THREE.Group> {
    const cached = this.glbTemplateCache.get(url);
    if (cached) return cached;

    const promise = this.gltfLoader.loadAsync(url).then((gltf) => {
      gltf.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = false; // Important for SkinnedMesh animations!
        }
      });
      return gltf.scene;
    });

    this.glbTemplateCache.set(url, promise);
    return promise;
  }

  private setupLighting(): void {
    const ambient = new THREE.AmbientLight('#fff9f0', 1.35);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight('#e0f2fe', '#334155', 0.95);
    this.scene.add(hemi);

    const mainLight = new THREE.DirectionalLight('#fff7ed', 2.1);
    mainLight.position.set(7, 15, 9);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.set(2048, 2048);
    mainLight.shadow.camera.near = 1;
    mainLight.shadow.camera.far = 40;
    const d = 11.5;
    mainLight.shadow.camera.left = -d;
    mainLight.shadow.camera.right = d;
    mainLight.shadow.camera.top = d;
    mainLight.shadow.camera.bottom = -d;
    mainLight.shadow.bias = -0.0005;
    this.scene.add(mainLight);

    const frontFill = new THREE.DirectionalLight('#fef3c7', 0.9);
    frontFill.position.set(-5, 9, 11);
    this.scene.add(frontFill);

    const backRim = new THREE.DirectionalLight('#93c5fd', 1.0);
    backRim.position.set(-7, 10, -11);
    this.scene.add(backRim);
  }

  public squareToWorld(sq: Square): THREE.Vector3 {
    const col = FILES.indexOf(sq[0]);
    const row = parseInt(sq[1], 10) - 1;
    const x = (col - 3.5) * TILE_SIZE;
    const z = (3.5 - row) * TILE_SIZE;
    return new THREE.Vector3(x, 0, z);
  }

  public getBenchSeatWorld(victimColor: Color, seatIdx: number): THREE.Vector3 {
    const side = victimColor === 'b' ? -1 : 1;
    const tier = seatIdx < 8 ? 0 : 1;
    const idxInRow = seatIdx % 8;
    const x = side * (6.25 + tier * 1.05);
    const y = 0.22 + tier * 0.42;
    const z = (idxInRow - 3.5) * 1.06;
    return new THREE.Vector3(x, y, z);
  }

  private buildBoardAndBenches(): void {
    const boardSpan = TILE_SIZE * 8;
    const frameSpan = boardSpan + 1.3;

    const tableGeo = new THREE.CylinderGeometry(11.8, 12.6, 0.5, 64);
    const tableMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.68,
      metalness: 0.16,
    });
    const tableMesh = new THREE.Mesh(tableGeo, tableMat);
    tableMesh.position.y = -0.58;
    tableMesh.receiveShadow = true;
    this.boardGroup.add(tableMesh);

    const frameGeo = new THREE.BoxGeometry(frameSpan, 0.37, frameSpan);
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#4a2511',
      roughness: 0.42,
      metalness: 0.08,
    });
    const frameMesh = new THREE.Mesh(frameGeo, frameMat);
    // Top at y = -0.040 (strictly below trimMesh and tiles to prevent Z-fighting)
    frameMesh.position.y = -0.225;
    frameMesh.receiveShadow = true;
    frameMesh.castShadow = true;
    this.boardGroup.add(frameMesh);

    const trimGeo = new THREE.BoxGeometry(
      boardSpan + 0.18,
      0.36,
      boardSpan + 0.18
    );
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#d4af37',
      roughness: 0.32,
      metalness: 0.65,
    });
    const trimMesh = new THREE.Mesh(trimGeo, trimMat);
    // Top at y = -0.020 (2cm strictly below the y = 0.000 top of the 64 tiles — zero Z-fighting!)
    trimMesh.position.y = -0.2;
    this.boardGroup.add(trimMesh);

    const lightMat = new THREE.MeshStandardMaterial({
      color: '#f3e5ab',
      roughness: 0.38,
      metalness: 0.04,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: '#8b5a2b',
      roughness: 0.45,
      metalness: 0.06,
    });
    const tileGeo = new THREE.BoxGeometry(
      TILE_SIZE * 0.992,
      0.12,
      TILE_SIZE * 0.992
    );

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = `${FILES[col]}${row + 1}` as Square;
        const isLight = (col + row) % 2 === 1;
        const mesh = new THREE.Mesh(tileGeo, isLight ? lightMat : darkMat);
        const pos = this.squareToWorld(sq);
        mesh.position.set(pos.x, -0.06, pos.z);
        mesh.receiveShadow = true;
        mesh.userData = { square: sq };
        this.boardGroup.add(mesh);
        this.tileMeshes.set(sq, mesh);
      }
    }

    for (let i = 0; i < 8; i++) {
      const fileChar = FILES[i].toUpperCase();
      const rankChar = String(i + 1);
      const x = (i - 3.5) * TILE_SIZE;
      const z = (3.5 - i) * TILE_SIZE;
      const edgeOffset = boardSpan / 2 + 0.36;

      this.boardGroup.add(this.makeCoordLabel(fileChar, x, -0.036, edgeOffset, 0));
      this.boardGroup.add(
        this.makeCoordLabel(fileChar, x, -0.036, -edgeOffset, Math.PI)
      );
      this.boardGroup.add(this.makeCoordLabel(rankChar, -edgeOffset, -0.036, z, 0));
      this.boardGroup.add(
        this.makeCoordLabel(rankChar, edgeOffset, -0.036, z, 0)
      );
    }

    this.buildSideBench(-1, 'BANCA DE GOLPEADOS');
    this.buildSideBench(1, 'BANCA DE GOLPEADOS');
  }

  private buildSideBench(side: -1 | 1, labelText: string): void {
    const benchGroup = new THREE.Group();
    const plankMat = new THREE.MeshStandardMaterial({
      color: '#5c3317',
      roughness: 0.55,
      metalness: 0.08,
    });
    const supportMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.5,
      metalness: 0.4,
    });

    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 8.8), plankMat);
    p1.position.set(side * 6.25, 0.11, 0);
    p1.castShadow = true;
    p1.receiveShadow = true;
    benchGroup.add(p1);

    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.64, 8.8), plankMat);
    p2.position.set(side * 7.3, 0.32, 0);
    p2.castShadow = true;
    p2.receiveShadow = true;
    benchGroup.add(p2);

    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.15, 8.9),
      supportMat
    );
    rail.position.set(side * 7.82, 0.62, 0);
    benchGroup.add(rail);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 512, 64);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 56);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`🤕 ${labelText} 💫`, 256, 33);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 0.52),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    signMesh.position.set(side * 7.82, 1.32, 0);
    signMesh.rotation.y = side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5;
    benchGroup.add(signMesh);

    this.boardGroup.add(benchGroup);
  }

  private makeCoordLabel(
    text: string,
    x: number,
    y: number,
    z: number,
    rotZ: number
  ): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 32, 34);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.42),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotZ;
    mesh.position.set(x, y, z);
    return mesh;
  }

  private loadPieceTexture(
    url: string,
    onImageReady?: (w: number, h: number) => void
  ): THREE.Texture {
    const cached = this.textureCache.get(url);
    if (cached) {
      if (cached.image && onImageReady) {
        onImageReady(cached.image.width, cached.image.height);
      }
      return cached;
    }
    const tex = this.textureLoader.load(url, (loaded) => {
      if (loaded.image && onImageReady) {
        onImageReady(loaded.image.width, loaded.image.height);
      }
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    this.textureCache.set(url, tex);
    return tex;
  }

  private makeRankBadgeTexture(
    type: PieceSymbol,
    rankLabel: string,
    bgColor: string,
    isWhiteSide: boolean
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = isWhiteSide ? '#fffbeb' : '#0f172a';
    ctx.beginPath();
    ctx.roundRect(4, 4, 152, 56, 22);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = bgColor;
    ctx.stroke();

    ctx.fillStyle = isWhiteSide ? '#0f172a' : '#f8fafc';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${PIECE_UNICODE_BY_TYPE[type]} ${rankLabel.toUpperCase()}`,
      80,
      34
    );

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createDizzyHalo(): THREE.Group {
    const halo = new THREE.Group();
    const starCanvas = document.createElement('canvas');
    starCanvas.width = 64;
    starCanvas.height = 64;
    const ctx = starCanvas.getContext('2d')!;
    ctx.font = '48px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⭐', 32, 34);
    const starTex = new THREE.CanvasTexture(starCanvas);
    starTex.colorSpace = THREE.SRGBColorSpace;

    const bandCanvas = document.createElement('canvas');
    bandCanvas.width = 64;
    bandCanvas.height = 64;
    const bctx = bandCanvas.getContext('2d')!;
    bctx.font = '44px system-ui, sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText('🤕', 32, 34);
    const bandTex = new THREE.CanvasTexture(bandCanvas);
    bandTex.colorSpace = THREE.SRGBColorSpace;

    const count = 4;
    const radius = 0.34;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: i === 0 ? bandTex : starTex,
          transparent: true,
          depthTest: false,
        })
      );
      sprite.scale.set(0.3, 0.3, 1);
      sprite.position.set(Math.cos(ang) * radius, 0, Math.sin(ang) * radius);
      halo.add(sprite);
    }
    halo.visible = false;
    return halo;
  }

  private createFrozenSeal(): THREE.Group {
    const grp = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(0.5, 0.055, 12, 32);
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.7,
      roughness: 0.2,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    grp.add(ring);

    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0369a1';
    ctx.beginPath();
    ctx.roundRect(4, 4, 212, 56, 14);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧊 PROMESA', 110, 34);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    sp.scale.set(0.85, 0.26, 1);
    sp.position.y = 0.55;
    grp.add(sp);
    grp.visible = false;
    return grp;
  }

  private applyClipToEntity(
    ent: PieceEntity,
    clipName: string,
    opts?: ClipPlayOptions
  ): void {
    ent.desiredClip = { name: clipName, opts };
    if (!ent.mixer) return;
    const clip = this.sharedClips.get(clipName);
    if (!clip) return;

    const loop = opts?.loop ?? true;
    const timeScale = opts?.timeScale ?? 1.0;
    const fadeIn = opts?.fadeIn ?? 0.15;
    const clamp = opts?.clampWhenFinished ?? !loop;

    if (ent.currentClipName === clipName && ent.currentAction && loop) {
      ent.currentAction.timeScale = timeScale;
      return;
    }

    const nextAction = ent.mixer.clipAction(clip);
    nextAction.reset();
    nextAction.setLoop(
      loop ? THREE.LoopRepeat : THREE.LoopOnce,
      loop ? Infinity : 1
    );
    nextAction.clampWhenFinished = clamp;
    nextAction.timeScale = timeScale;
    if (opts?.startAt !== undefined) {
      nextAction.time = opts.startAt;
    } else if (clipName === 'Idle' || clipName === 'BenchDazed') {
      nextAction.time = Math.random() * clip.duration;
    }

    if (ent.currentAction && ent.currentAction !== nextAction) {
      ent.currentAction.fadeOut(fadeIn);
    }
    nextAction.fadeIn(fadeIn).play();
    ent.currentAction = nextAction;
    ent.currentClipName = clipName;
  }

  private attach3DModelToEntity(ent: PieceEntity, glbUrl: string): void {
    ent.loadedGlbUrl = glbUrl;
    this.loadGlbTemplate(glbUrl)
      .then(async (template) => {
        // Guard against stale async load after promotion
        if (ent.loadedGlbUrl !== glbUrl) return;
        await this.sharedClipsPromise;

        while (ent.modelContainer.children.length > 0) {
          ent.modelContainer.remove(ent.modelContainer.children[0]);
        }
        if (ent.mixer) {
          ent.mixer.stopAllAction();
          ent.mixer = null;
        }

        const cloned = SkeletonUtils.clone(template) as THREE.Group;
        const s = ent.height / MODEL_BASE_HEIGHT;
        cloned.scale.set(s, s, s);
        cloned.traverse((c) => {
          c.userData = { ...c.userData, pieceUid: ent.uid };
        });
        ent.modelContainer.add(cloned);

        // Hide 2D fallback billboard if any
        ent.planeMesh.visible = false;
        ent.is3DModel = true;

        ent.mixer = new THREE.AnimationMixer(cloned);
        ent.currentAction = null;
        ent.currentClipName = '';
        this.applyClipToEntity(
          ent,
          ent.desiredClip.name,
          ent.desiredClip.opts
        );
        // Evaluate immediately so character starts in Idle stance rather than T-pose frame 0
        ent.mixer.update(0.016);
      })
      .catch((err) => {
        console.warn(`Fallback to billboard for ${glbUrl}:`, err);
      });
  }

  private createPieceEntity(
    piece: ActivePieceInstance,
    sameTeamsMirror: boolean
  ): PieceEntity {
    const team = TEAMS[piece.teamId];
    const root = new THREE.Group();
    root.userData = { pieceUid: piece.uid };

    let baseColorHex = team.primaryColor;
    if (sameTeamsMirror && piece.color === 'b') {
      baseColorHex = team.secondaryColor;
    }
    const baseHeight = 0.14;
    const baseGeo = new THREE.CylinderGeometry(0.42, 0.47, baseHeight, 32);
    const baseMat = new THREE.MeshStandardMaterial({
      color: baseColorHex,
      roughness: 0.35,
      metalness: 0.2,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = baseHeight / 2;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    baseMesh.userData = { pieceUid: piece.uid };
    root.add(baseMesh);

    const rimGeo = new THREE.TorusGeometry(0.445, 0.032, 12, 32);
    const rimMat = new THREE.MeshStandardMaterial({
      color: piece.color === 'w' ? '#fde68a' : '#0f172a',
      roughness: 0.25,
      metalness: 0.7,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = baseHeight;
    root.add(rimMesh);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = baseHeight;
    root.add(bodyPivot);

    // True 3D facing holder (rotates 3D model in world Y)
    const facingHolder = new THREE.Group();
    facingHolder.rotation.y = defaultFacingY(piece.color);
    bodyPivot.add(facingHolder);

    const modelContainer = new THREE.Group();
    facingHolder.add(modelContainer);

    const height = PIECE_HEIGHT_BY_TYPE[piece.type];

    // Invisible cylindrical click/hover collider for fast, accurate 3D picking on SkinnedMesh!
    const hitBoxMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.32, height, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBoxMesh.position.y = height / 2;
    hitBoxMesh.userData = { pieceUid: piece.uid, isHitBox: true };
    bodyPivot.add(hitBoxMesh);

    // Camera-facing holder for rank badge (and 2D cutout fallback for teams without GLBs yet)
    const billboardHolder = new THREE.Group();
    bodyPivot.add(billboardHolder);

    const planeGeo = new THREE.PlaneGeometry(height * 0.34, height);
    let planeMat: THREE.MeshBasicMaterial | null = null;
    let frontTex: THREE.Texture | null = null;
    let backTex: THREE.Texture | null = null;

    const planeMesh = new THREE.Mesh(planeGeo);
    planeMesh.position.y = height / 2;
    planeMesh.userData = { pieceUid: piece.uid };

    if (!piece.modelGlb) {
      planeMat = new THREE.MeshBasicMaterial({
        transparent: true,
        alphaTest: 0.08,
        side: THREE.DoubleSide,
      });
      planeMesh.material = planeMat;
      const updateAspect = (imgW: number, imgH: number) => {
        if (!imgW || !imgH) return;
        const curH = PIECE_HEIGHT_BY_TYPE[entity.data.type];
        const w = curH * (imgW / imgH);
        planeMesh.geometry.dispose();
        planeMesh.geometry = new THREE.PlaneGeometry(w, curH);
        planeMesh.position.y = curH / 2;
      };
      frontTex = this.loadPieceTexture(piece.frontImg, updateAspect);
      backTex = this.loadPieceTexture(piece.backImg);
      planeMat.map = frontTex;
    } else {
      planeMesh.visible = false;
    }
    billboardHolder.add(planeMesh);

    const badgeTex = this.makeRankBadgeTexture(
      piece.type,
      piece.rankLabel,
      baseColorHex,
      piece.color === 'w'
    );
    const rankBadgeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.21),
      new THREE.MeshBasicMaterial({
        map: badgeTex,
        transparent: true,
        alphaTest: 0.08,
        depthTest: true,
      })
    );
    rankBadgeMesh.position.set(0, 0.16, 0.49);
    rankBadgeMesh.rotation.x = -0.38;
    billboardHolder.add(rankBadgeMesh);

    const dizzyGroup = this.createDizzyHalo();
    dizzyGroup.position.y = height + 0.16;
    bodyPivot.add(dizzyGroup);

    const frozenGroup = this.createFrozenSeal();
    root.add(frozenGroup);

    const entity: PieceEntity = {
      uid: piece.uid,
      color: piece.color,
      is3DModel: Boolean(piece.modelGlb),
      data: { ...piece },
      root,
      bodyPivot,
      facingHolder,
      modelContainer,
      hitBoxMesh,
      billboardHolder,
      planeMesh,
      planeMat,
      frontTex,
      backTex,
      showingBack: false,
      rankBadgeMesh,
      dizzyGroup,
      frozenGroup,
      height,
      extraSpinY: 0,
      isOnBench: false,
      benchIndex: -1,
      mixer: null,
      currentAction: null,
      currentClipName: '',
      desiredClip: { name: 'Idle', opts: { loop: true } },
      playClip: (name: string, opts?: ClipPlayOptions) => {
        this.applyClipToEntity(entity, name, opts);
      },
    };

    if (piece.modelGlb) {
      this.attach3DModelToEntity(entity, piece.modelGlb);
    }

    return entity;
  }

  public syncFullState(opts: {
    pieceBySquare: Map<Square, ActivePieceInstance>;
    capturedW: ActivePieceInstance[];
    capturedB: ActivePieceInstance[];
    sameTeamsMirror: boolean;
    frozenSquare: Square | null;
    checkKingSquare: Square | null;
  }): void {
    this.skipCurrentAnimation();
    this.celebratingColor = null;

    const activeUids = new Set<string>();
    for (const p of opts.pieceBySquare.values()) activeUids.add(p.uid);
    for (const p of opts.capturedW) activeUids.add(p.uid);
    for (const p of opts.capturedB) activeUids.add(p.uid);

    for (const [uid, ent] of this.pieceEntities.entries()) {
      if (!activeUids.has(uid)) {
        if (ent.mixer) ent.mixer.stopAllAction();
        this.piecesGroup.remove(ent.root);
        this.pieceEntities.delete(uid);
      }
    }

    const ensureEntity = (p: ActivePieceInstance): PieceEntity => {
      let ent = this.pieceEntities.get(p.uid);
      if (!ent) {
        ent = this.createPieceEntity(p, opts.sameTeamsMirror);
        this.piecesGroup.add(ent.root);
        this.pieceEntities.set(p.uid, ent);
      }
      if (
        ent.data.type !== p.type ||
        ent.data.frontImg !== p.frontImg ||
        ent.data.modelGlb !== p.modelGlb
      ) {
        this.applyEntityAppearanceUpdate(ent, p);
      }
      ent.data = { ...p };
      return ent;
    };

    for (const [sq, p] of opts.pieceBySquare.entries()) {
      const ent = ensureEntity(p);
      const pos = this.squareToWorld(sq);
      ent.isOnBench = false;
      ent.benchIndex = -1;
      ent.dizzyGroup.visible = false;
      ent.frozenGroup.visible = opts.frozenSquare === sq;
      ent.root.position.copy(pos);
      ent.root.scale.set(1, 1, 1);
      ent.bodyPivot.rotation.set(0, 0, 0);
      ent.bodyPivot.scale.set(1, 1, 1);
      ent.facingHolder.rotation.set(0, defaultFacingY(p.color), 0);
      ent.extraSpinY = 0;
      ent.playClip('Idle', { loop: true, fadeIn: 0.1 });
    }

    const placeBenchList = (list: ActivePieceInstance[], color: Color) => {
      list.forEach((p, idx) => {
        const ent = ensureEntity(p);
        const seat = this.getBenchSeatWorld(color, idx);
        ent.isOnBench = true;
        ent.benchIndex = idx;
        ent.dizzyGroup.visible = true;
        ent.frozenGroup.visible = false;
        ent.root.position.copy(seat);
        ent.root.scale.set(0.84, 0.84, 0.84);
        ent.facingHolder.rotation.set(
          0,
          seat.x < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          0
        );
        ent.bodyPivot.rotation.set(
          0,
          0,
          ent.is3DModel ? 0 : seat.x < 0 ? 0.19 : -0.19
        );
        ent.playClip('BenchDazed', { loop: true, timeScale: 0.9, fadeIn: 0.1 });
      });
    };
    placeBenchList(opts.capturedW, 'w');
    placeBenchList(opts.capturedB, 'b');

    if (opts.checkKingSquare) {
      const king = opts.pieceBySquare.get(opts.checkKingSquare);
      this.checkKingUid = king ? king.uid : null;
    } else {
      this.checkKingUid = null;
    }
  }

  private applyEntityAppearanceUpdate(
    ent: PieceEntity,
    updated: ActivePieceInstance
  ): void {
    const newH = PIECE_HEIGHT_BY_TYPE[updated.type];
    ent.height = newH;
    ent.dizzyGroup.position.y = newH + 0.16;
    ent.hitBoxMesh.geometry.dispose();
    ent.hitBoxMesh.geometry = new THREE.CylinderGeometry(0.28, 0.32, newH, 12);
    ent.hitBoxMesh.position.y = newH / 2;

    if (updated.modelGlb) {
      this.attach3DModelToEntity(ent, updated.modelGlb);
    } else if (ent.planeMat) {
      const updateGeo = (imgW: number, imgH: number) => {
        if (!imgW || !imgH) return;
        const w = newH * (imgW / imgH);
        ent.planeMesh.geometry.dispose();
        ent.planeMesh.geometry = new THREE.PlaneGeometry(w, newH);
        ent.planeMesh.position.y = newH / 2;
      };
      ent.frontTex = this.loadPieceTexture(updated.frontImg, updateGeo);
      ent.backTex = this.loadPieceTexture(updated.backImg);
      ent.planeMat.map = ent.showingBack ? ent.backTex : ent.frontTex;
      ent.planeMat.needsUpdate = true;
      ent.planeMesh.visible = true;
    }

    const team = TEAMS[updated.teamId];
    const badgeMat = ent.rankBadgeMesh.material as THREE.MeshBasicMaterial;
    if (badgeMat.map) badgeMat.map.dispose();
    badgeMat.map = this.makeRankBadgeTexture(
      updated.type,
      updated.rankLabel,
      team.primaryColor,
      updated.color === 'w'
    );
    badgeMat.needsUpdate = true;
  }

  public updateHighlights(opts: {
    selectedSquare: Square | null;
    legalMoves: Array<{ to: Square; isCapture: boolean }>;
    lastMove: { from: Square; to: Square } | null;
    checkSquare: Square | null;
    bonoTargets?: Square[];
    primiciaSquares?: { from: Square; to: Square } | null;
    frozenSquare?: Square | null;
  }): void {
    this.activeTargetSquares = new Set<Square>([
      ...opts.legalMoves.map((m) => m.to),
      ...(opts.bonoTargets ?? []),
    ]);
    while (this.highlightGroup.children.length > 0) {
      const child = this.highlightGroup.children[0] as THREE.Mesh;
      this.highlightGroup.remove(child);
    }

    const addFlatPad = (
      sq: Square,
      color: string,
      opacity: number,
      yOffset = 0.008
    ) => {
      const pos = this.squareToWorld(sq);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(TILE_SIZE * 0.94, TILE_SIZE * 0.94),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(pos.x, yOffset, pos.z);
      this.highlightGroup.add(mesh);
    };

    const addRing = (sq: Square, color: string, inner = 0.36, outer = 0.5) => {
      const pos = this.squareToWorld(sq);
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 32),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(pos.x, 0.018, pos.z);
      this.highlightGroup.add(mesh);
    };

    if (opts.lastMove) {
      addFlatPad(opts.lastMove.from, '#f59e0b', 0.35, 0.005);
      addFlatPad(opts.lastMove.to, '#f59e0b', 0.48, 0.006);
    }

    if (opts.primiciaSquares) {
      addFlatPad(opts.primiciaSquares.from, '#fde047', 0.58, 0.012);
      addFlatPad(opts.primiciaSquares.to, '#fde047', 0.65, 0.012);
      addRing(opts.primiciaSquares.to, '#eab308', 0.34, 0.52);
    }

    if (opts.checkSquare) {
      addFlatPad(opts.checkSquare, '#ef4444', 0.65, 0.01);
      addRing(opts.checkSquare, '#dc2626', 0.42, 0.55);
    }

    if (opts.selectedSquare) {
      addFlatPad(opts.selectedSquare, '#38bdf8', 0.52, 0.011);
      addRing(opts.selectedSquare, '#7dd3fc', 0.43, 0.53);
    }

    for (const m of opts.legalMoves) {
      const pos = this.squareToWorld(m.to);
      if (m.isCapture) {
        addRing(m.to, '#ef4444', 0.38, 0.52);
      } else {
        const dot = new THREE.Mesh(
          new THREE.CircleGeometry(0.19, 24),
          new THREE.MeshBasicMaterial({
            color: '#22c55e',
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          })
        );
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(pos.x, 0.018, pos.z);
        this.highlightGroup.add(dot);
      }
    }

    if (opts.bonoTargets) {
      for (const sq of opts.bonoTargets) {
        addFlatPad(sq, '#a855f7', 0.42, 0.014);
        addRing(sq, '#e879f9', 0.36, 0.52);
      }
    }

    for (const ent of this.pieceEntities.values()) {
      ent.frozenGroup.visible =
        !ent.isOnBench &&
        !!opts.frozenSquare &&
        ent.data.currentSquare === opts.frozenSquare;
    }
  }

  public setCheckKing(uid: string | null): void {
    this.checkKingUid = uid;
  }

  public triggerCheckmateVisuals(
    winnerColor: Color,
    loserKingUid: string | null
  ): void {
    this.celebratingColor = winnerColor;
    this.checkKingUid = null;

    for (const ent of this.pieceEntities.values()) {
      if (!ent.isOnBench && ent.data.color === winnerColor) {
        ent.playClip('HappyWalk', { loop: true, timeScale: 1.5, fadeIn: 0.15 });
      }
    }

    if (loserKingUid) {
      const loser = this.pieceEntities.get(loserKingUid);
      if (loser) {
        if (loser.is3DModel) {
          loser.playClip('Dying', {
            loop: false,
            timeScale: 1.2,
            fadeIn: 0.1,
            clampWhenFinished: true,
          });
        } else {
          gsap.to(loser.bodyPivot.rotation, {
            x: 0.42,
            z: 0.32,
            duration: 0.5,
            ease: 'bounce.out',
          });
          gsap.to(loser.bodyPivot.scale, { y: 0.76, x: 1.08, duration: 0.45 });
        }
        loser.dizzyGroup.visible = true;
      }
    }
  }

  public triggerDrawVisuals(
    whiteKingUid: string | null,
    blackKingUid: string | null
  ): void {
    [whiteKingUid, blackKingUid].forEach((uid, idx) => {
      if (!uid) return;
      const ent = this.pieceEntities.get(uid);
      if (!ent) return;
      gsap.to(ent.bodyPivot.rotation, {
        z: idx === 0 ? 0.16 : -0.16,
        x: 0.2,
        duration: 0.4,
        yoyo: true,
        repeat: 1,
      });
    });
  }

  // ==================== ANIMATION ORCHESTRATION ====================

  public isAnimating(): boolean {
    return this.activeTimeline !== null;
  }

  public skipCurrentAnimation(): void {
    if (this.activeTimeline) {
      const tl = this.activeTimeline;
      this.activeTimeline = null;
      tl.progress(1);
      tl.kill();
      this.onAnimationStateChange?.(false);
    }
  }

  private runTimeline(tl: gsap.core.Timeline): Promise<void> {
    this.skipCurrentAnimation();
    this.activeTimeline = tl;
    this.onAnimationStateChange?.(true);

    return new Promise((resolve) => {
      tl.eventCallback('onComplete', () => {
        if (this.activeTimeline === tl) {
          this.activeTimeline = null;
          this.onAnimationStateChange?.(false);
        }
        resolve();
      });
    });
  }

  public async animateStandardMove(opts: {
    mover: ActivePieceInstance;
    moverTypeBeforePromotion: PieceSymbol;
    from: Square;
    to: Square;
    capturedPiece?: ActivePieceInstance;
    capturedSquare?: Square;
    benchSeatIndex?: number;
    rookCastle?: { piece: ActivePieceInstance; from: Square; to: Square };
    promotedTo?: PieceSymbol;
  }): Promise<void> {
    const attackerEnt = this.pieceEntities.get(opts.mover.uid);
    if (!attackerEnt) return;

    attackerEnt.data = { ...opts.mover };
    const fromPos = this.squareToWorld(opts.from);
    const toPos = this.squareToWorld(opts.to);

    let tl: gsap.core.Timeline;

    if (opts.capturedPiece && opts.capturedSquare !== undefined) {
      const victimEnt = this.pieceEntities.get(opts.capturedPiece.uid);
      if (victimEnt) {
        const capPos = this.squareToWorld(opts.capturedSquare);
        const seatIdx = opts.benchSeatIndex ?? 0;
        const benchPos = this.getBenchSeatWorld(
          opts.capturedPiece.color,
          seatIdx
        );

        tl = buildCaptureTimeline({
          attacker: attackerEnt,
          attackerType: opts.moverTypeBeforePromotion,
          victim: victimEnt,
          victimType: opts.capturedPiece.type,
          fromPos,
          capturePos: capPos,
          finalPos: toPos,
          benchPos,
          helpers: {
            spawnComicBurst: (pos, txt, col) =>
              this.spawnComicBurst(pos, txt, col),
            focusCameraOnFight: (t, fp, dur) =>
              this.focusCameraOnFight(t, fp, dur),
          },
          onLandOnBench: () => {
            victimEnt.isOnBench = true;
            victimEnt.benchIndex = seatIdx;
            victimEnt.dizzyGroup.visible = true;
            victimEnt.frozenGroup.visible = false;
            victimEnt.data = { ...opts.capturedPiece! };
          },
        });
      } else {
        tl = buildMovementTimeline(
          attackerEnt,
          opts.moverTypeBeforePromotion,
          fromPos,
          toPos
        );
      }
    } else {
      let castleArg:
        | {
            piece: AnimatablePiece3D;
            fromPos: THREE.Vector3;
            toPos: THREE.Vector3;
          }
        | undefined;
      if (opts.rookCastle) {
        const rookEnt = this.pieceEntities.get(opts.rookCastle.piece.uid);
        if (rookEnt) {
          rookEnt.data = { ...opts.rookCastle.piece };
          castleArg = {
            piece: rookEnt,
            fromPos: this.squareToWorld(opts.rookCastle.from),
            toPos: this.squareToWorld(opts.rookCastle.to),
          };
        }
      }
      tl = buildMovementTimeline(
        attackerEnt,
        opts.moverTypeBeforePromotion,
        fromPos,
        toPos,
        castleArg
      );
    }

    if (opts.promotedTo) {
      tl.to(attackerEnt.root.position, {
        y: 1.4,
        duration: 0.22,
        ease: 'power2.out',
      });
      tl.add(() => {
        this.applyEntityAppearanceUpdate(attackerEnt, opts.mover);
        this.spawnComicBurst(
          toPos.clone().add(new THREE.Vector3(0, 1.8, 0)),
          `¡CORONACIÓN!`,
          '#fde047'
        );
      });
      tl.to(attackerEnt.root.position, {
        y: 0,
        duration: 0.24,
        ease: 'bounce.out',
      });
    }

    await this.runTimeline(tl);
  }

  public async animateBonoSwap(
    pieceA: ActivePieceInstance,
    sqA: Square,
    pieceB: ActivePieceInstance,
    sqB: Square
  ): Promise<void> {
    const entA = this.pieceEntities.get(pieceA.uid);
    const entB = this.pieceEntities.get(pieceB.uid);
    if (!entA || !entB) return;

    const posA = this.squareToWorld(sqA);
    const posB = this.squareToWorld(sqB);
    const tl = gsap.timeline();

    this.spawnComicBurst(
      posA.clone().lerp(posB, 0.5).add(new THREE.Vector3(0, 1.8, 0)),
      '¡VOTO MIXTO!',
      '#f87171'
    );

    tl.add(() => {
      entA.playClip('HappyWalk', { timeScale: 1.8, fadeIn: 0.08 });
      entB.playClip('HappyWalk', { timeScale: 1.8, fadeIn: 0.08 });
    }, 0);

    tl.to(
      entA.root.position,
      { x: posB.x, z: posB.z, duration: 0.68, ease: 'power2.inOut' },
      0
    );
    tl.to(
      entA.root.position,
      { y: 1.05, duration: 0.34, yoyo: true, repeat: 1, ease: 'sine.out' },
      0
    );
    tl.to(
      entB.root.position,
      { x: posA.x, z: posA.z, duration: 0.68, ease: 'power2.inOut' },
      0
    );
    tl.add(() => {
      entA.playClip('Idle', { fadeIn: 0.18 });
      entB.playClip('Idle', { fadeIn: 0.18 });
    }, 0.68);

    entA.data = { ...pieceA };
    entB.data = { ...pieceB };
    await this.runTimeline(tl);
  }

  public async animateBonoRevive(
    piece: ActivePieceInstance,
    toSq: Square,
    remainingBenchForColor: ActivePieceInstance[]
  ): Promise<void> {
    const ent = this.pieceEntities.get(piece.uid);
    if (!ent) return;
    const toPos = this.squareToWorld(toSq);
    const tl = gsap.timeline();

    ent.isOnBench = false;
    ent.dizzyGroup.visible = false;
    ent.data = { ...piece };
    this.applyEntityAppearanceUpdate(ent, piece);
    ent.playClip('Idle', { fadeIn: 0.15 });
    ent.facingHolder.rotation.y = defaultFacingY(piece.color);

    this.spawnComicBurst(
      toPos.clone().add(new THREE.Vector3(0, 1.7, 0)),
      '¡RESISTENCIA!',
      '#4ade80'
    );

    tl.to(ent.bodyPivot.rotation, { x: 0, y: 0, z: 0, duration: 0.2 }, 0);
    tl.to(ent.root.scale, { x: 1, y: 1, z: 1, duration: 0.35 }, 0);
    tl.to(
      ent.root.position,
      { x: toPos.x, z: toPos.z, duration: 0.6, ease: 'power2.inOut' },
      0
    );
    tl.to(
      ent.root.position,
      { y: 2.3, duration: 0.3, ease: 'power2.out' },
      0
    );
    tl.to(
      ent.root.position,
      { y: 0, duration: 0.3, ease: 'bounce.out' },
      0.3
    );

    remainingBenchForColor.forEach((p, idx) => {
      const bEnt = this.pieceEntities.get(p.uid);
      if (bEnt) {
        const seat = this.getBenchSeatWorld(p.color, idx);
        bEnt.benchIndex = idx;
        gsap.to(bEnt.root.position, {
          x: seat.x,
          y: seat.y,
          z: seat.z,
          duration: 0.35,
        });
      }
    });

    await this.runTimeline(tl);
  }

  public spawnComicBurst(
    pos: THREE.Vector3,
    text: string,
    bgColor = '#fbbf24'
  ): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bgColor;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    const cx = 128;
    const cy = 64;
    const spikes = 12;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 116 : 82;
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r * 0.48;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 10;
    sprite.position.copy(pos);
    sprite.scale.set(0.1, 0.05, 1);
    this.fxGroup.add(sprite);

    gsap
      .timeline({
        onComplete: () => {
          this.fxGroup.remove(sprite);
          tex.dispose();
          mat.dispose();
        },
      })
      .to(sprite.scale, {
        x: 1.85,
        y: 0.92,
        duration: 0.2,
        ease: 'back.out(2.4)',
      })
      .to(sprite.position, { y: pos.y + 0.55, duration: 0.55 }, 0)
      .to(mat, { opacity: 0, duration: 0.22 }, 0.36);
  }

  private focusCameraOnFight(
    tl: gsap.core.Timeline,
    fightPos: THREE.Vector3,
    combatDuration = 5.5
  ): { restoreAtEnd: (tl: gsap.core.Timeline, atTime?: string) => void } {
    const savedCamPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();

    // Cinematic close-up 3/4 side angle + slow bullet-time arc during slow-motion combat!
    const offset = new THREE.Vector3().subVectors(savedCamPos, savedTarget);
    const zoomedOffset = offset.clone().multiplyScalar(0.38);
    zoomedOffset.y = Math.max(2.35, zoomedOffset.y * 0.62);
    if (Math.abs(zoomedOffset.x) < 2.2) {
      zoomedOffset.x += zoomedOffset.x >= 0 ? 2.4 : -2.4;
    }
    const fightTarget = new THREE.Vector3(fightPos.x, 1.02, fightPos.z);
    const fightCamPos = fightTarget.clone().add(zoomedOffset);

    // Subtle 22-degree bullet-time orbit around the fighters during slow-mo!
    const orbitAngle = zoomedOffset.x >= 0 ? 0.38 : -0.38;
    const cosA = Math.cos(orbitAngle);
    const sinA = Math.sin(orbitAngle);
    const orbitedOffset = new THREE.Vector3(
      zoomedOffset.x * cosA - zoomedOffset.z * sinA,
      zoomedOffset.y * 0.92,
      zoomedOffset.x * sinA + zoomedOffset.z * cosA
    );
    const orbitedCamPos = fightTarget.clone().add(orbitedOffset);

    tl.to(
      this.controls.target,
      {
        x: fightTarget.x,
        y: fightTarget.y,
        z: fightTarget.z,
        duration: 0.45,
        ease: 'power2.out',
      },
      0
    );
    tl.to(
      this.camera.position,
      {
        x: fightCamPos.x,
        y: fightCamPos.y,
        z: fightCamPos.z,
        duration: 0.45,
        ease: 'power2.out',
      },
      0
    );
    tl.to(
      this.camera.position,
      {
        x: orbitedCamPos.x,
        y: orbitedCamPos.y,
        z: orbitedCamPos.z,
        duration: Math.max(1.5, combatDuration - 0.8),
        ease: 'sine.inOut',
      },
      0.45
    );

    return {
      restoreAtEnd: (t: gsap.core.Timeline, atTime?: string) => {
        t.to(
          this.controls.target,
          {
            x: savedTarget.x,
            y: savedTarget.y,
            z: savedTarget.z,
            duration: 0.55,
            ease: 'power2.inOut',
          },
          atTime
        );
        t.to(
          this.camera.position,
          {
            x: savedCamPos.x,
            y: savedCamPos.y,
            z: savedCamPos.z,
            duration: 0.55,
            ease: 'power2.inOut',
          },
          '<'
        );
      },
    };
  }

  public setCameraPreset(preset: 'white' | 'black' | 'top'): void {
    this.skipCurrentAnimation();
    let pos: THREE.Vector3;
    if (preset === 'white') {
      pos = new THREE.Vector3(0, 9.6, 11.4);
    } else if (preset === 'black') {
      pos = new THREE.Vector3(0, 9.6, -11.4);
    } else {
      pos = new THREE.Vector3(0, 16.5, 0.8);
    }
    gsap.to(this.controls.target, {
      x: 0,
      y: 0.45,
      z: 0,
      duration: 0.65,
      ease: 'power2.inOut',
    });
    gsap.to(this.camera.position, {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      duration: 0.65,
      ease: 'power2.inOut',
    });
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointerup', (e) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (Math.hypot(dx, dy) > 8) return;

      if (this.isAnimating()) {
        this.skipCurrentAnimation();
        return;
      }

      const hit = this.raycastBoardOrPiece(e.clientX, e.clientY);
      if (hit?.square) {
        this.onSquareClicked?.(hit.square);
      }
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.isAnimating()) return;
      const hit = this.raycastBoardOrPiece(e.clientX, e.clientY);
      if (hit?.piece) {
        dom.style.cursor = 'pointer';
        this.onPieceHovered?.(hit.piece);
      } else if (hit?.square) {
        dom.style.cursor = 'pointer';
        this.onPieceHovered?.(null);
      } else {
        dom.style.cursor = 'grab';
        this.onPieceHovered?.(null);
      }
    });

    window.addEventListener('resize', this.handleResize);
  }

  private raycastBoardOrPiece(
    clientX: number,
    clientY: number
  ): { square: Square | null; piece: ActivePieceInstance | null } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const tileArray = Array.from(this.tileMeshes.values());
    const tileHits = this.raycaster.intersectObjects(tileArray, false);
    if (tileHits.length > 0) {
      const sq = tileHits[0].object.userData.square as Square;
      if (this.activeTargetSquares.has(sq)) {
        let pieceOnSq: ActivePieceInstance | null = null;
        for (const ent of this.pieceEntities.values()) {
          if (!ent.isOnBench && ent.data.currentSquare === sq) {
            pieceOnSq = ent.data;
            break;
          }
        }
        return { square: sq, piece: pieceOnSq };
      }
    }

    // Intersect piece hitboxes (fast cylinder colliders for 3D models!)
    const hitBoxes = Array.from(this.pieceEntities.values()).map(
      (e) => e.hitBoxMesh
    );
    const boxHits = this.raycaster.intersectObjects(hitBoxes, false);
    if (boxHits.length > 0) {
      const uid = boxHits[0].object.userData.pieceUid as string;
      const ent = this.pieceEntities.get(uid);
      if (ent) {
        return {
          square: ent.data.currentSquare,
          piece: ent.data,
        };
      }
    }

    if (tileHits.length > 0) {
      const sq = tileHits[0].object.userData.square as Square;
      let pieceOnSq: ActivePieceInstance | null = null;
      for (const ent of this.pieceEntities.values()) {
        if (!ent.isOnBench && ent.data.currentSquare === sq) {
          pieceOnSq = ent.data;
          break;
        }
      }
      return { square: sq, piece: pieceOnSq };
    }

    return null;
  }

  public handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.08);
    const t = this.clock.elapsedTime;

    this.controls.update();

    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    const cameraBehindBoard = camZ < -0.2;

    let idx = 0;
    for (const ent of this.pieceEntities.values()) {
      idx++;
      // Advance 3D skeletal AnimationMixer!
      if (ent.mixer) {
        ent.mixer.update(dt);
      }

      const px = ent.root.position.x;
      const pz = ent.root.position.z;
      const camAngleY = Math.atan2(camX - px, camZ - pz);

      if (ent.is3DModel) {
        // For 3D models: modelContainer gets extraSpinY (twirl / trompo), while rankBadgeMesh faces camera
        ent.modelContainer.rotation.y = ent.extraSpinY;
        ent.billboardHolder.rotation.y = camAngleY;
      } else {
        // 2D fallback billboard
        ent.billboardHolder.rotation.y = camAngleY + ent.extraSpinY;
        if (ent.planeMat && ent.showingBack !== cameraBehindBoard) {
          ent.showingBack = cameraBehindBoard;
          ent.planeMat.map = cameraBehindBoard ? ent.backTex : ent.frontTex;
          ent.planeMat.needsUpdate = true;
        }
      }

      if (ent.isOnBench && ent.dizzyGroup.visible) {
        ent.dizzyGroup.rotation.y = t * 2.8 + idx;
        const seatedOffset = ent.is3DModel ? -0.28 : 0.16;
        ent.dizzyGroup.position.y =
          ent.height + seatedOffset + Math.sin(t * 3.5 + idx) * 0.05;
      }

      if (this.checkKingUid === ent.uid && !this.isAnimating()) {
        ent.bodyPivot.position.x = Math.sin(t * 48) * 0.048;
        ent.bodyPivot.rotation.z = Math.cos(t * 36) * 0.065;
      } else if (
        !this.isAnimating() &&
        !ent.isOnBench &&
        !this.celebratingColor
      ) {
        ent.bodyPivot.position.x = 0;
      }

      if (
        this.celebratingColor &&
        ent.data.color === this.celebratingColor &&
        !ent.isOnBench &&
        !this.isAnimating()
      ) {
        ent.root.position.y = Math.abs(Math.sin(t * 5.2 + idx * 0.7)) * 0.35;
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
