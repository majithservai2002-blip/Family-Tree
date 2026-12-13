import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  computeActiveBranchSets,
  formatLifespan,
  formatShortDisplayName,
} from '../engine/lineageGraph';
import type {
  FamilyArchive,
  LanguageCode,
  LayoutNode,
  LayoutUnion,
  LineageLayout,
  LineageSets,
  Person,
  VisibleSubgraph,
} from '../types/lineage';
import {
  resolveNameplateTexture,
  resolvePersonTexture,
  setTextureMaxAnisotropy,
} from './portraitTextures';
import {
  createStylizedEnvironment,
  type StylizedEnvironmentController,
} from './stylizedEnvironment';

export type TieredInteractionStage = 0 | 1 | 2;

export const TIER1_FOCUS_ZOOM_NORMALIZED = 0.45;
export const TIER2_PORTRAIT_ZOOM_NORMALIZED = 0.76;
export const DOUBLE_SPACE_WINDOW_MS = 380;

export interface FocusPersonOptions {
  preservePitch?: boolean;
  centerDirectly?: boolean;
  eyeLevel?: boolean;
}

export interface SpacebarActionContext {
  hasFocusedPerson: boolean;
  nowMs: number;
  lastSpacePressMs: number;
  doublePressWindowMs?: number;
  isAlreadyFocusedBySpacebar?: boolean;
}

export type SpacebarActionResult =
  | { action: 'focus-node'; nextLastSpacePressMs: number }
  | { action: 'reset-overview'; nextLastSpacePressMs: number };

/**
 * Sequential Spacebar state machine:
 * - State 1 (First Press): Full zoom-out centered directly on the selected node without altering pitch.
 * - State 2 (Second Press / Double Press): Unlock default viewing state and return to tree center overview.
 */
export function resolveSpacebarAction(ctx: SpacebarActionContext): SpacebarActionResult {
  const windowMs = ctx.doublePressWindowMs ?? DOUBLE_SPACE_WINDOW_MS;
  const isDoublePress =
    ctx.lastSpacePressMs > 0 && ctx.nowMs - ctx.lastSpacePressMs <= windowMs;

  if (isDoublePress || ctx.isAlreadyFocusedBySpacebar || !ctx.hasFocusedPerson) {
    return { action: 'reset-overview', nextLastSpacePressMs: 0 };
  }

  return { action: 'focus-node', nextLastSpacePressMs: ctx.nowMs };
}

export interface HeirloomSceneCallbacks {
  onSelectPerson: (personId: string, zoomStage?: TieredInteractionStage) => void;
  onDoubleClickPerson: (personId: string) => void;
  onSelectUnion: (unionId: string) => void;
  onExpandAncestors?: (personId: string) => void;
  onExpandDescendants?: (personId: string) => void;
  onClearFocus?: () => void;
  onCameraStateChange?: (state: CameraHudState) => void;
}

export interface CameraHudState {
  distance: number;
  minDistance: number;
  maxDistance: number;
  zoomNormalized: number;
  mode: 'overview' | 'branch';
  tiltDegrees: number;
  azimuthDegrees: number;
}

export interface CameraNavigationLimits {
  mode: 'overview' | 'branch';
  rotationEnabled: boolean;
  maxAzimuth: number;
  minPolar: number;
  maxPolar: number;
}

export interface VirtualizationStats {
  totalNodes: number;
  renderedNodes: number;
}

interface HitUserData {
  hitType: 'person' | 'label' | 'connector' | 'union';
  personId?: string;
  unionId?: string;
}

export interface TieredSceneClickContext {
  hitType: 'person' | 'label' | 'connector' | 'union' | 'empty';
  personId?: string;
  tieredStage: TieredInteractionStage;
  tieredTargetPersonId: string | null;
  focusedPersonId?: string;
  isOverviewAutoZoomActive: boolean;
  currentZoomNormalized?: number;
}

export type TieredSceneClickOutcome =
  | {
    action: 'zoom-stage-1';
    personId: string;
    nextStage: 1;
    nextTargetPersonId: string;
    zoomNormalized: number;
  }
  | {
    action: 'step-down-stage-1';
    personId: string;
    nextStage: 1;
    nextTargetPersonId: string;
    zoomNormalized: number;
  }
  | {
    action: 'zoom-stage-2';
    personId: string;
    nextStage: 2;
    nextTargetPersonId: string;
    zoomNormalized: number;
  }
  | {
    action: 'open-modal';
    personId: string;
    nextStage: 2;
    nextTargetPersonId: string;
  }
  | {
    action: 'select-in-place';
    personId: string;
    nextStage: 0;
    nextTargetPersonId: null;
  }
  | { action: 'select-union' }
  | { action: 'reset-overview'; nextStage: 0; nextTargetPersonId: null }
  | { action: 'clear-focus'; nextStage: 0; nextTargetPersonId: null }
  | { action: 'preserve-state' };

/**
 * Pure state machine implementing Tiered 3D Node Interaction Mechanics:
 * - Portrait Click 1 (from Overview): focuses node at 45% zoom (stage 1)
 * - Portrait Click 2 (same node at stage 1): zooms to 76% close portrait frame (stage 2)
 * - Portrait Click 3 (same node at stage 2): opens Individual Chronicle modal
 * - Reverse Empty-Space Step-Down: clicking empty viewport space from 76% steps back to 45%;
 *   clicking empty viewport space again from 45% triggers Reset & Center to full overview.
 * - State Isolation at stage 1 (45% zoom): clicks on adjacent text labels, connecting lines,
 *   union clasps, or any different node preserve the current stage 1 viewport & focus.
 */
export function resolveTieredSceneClick(ctx: TieredSceneClickContext): TieredSceneClickOutcome {
  if (ctx.hitType === 'connector') {
    return { action: 'preserve-state' };
  }

  if (ctx.hitType === 'empty') {
    const zoomPct =
      typeof ctx.currentZoomNormalized === 'number'
        ? Math.round(ctx.currentZoomNormalized * 100)
        : -1;

    // Already at full zoom-out: only close/clear focus without moving or zooming camera
    if (ctx.isOverviewAutoZoomActive || (zoomPct >= 0 && zoomPct < 30 && ctx.tieredStage === 0)) {
      return { action: 'clear-focus', nextStage: 0, nextTargetPersonId: null };
    }

    if (
      ctx.tieredStage === 2 ||
      (ctx.tieredStage === 0 && Boolean(ctx.focusedPersonId) && zoomPct >= 62)
    ) {
      const targetId = ctx.tieredTargetPersonId ?? ctx.focusedPersonId;
      if (targetId) {
        return {
          action: 'step-down-stage-1',
          personId: targetId,
          nextStage: 1,
          nextTargetPersonId: targetId,
          zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
        };
      }
    }

    if (
      ctx.tieredStage === 1 ||
      (ctx.tieredStage === 0 && Boolean(ctx.focusedPersonId) && zoomPct >= 30 && zoomPct < 62)
    ) {
      return {
        action: 'reset-overview',
        nextStage: 0,
        nextTargetPersonId: null,
      };
    }

    return { action: 'clear-focus', nextStage: 0, nextTargetPersonId: null };
  }

  if (ctx.hitType === 'union') {
    if (ctx.tieredStage === 1) {
      return { action: 'preserve-state' };
    }
    return { action: 'select-union' };
  }

  const personId = ctx.personId;
  if (!personId) {
    return { action: 'preserve-state' };
  }

  if (ctx.tieredStage === 1) {
    if (personId === ctx.tieredTargetPersonId) {
      return {
        action: 'zoom-stage-2',
        personId,
        nextStage: 2,
        nextTargetPersonId: personId,
        zoomNormalized: TIER2_PORTRAIT_ZOOM_NORMALIZED,
      };
    }
    return {
      action: 'zoom-stage-1',
      personId,
      nextStage: 1,
      nextTargetPersonId: personId,
      zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
    };
  }

  if (ctx.tieredStage === 2) {
    if (personId === ctx.tieredTargetPersonId) {
      return {
        action: 'open-modal',
        personId,
        nextStage: 2,
        nextTargetPersonId: personId,
      };
    }
    return {
      action: 'zoom-stage-1',
      personId,
      nextStage: 1,
      nextTargetPersonId: personId,
      zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
    };
  }

  if (ctx.isOverviewAutoZoomActive) {
    return {
      action: 'zoom-stage-1',
      personId,
      nextStage: 1,
      nextTargetPersonId: personId,
      zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
    };
  }

  if (personId !== ctx.focusedPersonId) {
    return {
      action: 'zoom-stage-1',
      personId,
      nextStage: 1,
      nextTargetPersonId: personId,
      zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
    };
  }

  // Never open the Individual Chronicle modal below 76% zoom (including after panning/moving at 45%)
  const zoomPct =
    typeof ctx.currentZoomNormalized === 'number'
      ? Math.round(ctx.currentZoomNormalized * 100)
      : 76;

  if (zoomPct < 45) {
    return {
      action: 'zoom-stage-1',
      personId,
      nextStage: 1,
      nextTargetPersonId: personId,
      zoomNormalized: TIER1_FOCUS_ZOOM_NORMALIZED,
    };
  }

  if (zoomPct < 76) {
    return {
      action: 'zoom-stage-2',
      personId,
      nextStage: 2,
      nextTargetPersonId: personId,
      zoomNormalized: TIER2_PORTRAIT_ZOOM_NORMALIZED,
    };
  }

  return {
    action: 'open-modal',
    personId,
    nextStage: 2,
    nextTargetPersonId: personId,
  };
}

interface PersonVisual {
  personId: string;
  personRef: Person;
  group: THREE.Group;
  cardGroup: THREE.Group;
  backingMat: THREE.MeshStandardMaterial;
  bezelMat: THREE.MeshStandardMaterial;
  matBoardMat: THREE.MeshStandardMaterial;
  portraitMat: THREE.MeshBasicMaterial;
  nameplateMat: THREE.MeshBasicMaterial;
  interactiveMeshes: THREE.Object3D[];
  targetPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  targetScale: number;
  currentScale: number;
  targetOpacity: number;
  currentOpacity: number;
  targetHighlight: number;
  currentHighlight: number;
  targetDimFactor: number;
  currentDimFactor: number;
  targetLift: number;
  currentLift: number;
  targetZLift: number;
  currentZLift: number;
  isProminent: boolean;
  leaving: boolean;
  inViewport: boolean;
  needsTextureHydration: boolean;
  needsNameplateHydration: boolean;
  lastTextureSignature: string;
  lastNameplateSignature: string;
}

interface ChildSplineEntry {
  childId: string;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  totalIndexCount: number;
  drawProgress: number;
  signature: string;
  isChildActive: boolean;
  opacity: number;
}

interface UnionVisual {
  unionId: string;
  partnerIds: string[];
  childIds: string[];
  claspPos: THREE.Vector3;
  group: THREE.Group;
  bridgeMesh?: THREE.Mesh;
  bridgeMat?: THREE.MeshStandardMaterial;
  stemMesh?: THREE.Mesh;
  claspMesh?: THREE.Mesh;
  claspMat?: THREE.MeshStandardMaterial;
  childSplines: Map<string, ChildSplineEntry>;
  bridgeSignature: string;
  leaving: boolean;
  opacity: number;
  isActiveLineage: boolean;
}

// Cinematic locked straight-on perspective (6° subtle highlight tilt when zoomed in)
const CINEMATIC_TILT_RAD = THREE.MathUtils.degToRad(6);
const CINEMATIC_MIN_DISTANCE = 9.0;
const CINEMATIC_MAX_DISTANCE = 32.0;

// Subtle natural 3D perspective depth on straight-on reset + strictly constrained ±45° orbit controls
const DEFAULT_PERSPECTIVE_TILT_RAD = THREE.MathUtils.degToRad(12);
const MAX_ORBIT_ELEVATION_RAD = Math.PI / 4; // ±45° up/down tilt from horizontal
const MAX_ORBIT_AZIMUTH_RAD = Math.PI / 4; // ±45° left/right orbit around vertical axis
const ZOOM_OVERVIEW_DISTANCE = 16.0;
const CAMERA_MIN_DISTANCE = 4.2;
const CAMERA_MAX_DISTANCE = 72;
const VIEWPORT_CULL_RADIUS = 2.65;

const GOLD_ACTIVE = new THREE.Color('#E8C980');
const GOLD_EMISSIVE = new THREE.Color('#6E521C');
const BRONZE_MUTED = new THREE.Color('#473F34');
const BLACK_COLOR = new THREE.Color('#000000');

/**
 * Returns the natural 3D elevation angle (12° subtle depth) for default/reset views.
 */
export function computeTiltAngleForDistance(_dist: number, _flatPanEngaged = false): number {
  void _dist;
  void _flatPanEngaged;
  return DEFAULT_PERSPECTIVE_TILT_RAD;
}

/**
 * Enforces constrained ±45° orbit controls (left, right, and upward tilt only — strictly blocking
 * downward underground tilt below Math.PI/2) in overview, and disables rotation completely when
 * zoomed in or when manual zoom / flat planar pan mode is engaged.
 */
export function computeCameraLimitsForDistance(
  dist: number,
  flatPanEngaged = false,
  overviewThreshold = ZOOM_OVERVIEW_DISTANCE,
): CameraNavigationLimits {
  if (flatPanEngaged || dist < overviewThreshold) {
    return {
      mode: 'branch',
      rotationEnabled: false,
      maxAzimuth: 0,
      minPolar: Math.PI / 2,
      maxPolar: Math.PI / 2,
    };
  }
  return {
    mode: 'overview',
    rotationEnabled: true,
    maxAzimuth: MAX_ORBIT_AZIMUTH_RAD,
    minPolar: Math.PI / 2 - MAX_ORBIT_ELEVATION_RAD,
    maxPolar: Math.PI / 2,
  };
}

/**
 * Computes the full-extents zoom-out distance so the entire active tree fits cleanly
 * within the viewport without clipping, expanding beyond CINEMATIC_MAX_DISTANCE when needed.
 */
export function computeFullExtentsDistance(
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  fovDeg: number,
  aspect: number,
  drawerOpen: boolean,
  isMobileStacked: boolean,
): number {
  const dx = Math.max(0, bounds.maxX - bounds.minX);
  const dy = Math.max(0, bounds.maxY - bounds.minY);
  const fovRad = THREE.MathUtils.degToRad(fovDeg);
  const halfTan = Math.max(0.05, Math.tan(fovRad / 2));
  const safeAspect = Math.max(0.65, aspect);

  const fitH = (dy + 3.4) / (2 * halfTan);
  const baseFitW = (dx + 4.4) / (2 * halfTan * safeAspect);
  const baseDist = Math.max(16.6, Math.max(fitH, baseFitW) * 1.08);
  const drawerShiftX = drawerOpen && !isMobileStacked ? Math.min(2.8, baseDist * 0.1) : 0;
  const fitWWithDrawer = (dx + 4.4 + drawerShiftX * 2) / (2 * halfTan * safeAspect);
  const requiredFitDist = Math.max(16.6, Math.max(fitH, fitWWithDrawer) * 1.08);

  return Math.max(CINEMATIC_MAX_DISTANCE, requiredFitDist);
}

/**
 * Computes target and camera end position for direct node framing while preserving
 * the camera's current pitch (polar) and azimuth angles.
 */
export function computePreservedPitchFocusPose(
  nodePosition: { x: number; y: number; z: number },
  currentCameraPos: THREE.Vector3,
  currentTarget: THREE.Vector3,
  desiredDist: number,
): { target: THREE.Vector3; endPos: THREE.Vector3 } {
  const offset = currentCameraPos.clone().sub(currentTarget);
  const spherical = new THREE.Spherical().setFromVector3(offset);
  const target = new THREE.Vector3(nodePosition.x, nodePosition.y, nodePosition.z);
  const endOffset = new THREE.Vector3().setFromSphericalCoords(
    desiredDist,
    spherical.phi,
    spherical.theta,
  );
  const endPos = target.clone().add(endOffset);
  return { target, endPos };
}

export function distanceToZoomNormalized(
  dist: number,
  minDist = CAMERA_MIN_DISTANCE,
  maxDist = CAMERA_MAX_DISTANCE,
): number {
  const clamped = THREE.MathUtils.clamp(dist, minDist, maxDist);
  const span = Math.log(maxDist) - Math.log(minDist);
  if (span <= 1e-6) return 0.5;
  return THREE.MathUtils.clamp((Math.log(maxDist) - Math.log(clamped)) / span, 0, 1);
}

export function zoomNormalizedToDistance(
  norm: number,
  minDist = CAMERA_MIN_DISTANCE,
  maxDist = CAMERA_MAX_DISTANCE,
): number {
  const clamped = THREE.MathUtils.clamp(norm, 0, 1);
  return Math.exp(Math.log(maxDist) - clamped * (Math.log(maxDist) - Math.log(minDist)));
}

/**
 * Pure frustum-culling helper used by viewport virtualization to render only active nodes.
 */
export function computeFrustumVisibleIds(
  frustum: THREE.Frustum,
  nodes: Array<{ id: string; x: number; y: number; z: number }>,
  radius = VIEWPORT_CULL_RADIUS,
): Set<string> {
  const visible = new Set<string>();
  const sphere = new THREE.Sphere(new THREE.Vector3(), radius);
  for (const n of nodes) {
    sphere.center.set(n.x, n.y, n.z);
    if (frustum.intersectsSphere(sphere)) {
      visible.add(n.id);
    }
  }
  return visible;
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function createFrameRingShape(
  outerW: number,
  outerH: number,
  outerR: number,
  innerW: number,
  innerH: number,
  innerR: number,
): THREE.Shape {
  const shape = createRoundedRectShape(outerW, outerH, outerR);
  const hole = new THREE.Path();
  const hw = innerW / 2;
  const hh = innerH / 2;
  hole.moveTo(-hw + innerR, -hh);
  hole.quadraticCurveTo(-hw, -hh, -hw, -hh + innerR);
  hole.lineTo(-hw, hh - innerR);
  hole.quadraticCurveTo(-hw, hh, -hw + innerR, hh);
  hole.lineTo(hw - innerR, hh);
  hole.quadraticCurveTo(hw, hh, hw, hh - innerR);
  hole.lineTo(hw, -hh + innerR);
  hole.quadraticCurveTo(hw, -hh, hw - innerR, -hh);
  hole.lineTo(-hw + innerR, -hh);
  shape.holes.push(hole);
  return shape;
}

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

function easeOutQuartic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u * u;
}

function signatureFromPoints(pts: Array<{ x: number; y: number; z: number }>): string {
  return pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`).join('|');
}

export class HeirloomScene {
  private readonly container: HTMLElement;
  private readonly callbacks: HeirloomSceneCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private lastHoverRaycastMs = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMatrix = new THREE.Matrix4();
  private readonly tempSphere = new THREE.Sphere(new THREE.Vector3(), VIEWPORT_CULL_RADIUS);

  private readonly backingGeo: THREE.ExtrudeGeometry;
  private readonly bezelGeo: THREE.ExtrudeGeometry;
  private readonly matBoardGeo: THREE.ExtrudeGeometry;
  private readonly portraitPlaneGeo: THREE.PlaneGeometry;
  private readonly nameplatePlaneGeo: THREE.PlaneGeometry;
  private readonly cardHitGeo: THREE.PlaneGeometry;
  private readonly claspGeo: THREE.TorusGeometry;
  private readonly claspHitGeo: THREE.CircleGeometry;
  private readonly claspHitMat: THREE.MeshBasicMaterial;
  private readonly raycastTargets: THREE.Object3D[] = [];

  private readonly floorGroup: THREE.Group;
  private readonly environment: StylizedEnvironmentController;
  private targetFloorY = -5.5;
  private elapsedTime = 0;

  private readonly peopleGroup = new THREE.Group();
  private readonly unionsGroup = new THREE.Group();
  private readonly personVisuals = new Map<string, PersonVisual>();
  private readonly unionVisuals = new Map<string, UnionVisual>();

  private currentLayout: LineageLayout | null = null;
  private currentArchive: FamilyArchive | null = null;
  private currentLang: LanguageCode = 'en';
  private focusedPersonId: string | undefined;
  private hoveredHit: HitUserData | null = null;
  private drawerOpen = true;
  private renderedNodeCount = 0;

  // Smooth camera spherical-arc flight, constrained 45° orbit & manual-positioning state
  private flatPanEngaged = false;
  private manualCameraAdjusted = false;
  private tieredStage: TieredInteractionStage = 0;
  private tieredTargetPersonId: string | null = null;
  private overviewBaselineDist = ZOOM_OVERVIEW_DISTANCE;
  private isPointerOrbiting = false;
  private flightActive = false;
  private flightStartSpherical = new THREE.Spherical();
  private flightEndSpherical = new THREE.Spherical();
  private flightStartTarget = new THREE.Vector3();
  private flightEndTarget = new THREE.Vector3();
  private flightTargetTmp = new THREE.Vector3();
  private flightStartTimeMs = 0;
  private flightProgress = 0;
  private flightDuration = 0.65;

  private panMomentum = new THREE.Vector3();
  private zoomTargetDistance: number | null = null;
  private joystickInput = { x: 0, y: 0 };
  private readonly panRightAxis = new THREE.Vector3();
  private readonly panUpAxis = new THREE.Vector3();
  private readonly sphericalTmp = new THREE.Spherical();
  private readonly offsetTmp = new THREE.Vector3();
  private lastHudEmitMs = 0;
  private lastHudSig = '';
  private lastAppliedNavMode: 'overview' | 'branch' | null = null;

  private pointerDownClient = { x: 0, y: 0 };
  private rafId = 0;
  private lastTime = performance.now();
  private disposed = false;
  private privacyRedacted = false;
  private resizeObserver: ResizeObserver | null = null;

  private readonly boundResize: () => void;
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerMove: (e: PointerEvent) => void;
  private readonly boundPointerUp: (e: PointerEvent) => void;
  private readonly boundWindowPointerRelease: () => void;
  private readonly boundDoubleClick: (e: MouseEvent) => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundContextMenu: (e: Event) => void;

  constructor(container: HTMLElement, callbacks: HeirloomSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    // Render crisp full-resolution Retina/HiDPI pixels up to 2x so tree portraits and nameplates stay tack-sharp
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    setTextureMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7EC4BE');
    this.scene.fog = new THREE.FogExp2('#D5E6D8', 0.0022);

    const aspect = (container.clientWidth || 800) / Math.max(1, container.clientHeight || 600);
    // Natural 34-degree perspective FOV renders multi-generational tiers with subtle depth & minimal distortion
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.2, 240);
    this.camera.position.set(0, 6, 22);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.068;
    this.controls.rotateSpeed = 0.52;
    this.controls.enableZoom = false;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.panSpeed = 1.05;
    this.controls.minDistance = CINEMATIC_MIN_DISTANCE;
    this.controls.maxDistance = CINEMATIC_MAX_DISTANCE;
    this.applyNavigationLimitsForDistance(this.camera.position.distanceTo(this.controls.target));

    this.controls.addEventListener('start', () => {
      this.flightActive = false;
      this.zoomTargetDistance = null;
    });

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.55;

    const hemi = new THREE.HemisphereLight('#FFF5E0', '#355E3B', 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFE5B4', 1.55);
    keyLight.position.set(-24, 18, 22);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#A6D4E8', 0.65);
    rimLight.position.set(18, 12, -16);
    this.scene.add(rimLight);

    const backingShape = createRoundedRectShape(1.94, 2.46, 0.06);
    this.backingGeo = new THREE.ExtrudeGeometry(backingShape, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.022,
      bevelSegments: 3,
    });
    this.backingGeo.center();

    const bezelShape = createFrameRingShape(1.86, 2.36, 0.04, 1.66, 2.12, 0.012);
    this.bezelGeo = new THREE.ExtrudeGeometry(bezelShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    this.bezelGeo.center();

    const matShape = createFrameRingShape(1.68, 2.14, 0.008, 1.64, 2.10, 0.004);
    this.matBoardGeo = new THREE.ExtrudeGeometry(matShape, {
      depth: 0.012,
      bevelEnabled: false,
    });
    this.matBoardGeo.center();

    this.portraitPlaneGeo = new THREE.PlaneGeometry(1.68, 2.14);
    this.nameplatePlaneGeo = new THREE.PlaneGeometry(1.984, 0.56);
    this.cardHitGeo = new THREE.PlaneGeometry(1.94, 2.46);
    this.claspGeo = new THREE.TorusGeometry(0.088, 0.022, 16, 44);
    this.claspHitGeo = new THREE.CircleGeometry(0.11, 16);
    this.claspHitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    this.environment = createStylizedEnvironment(this.renderer.capabilities.getMaxAnisotropy());
    this.environment.setBaseY(this.targetFloorY);
    this.scene.add(this.environment.group);

    this.floorGroup = this.createArchitecturalCompassFloor();
    this.scene.add(this.floorGroup);
    this.scene.add(this.unionsGroup);
    this.scene.add(this.peopleGroup);

    this.boundResize = () => this.handleResize();
    this.boundPointerDown = (e: PointerEvent) => this.handlePointerDown(e);
    this.boundPointerMove = (e: PointerEvent) => this.handlePointerMove(e);
    this.boundPointerUp = (e: PointerEvent) => this.handlePointerUp(e);
    this.boundWindowPointerRelease = () => {
      this.isPointerOrbiting = false;
    };
    this.boundDoubleClick = (e: MouseEvent) => this.handleDoubleClick(e);
    this.boundWheel = (e: WheelEvent) => this.handleWheel(e);
    this.boundContextMenu = (e: Event) => e.preventDefault();

    window.addEventListener('resize', this.boundResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('pointerup', this.boundWindowPointerRelease);
    window.addEventListener('pointercancel', this.boundWindowPointerRelease);
    this.renderer.domElement.addEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.boundPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.boundPointerUp);
    this.renderer.domElement.addEventListener('dblclick', this.boundDoubleClick);
    this.renderer.domElement.addEventListener('wheel', this.boundWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);

    this.animate();
  }

  private createArchitecturalCompassFloor(): THREE.Group {
    const group = new THREE.Group();
    group.position.set(0, this.targetFloorY, 0);

    const radii = [5.5, 11, 17.5, 25, 34];
    radii.forEach((radius, idx) => {
      const pts: THREE.Vector3[] = [];
      const segments = 96;
      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(theta) * radius, 0, Math.sin(theta) * radius));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: '#C9AE78',
        transparent: true,
        opacity: idx === 1 ? 0.14 : 0.08,
      });
      group.add(new THREE.Line(geo, mat));
    });

    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(Math.cos(angle) * 5.5, 0, Math.sin(angle) * 5.5),
        new THREE.Vector3(Math.cos(angle) * 34, 0, Math.sin(angle) * 34),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: '#9F8A64',
        transparent: true,
        opacity: i % 3 === 0 ? 0.09 : 0.04,
      });
      group.add(new THREE.Line(geo, mat));
    }

    return group;
  }

  public setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
  }

  public getVirtualizationStats(): VirtualizationStats {
    return {
      totalNodes: this.personVisuals.size,
      renderedNodes: this.renderedNodeCount,
    };
  }

  public syncState(
    archive: FamilyArchive,
    layout: LineageLayout,
    _visible: VisibleSubgraph,
    focusedPersonId: string | undefined,
    _lineageSets: LineageSets,
    lang: LanguageCode = 'en',
  ): void {
    void _visible;
    void _lineageSets;
    this.currentArchive = archive;
    this.currentLayout = layout;
    this.currentLang = lang;
    this.focusedPersonId = focusedPersonId;
    if (!focusedPersonId || !layout.nodes[focusedPersonId]) {
      this.tieredStage = 0;
      this.tieredTargetPersonId = null;
    }

    this.targetFloorY = layout.bounds.minY - 1.9;

    const isMobileStacked = (this.container.clientWidth || window.innerWidth) <= 768;
    const maxZoomOutDist = computeFullExtentsDistance(
      layout.bounds,
      this.camera.fov,
      this.camera.aspect,
      this.drawerOpen,
      isMobileStacked,
    );
    this.overviewBaselineDist = maxZoomOutDist;
    this.controls.maxDistance = maxZoomOutDist;
    this.controls.minDistance = CINEMATIC_MIN_DISTANCE;

    const hasFocus = Boolean(focusedPersonId && layout.nodes[focusedPersonId]);
    const activeBranch = computeActiveBranchSets(archive, focusedPersonId);
    const activeIds = new Set(Object.keys(layout.nodes));
    const isInitialMount = this.personVisuals.size === 0;

    for (const [id, visual] of this.personVisuals.entries()) {
      if (!activeIds.has(id)) {
        visual.leaving = true;
        visual.targetOpacity = 0;
        visual.targetScale = 0.55;
      }
    }

    for (const [personId, layoutNode] of Object.entries(layout.nodes)) {
      const person = archive.people[personId];
      if (!person) continue;

      let visual = this.personVisuals.get(personId);
      if (!visual) {
        visual = this.createPersonVisual(person, layoutNode, archive, layout, isInitialMount);
        this.personVisuals.set(personId, visual);
        this.peopleGroup.add(visual.group);
      }

      visual.personRef = person;
      visual.leaving = false;
      visual.targetPos.set(layoutNode.position.x, layoutNode.position.y, layoutNode.position.z);

      const isFocused = personId === focusedPersonId;
      const isActiveBranch = isFocused || activeBranch.activePersonIds.has(personId);

      // Active branch prominence (focused node + spouses + children + all subsequent descendants);
      // balanced dimming (30% opacity) for ancestors & non-direct/collateral branches so full context remains visible.
      visual.isProminent = !hasFocus || isActiveBranch;
      visual.targetOpacity = !hasFocus || isActiveBranch ? 1.0 : 0.3;
      visual.targetHighlight = !hasFocus ? 0.45 : isFocused ? 1.0 : isActiveBranch ? 0.78 : 0.0;
      visual.targetDimFactor = !hasFocus || isActiveBranch ? 1.0 : 0.46;
      visual.targetScale = isFocused ? 1.08 : isActiveBranch && hasFocus ? 1.02 : 1.0;
      visual.targetLift = isFocused ? 0.14 : isActiveBranch && hasFocus ? 0.05 : 0.0;
      visual.targetZLift = isFocused ? 0.18 : isActiveBranch && hasFocus ? 0.08 : 0.0;
      visual.group.renderOrder = isActiveBranch ? 3 : 0;

      // Defer heavy CanvasTexture synthesis until node enters active viewport (virtualized lazy hydration)
      const displayName = formatShortDisplayName(person, lang);
      const lifespan = formatLifespan(person, lang);
      const plateSig = `${displayName}||${lifespan}`;
      if (visual.lastNameplateSignature !== plateSig) {
        visual.lastNameplateSignature = plateSig;
        visual.needsNameplateHydration = true;
      }

      const texSig = person.photo
        ? `${person.photo.assetId}:${person.photo.framing.focalX.toFixed(3)}:${person.photo.framing.focalY.toFixed(3)}:${person.photo.framing.zoom.toFixed(3)}`
        : `${lang}:${displayName}:${person.birthYear ?? ''}:${person.isLiving}`;
      if (visual.lastTextureSignature !== texSig) {
        visual.lastTextureSignature = texSig;
        visual.needsTextureHydration = true;
      }
    }

    const activeUnionIds = new Set(Object.keys(layout.unions));
    for (const [unionId, uVisual] of this.unionVisuals.entries()) {
      if (!activeUnionIds.has(unionId)) {
        uVisual.leaving = true;
      }
    }

    for (const [unionId, layoutUnion] of Object.entries(layout.unions)) {
      let uVisual = this.unionVisuals.get(unionId);
      if (!uVisual) {
        uVisual = this.createUnionVisual(unionId);
        this.unionVisuals.set(unionId, uVisual);
        this.unionsGroup.add(uVisual.group);
      }
      uVisual.leaving = false;
      uVisual.partnerIds = layoutUnion.partnerIds;
      uVisual.childIds = layoutUnion.childIds;
      uVisual.claspPos.set(
        layoutUnion.claspPosition.x,
        layoutUnion.claspPosition.y,
        layoutUnion.claspPosition.z,
      );

      // Active branch connection lines glow cleanly; collateral/dimmed child paths soften to 0.30 independently
      uVisual.isActiveLineage = !hasFocus || activeBranch.activeUnionIds.has(unionId);
      uVisual.group.renderOrder = uVisual.isActiveLineage ? 2 : 0;
      this.syncUnionVisualGeometry(uVisual, layoutUnion);
      for (const [childId, entry] of uVisual.childSplines.entries()) {
        entry.isChildActive = !hasFocus || activeBranch.activePersonIds.has(childId);
      }
    }
  }

  private hydrateVisualTexturesIfNeeded(visual: PersonVisual): void {
    if (visual.needsNameplateHydration) {
      visual.needsNameplateHydration = false;
      const displayName = formatShortDisplayName(visual.personRef, this.currentLang);
      const lifespan = formatLifespan(visual.personRef, this.currentLang);
      visual.nameplateMat.map = resolveNameplateTexture(displayName, lifespan);
      visual.nameplateMat.needsUpdate = true;
    }

    if (visual.needsTextureHydration) {
      visual.needsTextureHydration = false;
      const tex = resolvePersonTexture(visual.personRef, this.currentLang, (asyncTex) => {
        if (this.disposed) return;
        visual.portraitMat.map = asyncTex;
        visual.portraitMat.needsUpdate = true;
      });
      visual.portraitMat.map = tex;
      visual.portraitMat.needsUpdate = true;
    }
  }

  private findSpawnAnchor(
    personId: string,
    archive: FamilyArchive,
    layout: LineageLayout,
    isInitialMount: boolean,
  ): THREE.Vector3 {
    const targetNode = layout.nodes[personId];
    if (isInitialMount) {
      return new THREE.Vector3(
        targetNode.position.x,
        targetNode.position.y - 0.25,
        targetNode.position.z,
      );
    }

    const person = archive.people[personId];
    if (person) {
      if (person.parentUnionId) {
        const pUnion = archive.unions[person.parentUnionId];
        for (const pId of pUnion?.partnerIds ?? []) {
          const existing = this.personVisuals.get(pId);
          if (existing) {
            return existing.currentPos.clone().add(new THREE.Vector3(0, -1.0, 0));
          }
        }
      }
      for (const uId of person.unionIds) {
        const union = archive.unions[uId];
        for (const cId of union?.childIds ?? []) {
          const existing = this.personVisuals.get(cId);
          if (existing) {
            return existing.currentPos.clone().add(new THREE.Vector3(0, 1.0, 0));
          }
        }
        for (const spId of union?.partnerIds ?? []) {
          if (spId !== personId) {
            const existing = this.personVisuals.get(spId);
            if (existing) return existing.currentPos.clone();
          }
        }
      }
    }
    return new THREE.Vector3(
      targetNode.position.x,
      targetNode.position.y - 0.5,
      targetNode.position.z - 0.5,
    );
  }

  private createPersonVisual(
    person: Person,
    layoutNode: LayoutNode,
    archive: FamilyArchive,
    layout: LineageLayout,
    isInitialMount: boolean,
  ): PersonVisual {
    const group = new THREE.Group();
    const spawnPos = this.findSpawnAnchor(person.id, archive, layout, isInitialMount);
    group.position.copy(spawnPos);
    group.scale.setScalar(0.62);

    const cardGroup = new THREE.Group();
    group.add(cardGroup);

    const backingMat = new THREE.MeshStandardMaterial({
      color: '#221D18',
      roughness: 0.72,
      metalness: 0.08,
      transparent: true,
      opacity: 0,
      fog: false,
    });
    const backingMesh = new THREE.Mesh(this.backingGeo, backingMat);
    backingMesh.position.z = -0.045;
    backingMesh.userData = { hitType: 'person', personId: person.id } satisfies HitUserData;
    cardGroup.add(backingMesh);

    const bezelMat = new THREE.MeshStandardMaterial({
      color: '#C2A366',
      roughness: 0.34,
      metalness: 0.84,
      emissive: '#382B13',
      emissiveIntensity: 0.06,
      transparent: true,
      opacity: 0,
      fog: false,
    });
    const bezelMesh = new THREE.Mesh(this.bezelGeo, bezelMat);
    bezelMesh.position.set(0, 0.05, 0.036);
    bezelMesh.userData = { hitType: 'person', personId: person.id } satisfies HitUserData;
    cardGroup.add(bezelMesh);

    const matBoardMat = new THREE.MeshStandardMaterial({
      color: '#161310',
      roughness: 0.88,
      metalness: 0.04,
      transparent: true,
      opacity: 0,
      fog: false,
    });
    const matBoardMesh = new THREE.Mesh(this.matBoardGeo, matBoardMat);
    matBoardMesh.position.set(0, 0.05, 0.014);
    matBoardMesh.userData = { hitType: 'person', personId: person.id } satisfies HitUserData;
    cardGroup.add(matBoardMesh);

    const portraitMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0,
      toneMapped: false,
      fog: false,
    });
    const portraitMesh = new THREE.Mesh(this.portraitPlaneGeo, portraitMat);
    portraitMesh.position.set(0, 0.05, 0.022);
    portraitMesh.userData = { hitType: 'person', personId: person.id } satisfies HitUserData;
    cardGroup.add(portraitMesh);

    const nameplateMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const nameplateMesh = new THREE.Mesh(this.nameplatePlaneGeo, nameplateMat);
    nameplateMesh.position.set(0, -1.56, 0.04);
    nameplateMesh.userData = { hitType: 'label', personId: person.id } satisfies HitUserData;
    cardGroup.add(nameplateMesh);

    const cardHitMesh = new THREE.Mesh(this.cardHitGeo, this.claspHitMat);
    cardHitMesh.position.set(0, 0.05, 0.03);
    cardHitMesh.userData = { hitType: 'person', personId: person.id } satisfies HitUserData;
    cardGroup.add(cardHitMesh);

    return {
      personId: person.id,
      personRef: person,
      group,
      cardGroup,
      backingMat,
      bezelMat,
      matBoardMat,
      portraitMat,
      nameplateMat,
      interactiveMeshes: [cardHitMesh, nameplateMesh],
      targetPos: new THREE.Vector3(layoutNode.position.x, layoutNode.position.y, layoutNode.position.z),
      currentPos: spawnPos,
      targetScale: 1,
      currentScale: 0.62,
      targetOpacity: 1,
      currentOpacity: 0,
      targetHighlight: 0.45,
      currentHighlight: 0.45,
      targetDimFactor: 1,
      currentDimFactor: 1,
      targetLift: 0,
      currentLift: 0,
      targetZLift: 0,
      currentZLift: 0,
      isProminent: true,
      leaving: false,
      inViewport: true,
      needsTextureHydration: true,
      needsNameplateHydration: true,
      lastTextureSignature: '',
      lastNameplateSignature: '',
    };
  }

  private createUnionVisual(unionId: string): UnionVisual {
    const group = new THREE.Group();
    return {
      unionId,
      partnerIds: [],
      childIds: [],
      claspPos: new THREE.Vector3(),
      group,
      childSplines: new Map(),
      bridgeSignature: '',
      leaving: false,
      opacity: 0,
      isActiveLineage: true,
    };
  }

  private syncUnionVisualGeometry(uVisual: UnionVisual, layoutUnion: LayoutUnion): void {
    const bridgeSig = signatureFromPoints([
      ...layoutUnion.partnerAnchors,
      layoutUnion.claspPosition,
      layoutUnion.stemAnchor,
    ]);
    if (uVisual.bridgeSignature !== bridgeSig) {
      uVisual.bridgeSignature = bridgeSig;

      if (uVisual.bridgeMesh) {
        uVisual.group.remove(uVisual.bridgeMesh);
        uVisual.bridgeMesh.geometry.dispose();
        uVisual.bridgeMesh = undefined;
      }
      if (uVisual.stemMesh) {
        uVisual.group.remove(uVisual.stemMesh);
        uVisual.stemMesh.geometry.dispose();
        uVisual.stemMesh = undefined;
      }

      if (!uVisual.bridgeMat) {
        uVisual.bridgeMat = new THREE.MeshStandardMaterial({
          color: '#E6C67D',
          emissive: '#6E521C',
          roughness: 0.34,
          metalness: 0.82,
          transparent: true,
          opacity: 0,
          fog: false,
        });
      }

      if (layoutUnion.partnerAnchors.length >= 2) {
        const a = layoutUnion.partnerAnchors[0];
        const b = layoutUnion.partnerAnchors[layoutUnion.partnerAnchors.length - 1];
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        const midZ = (a.z + b.z) / 2 - (dist > 3.2 ? 0.45 : 0.02);
        const mid = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, midZ);

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(a.x, a.y, a.z),
          mid,
          new THREE.Vector3(b.x, b.y, b.z),
        ]);
        const geo = new THREE.TubeGeometry(curve, 32, 0.025, 12, false);
        uVisual.bridgeMesh = new THREE.Mesh(geo, uVisual.bridgeMat);
        uVisual.bridgeMesh.userData = {
          hitType: 'connector',
          unionId: layoutUnion.unionId,
        } satisfies HitUserData;
        uVisual.group.add(uVisual.bridgeMesh);
      }

      const stemDrop = layoutUnion.claspPosition.y - layoutUnion.stemAnchor.y;
      if (layoutUnion.childIds.length > 0 && stemDrop > 0.1) {
        const stemCurve = new THREE.LineCurve3(
          new THREE.Vector3(
            layoutUnion.claspPosition.x,
            layoutUnion.claspPosition.y,
            layoutUnion.claspPosition.z,
          ),
          new THREE.Vector3(
            layoutUnion.stemAnchor.x,
            layoutUnion.stemAnchor.y,
            layoutUnion.stemAnchor.z,
          ),
        );
        const stemGeo = new THREE.TubeGeometry(stemCurve, 10, 0.02, 10, false);
        uVisual.stemMesh = new THREE.Mesh(stemGeo, uVisual.bridgeMat);
        uVisual.stemMesh.userData = {
          hitType: 'connector',
          unionId: layoutUnion.unionId,
        } satisfies HitUserData;
        uVisual.group.add(uVisual.stemMesh);
      }

      const showParentlessBracketClasp =
        layoutUnion.partnerIds.length === 0 && layoutUnion.childIds.length >= 2;
      if (layoutUnion.partnerIds.length >= 2 || showParentlessBracketClasp) {
        if (!uVisual.claspMat) {
          uVisual.claspMat = new THREE.MeshStandardMaterial({
            color: '#E8C980',
            roughness: 0.3,
            metalness: 0.86,
            emissive: '#6E521C',
            emissiveIntensity: 0.25,
            transparent: true,
            opacity: 0,
            fog: false,
          });
        }
        if (!uVisual.claspMesh) {
          uVisual.claspMesh = new THREE.Mesh(this.claspGeo, uVisual.claspMat);
          const claspHitDisc = new THREE.Mesh(this.claspHitGeo, this.claspHitMat);
          uVisual.claspMesh.add(claspHitDisc);
          uVisual.group.add(uVisual.claspMesh);
        }
        const claspHitData: HitUserData =
          layoutUnion.partnerIds.length >= 2
            ? {
              hitType: 'union',
              unionId: layoutUnion.unionId,
            }
            : {
              hitType: 'connector',
              unionId: layoutUnion.unionId,
            };
        uVisual.claspMesh.userData = claspHitData;
        for (const child of uVisual.claspMesh.children) {
          child.userData = claspHitData;
        }
        uVisual.claspMesh.scale.setScalar(showParentlessBracketClasp ? 0.72 : 1);
        uVisual.claspMesh.position.set(
          layoutUnion.claspPosition.x,
          layoutUnion.claspPosition.y,
          layoutUnion.claspPosition.z,
        );
      } else if (uVisual.claspMesh) {
        uVisual.group.remove(uVisual.claspMesh);
        uVisual.claspMesh = undefined;
      }
    }

    const nextChildIds = new Set(layoutUnion.childCurves.map((c) => c.childId));
    for (const [childId, entry] of uVisual.childSplines.entries()) {
      if (!nextChildIds.has(childId)) {
        uVisual.group.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        entry.material.dispose();
        uVisual.childSplines.delete(childId);
      }
    }

    for (const childCurve of layoutUnion.childCurves) {
      const sig = signatureFromPoints(childCurve.points);
      const existing = uVisual.childSplines.get(childCurve.childId);
      if (existing && existing.signature === sig) continue;

      const [p0, p1, p2, p3] = childCurve.points.map(
        (p) => new THREE.Vector3(p.x, p.y, p.z),
      );
      const curve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
      const tubeGeo = new THREE.TubeGeometry(curve, 44, 0.021, 12, false);
      const totalIndexCount = tubeGeo.index ? tubeGeo.index.count : tubeGeo.attributes.position.count;

      if (existing) {
        existing.mesh.geometry.dispose();
        existing.mesh.geometry = tubeGeo;
        existing.totalIndexCount = totalIndexCount;
        existing.signature = sig;
        const count = Math.floor(totalIndexCount * easeOutCubic(existing.drawProgress));
        tubeGeo.setDrawRange(0, count);
      } else {
        tubeGeo.setDrawRange(0, 0);
        const mat = new THREE.MeshStandardMaterial({
          color: '#E6C67D',
          emissive: '#6E521C',
          roughness: 0.36,
          metalness: 0.78,
          transparent: true,
          opacity: 0,
          fog: false,
        });
        const mesh = new THREE.Mesh(tubeGeo, mat);
        mesh.userData = {
          hitType: 'connector',
          unionId: layoutUnion.unionId,
        } satisfies HitUserData;
        uVisual.group.add(mesh);
        uVisual.childSplines.set(childCurve.childId, {
          childId: childCurve.childId,
          mesh,
          material: mat,
          totalIndexCount,
          drawProgress: 0,
          signature: sig,
          isChildActive: uVisual.isActiveLineage,
          opacity: 0,
        });
      }
    }
  }

  private getEffectiveOverviewThreshold(): number {
    return Math.max(ZOOM_OVERVIEW_DISTANCE, this.overviewBaselineDist * 0.94);
  }

  /**
   * Enforces constrained ±45° orbit controls with progressive edge friction in full zoom-out overview,
   * while smoothly locking to straight-on 2D panning when zoomed in to read individual profiles.
   */
  private applyNavigationLimitsForDistance(dist: number): void {
    const limits = computeCameraLimitsForDistance(
      dist,
      this.flatPanEngaged,
      this.getEffectiveOverviewThreshold(),
    );
    this.controls.enableRotate = limits.rotationEnabled;

    if (limits.rotationEnabled) {
      this.controls.minAzimuthAngle = -limits.maxAzimuth;
      this.controls.maxAzimuthAngle = limits.maxAzimuth;
      this.controls.minPolarAngle = limits.minPolar;
      this.controls.maxPolarAngle = limits.maxPolar;

      // Progressive edge friction: slows rotation smoothly approaching ±45° boundaries (never 360°)
      this.offsetTmp.copy(this.camera.position).sub(this.controls.target);
      this.sphericalTmp.setFromVector3(this.offsetTmp);
      const azRatio = Math.abs(this.sphericalTmp.theta) / MAX_ORBIT_AZIMUTH_RAD;
      const elRatio = Math.max(0, (Math.PI / 2 - this.sphericalTmp.phi) / MAX_ORBIT_ELEVATION_RAD);
      const boundaryRatio = Math.min(1, Math.max(azRatio, elRatio));
      const cushionT = Math.max(0, (boundaryRatio - 0.6) / 0.4);
      this.controls.rotateSpeed = 0.54 * (1 - 0.78 * cushionT * cushionT);
    } else {
      // Lock azimuth and polar angles to the camera's current orientation so OrbitControls
      // never triggers unprompted tilting or orbital rotation while in manual zoom / planar pan mode.
      this.offsetTmp.copy(this.camera.position).sub(this.controls.target);
      this.sphericalTmp.setFromVector3(this.offsetTmp);
      this.controls.minAzimuthAngle = this.sphericalTmp.theta;
      this.controls.maxAzimuthAngle = this.sphericalTmp.theta;
      this.controls.minPolarAngle = this.sphericalTmp.phi;
      this.controls.maxPolarAngle = this.sphericalTmp.phi;
    }

    if (this.lastAppliedNavMode !== limits.mode) {
      this.lastAppliedNavMode = limits.mode;
      if (limits.mode === 'overview') {
        this.controls.mouseButtons = {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.PAN,
          RIGHT: THREE.MOUSE.PAN,
        };
        this.controls.touches = {
          ONE: THREE.TOUCH.ROTATE,
          TWO: THREE.TOUCH.DOLLY_PAN,
        };
      } else {
        this.controls.mouseButtons = {
          LEFT: THREE.MOUSE.PAN,
          MIDDLE: THREE.MOUSE.PAN,
          RIGHT: THREE.MOUSE.PAN,
        };
        this.controls.touches = {
          ONE: THREE.TOUCH.PAN,
          TWO: THREE.TOUCH.DOLLY_PAN,
        };
      }
    }
  }

  public getCameraState(): CameraHudState {
    this.offsetTmp.copy(this.camera.position).sub(this.controls.target);
    this.sphericalTmp.setFromVector3(this.offsetTmp);
    const dist = Math.max(0.1, this.sphericalTmp.radius);
    const limits = computeCameraLimitsForDistance(
      dist,
      this.flatPanEngaged,
      this.getEffectiveOverviewThreshold(),
    );
    const tiltRad = Math.PI / 2 - this.sphericalTmp.phi;
    return {
      distance: dist,
      minDistance: this.controls.minDistance,
      maxDistance: this.controls.maxDistance,
      zoomNormalized: distanceToZoomNormalized(
        dist,
        this.controls.minDistance,
        this.controls.maxDistance,
      ),
      mode: limits.mode,
      tiltDegrees: Math.round(THREE.MathUtils.radToDeg(tiltRad)),
      azimuthDegrees: Math.round(THREE.MathUtils.radToDeg(this.sphericalTmp.theta)),
    };
  }

  private emitCameraStateIfChanged(force = false): void {
    if (!this.callbacks.onCameraStateChange) return;
    const now = performance.now();
    if (!force && now - this.lastHudEmitMs < 100) return;
    const state = this.getCameraState();
    const sig = `${Math.round(state.zoomNormalized * 200)}:${state.mode}:${state.tiltDegrees}:${state.azimuthDegrees}`;
    if (!force && sig === this.lastHudSig) return;
    this.lastHudSig = sig;
    this.lastHudEmitMs = now;
    this.callbacks.onCameraStateChange(state);
  }

  /**
   * Zooms into an individual node smoothly in flat 0-degree orthogonal pan-only alignment
   * at the specified normalized zoom level (45% for tier-1 focus, 76% for tier-2 close portrait).
   */
  public focusOnPerson(
    personId: string,
    zoomNormalized: number = TIER2_PORTRAIT_ZOOM_NORMALIZED,
    options?: FocusPersonOptions,
  ): void {
    const layout = this.currentLayout;
    const node = layout?.nodes[personId];
    if (!node) return;

    this.flatPanEngaged = true;
    this.manualCameraAdjusted = false;
    this.panMomentum.set(0, 0, 0);
    this.joystickInput = { x: 0, y: 0 };
    this.zoomTargetDistance = null;
    this.tieredTargetPersonId = personId;
    this.tieredStage = zoomNormalized <= TIER1_FOCUS_ZOOM_NORMALIZED + 0.01 ? 1 : 2;

    const desiredDist = zoomNormalizedToDistance(
      zoomNormalized,
      this.controls.minDistance,
      this.controls.maxDistance,
    );

    if (options?.eyeLevel) {
      const target = new THREE.Vector3(node.position.x, node.position.y, node.position.z);
      const endPos = new THREE.Vector3(target.x, target.y, target.z + desiredDist);
      this.startCameraFlight(endPos, target, 0.52);
      return;
    }

    if (options?.preservePitch || options?.centerDirectly) {
      const { target, endPos } = computePreservedPitchFocusPose(
        node.position,
        this.camera.position,
        this.controls.target,
        desiredDist,
      );
      this.startCameraFlight(endPos, target, 0.52);
      return;
    }

    const target = new THREE.Vector3(
      node.position.x,
      node.position.y,
      node.position.z,
    );

    // Cinematic straight-on focus on the person
    const endPos = new THREE.Vector3(
      target.x,
      target.y + Math.sin(CINEMATIC_TILT_RAD) * desiredDist,
      target.z + Math.cos(CINEMATIC_TILT_RAD) * desiredDist,
    );

    this.startCameraFlight(endPos, target, 0.58);
  }

  public isZoomedInOnPerson(): boolean {
    return (
      this.camera.position.distanceTo(this.controls.target) < this.getEffectiveOverviewThreshold()
    );
  }

  /**
   * True exclusively when the camera is in full overview / Reset & Center state
   * (zoomed out and not manually panned or zoomed by the user), enabling Zoom-On-First-Click.
   */
  public isOverviewAutoZoomActive(): boolean {
    return !this.manualCameraAdjusted && !this.isZoomedInOnPerson();
  }

  /**
   * Smoothly resets the camera centered straight-on with subtle 12° natural 3D perspective depth,
   * re-enabling automatic zoom-on-first-click and full-overview orbit controls.
   */
  public fitAll(): void {
    const layout = this.currentLayout;
    if (!layout) return;

    this.flatPanEngaged = false;
    this.manualCameraAdjusted = false;
    this.tieredStage = 0;
    this.tieredTargetPersonId = null;
    this.panMomentum.set(0, 0, 0);
    this.joystickInput = { x: 0, y: 0 };
    this.zoomTargetDistance = null;

    const { center } = layout.bounds;
    const isMobileStacked = (this.container.clientWidth || window.innerWidth) <= 768;

    const maxZoomOutDist = computeFullExtentsDistance(
      layout.bounds,
      this.camera.fov,
      this.camera.aspect,
      this.drawerOpen,
      isMobileStacked,
    );
    this.controls.maxDistance = maxZoomOutDist;
    const dist = maxZoomOutDist;
    this.overviewBaselineDist = dist;
    const drawerShiftX =
      this.drawerOpen && !isMobileStacked ? Math.min(2.8, dist * 0.10) : 0;

    const target = new THREE.Vector3(center.x + drawerShiftX, center.y, center.z);
    // Eye-level straight-on overview centered on the tree
    const endPos = new THREE.Vector3(target.x, target.y, target.z + dist);
    this.startCameraFlight(endPos, target, 0.65);
  }

  public resetAndCenter(): void {
    this.fitAll();
  }

  public zoomBy(factor: number): void {
    this.flightActive = false;
    this.manualCameraAdjusted = true;
    this.flatPanEngaged = true;
    this.tieredStage = 0;
    this.tieredTargetPersonId = null;
    const currentDist = this.camera.position.distanceTo(this.controls.target);
    const nextDist = THREE.MathUtils.clamp(
      (this.zoomTargetDistance ?? currentDist) * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    this.zoomTargetDistance = nextDist;
  }

  public setZoomNormalized(norm: number): void {
    this.flightActive = false;
    this.manualCameraAdjusted = true;
    this.flatPanEngaged = true;
    this.tieredStage = 0;
    this.tieredTargetPersonId = null;
    const nextDist = zoomNormalizedToDistance(
      norm,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    this.zoomTargetDistance = nextDist;
  }

  public setJoystickInput(nx: number, ny: number): void {
    this.flightActive = false;
    const cx = THREE.MathUtils.clamp(nx, -1, 1);
    const cy = THREE.MathUtils.clamp(ny, -1, 1);
    if (Math.abs(cx) > 0.015 || Math.abs(cy) > 0.015) {
      this.flatPanEngaged = true;
      this.manualCameraAdjusted = true;
      this.tieredStage = 0;
      this.tieredTargetPersonId = null;
    }
    this.joystickInput = { x: cx, y: cy };
  }

  private startCameraFlight(
    endPos: THREE.Vector3,
    endTarget: THREE.Vector3,
    duration: number,
  ): void {
    // Clear any residual momentum or zoom requests before starting spherical-arc flight
    this.panMomentum.set(0, 0, 0);
    this.zoomTargetDistance = null;

    const prevDamping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = prevDamping;

    this.offsetTmp.copy(this.camera.position).sub(this.controls.target);
    this.flightStartSpherical.setFromVector3(this.offsetTmp);
    this.offsetTmp.copy(endPos).sub(endTarget);
    this.flightEndSpherical.setFromVector3(this.offsetTmp);

    this.flightStartTarget.copy(this.controls.target);
    this.flightEndTarget.copy(endTarget);
    this.flightStartTimeMs = performance.now();
    this.flightProgress = 0;
    this.flightDuration = duration;
    this.flightActive = true;
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    this.flightActive = false;

    // Deliberate pinch-to-zoom / Ctrl+Scroll zooms; standard wheel/scroll pans 2D horizontally & vertically
    if (e.ctrlKey || e.metaKey) {
      // Touchpad pinch-to-zoom produces e.ctrlKey=true with bounded delta to prevent sudden zoom jumps
      const clampedPinchDelta = THREE.MathUtils.clamp(e.deltaY, -14, 14);
      const factor = Math.exp(clampedPinchDelta * 0.0035);
      this.zoomBy(factor);
      return;
    }

    // Panning via scroll wheel or two-finger touchpad drag strictly along the family tree
    this.flatPanEngaged = true;
    this.manualCameraAdjusted = true;
    this.tieredStage = 0;
    this.tieredTargetPersonId = null;
    const dist = this.camera.position.distanceTo(this.controls.target);

    // Clamp raw deltas to allow natural speed variation while preventing runaway acceleration
    const rawDeltaX = e.shiftKey && Math.abs(e.deltaX) < 0.01 ? e.deltaY : e.deltaX;
    const rawDeltaY = e.shiftKey && Math.abs(e.deltaX) < 0.01 ? 0 : e.deltaY;
    const clampedDeltaX = THREE.MathUtils.clamp(rawDeltaX, -60, 60);
    const clampedDeltaY = THREE.MathUtils.clamp(rawDeltaY, -60, 60);

    // Normalize deltaMode (0: pixels, 1: lines, 2: pages)
    let unitMultiplier = 1;
    if (e.deltaMode === 1) unitMultiplier = 18;
    else if (e.deltaMode === 2) unitMultiplier = 100;

    // --- SENSITIVITY CONFIGURATION ---
    // Adjust TOUCHPAD_SPEED to make trackpad scrolling faster or slower
    const TOUCHPAD_SPEED = 0.0012;
    // Adjust MOUSE_WHEEL_SPEED for traditional notched mouse scroll wheels
    const MOUSE_WHEEL_SPEED = 0.0015;
    // Adjust MAX_PAN_SPEED to change the top velocity ceiling allowed during fast scrolling
    const MAX_PAN_SPEED = 1.4;

    const isTouchpad = e.deltaMode === 0;
    const panScale = dist * (isTouchpad ? TOUCHPAD_SPEED : MOUSE_WHEEL_SPEED) * unitMultiplier;

    this.panMomentum.x += clampedDeltaX * panScale;
    this.panMomentum.y -= clampedDeltaY * panScale;

    // Cap maximum momentum so fast continuous swipes stay comfortably within tree bounds
    if (this.panMomentum.length() > MAX_PAN_SPEED) {
      this.panMomentum.setLength(MAX_PAN_SPEED);
    }
  }

  private raycastHit(clientX: number, clientY: number): HitUserData | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const targets = this.raycastTargets;
    targets.length = 0;

    for (const visual of this.personVisuals.values()) {
      if (visual.leaving || !visual.inViewport || !visual.group.visible) continue;
      for (let i = 0; i < visual.interactiveMeshes.length; i += 1) {
        const mesh = visual.interactiveMeshes[i];
        if (mesh.visible) {
          targets.push(mesh);
        }
      }
    }
    for (const uVisual of this.unionVisuals.values()) {
      if (!uVisual.leaving && uVisual.group.visible && uVisual.claspMesh) {
        const claspChildren = uVisual.claspMesh.children;
        for (let i = 0; i < claspChildren.length; i += 1) {
          targets.push(claspChildren[i]);
        }
      }
    }

    if (targets.length === 0) return null;
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData as HitUserData) ?? null;
  }

  private handlePointerDown(e: PointerEvent): void {
    this.pointerDownClient = { x: e.clientX, y: e.clientY };
    if (e.button === 0 && this.controls.enableRotate) {
      this.isPointerOrbiting = true;
    } else {
      this.isPointerOrbiting = false;
      if (e.button === 1 || e.button === 2) {
        this.manualCameraAdjusted = true;
        this.tieredStage = 0;
        this.tieredTargetPersonId = null;
      }
    }
  }

  private resolvePointerOutcome(hit: HitUserData | null): TieredSceneClickOutcome {
    const dist = this.camera.position.distanceTo(this.controls.target);
    return resolveTieredSceneClick({
      hitType: hit?.hitType ?? 'empty',
      personId: hit?.personId,
      tieredStage: this.tieredStage,
      tieredTargetPersonId: this.tieredTargetPersonId,
      focusedPersonId: this.focusedPersonId,
      isOverviewAutoZoomActive: this.isOverviewAutoZoomActive(),
      currentZoomNormalized: distanceToZoomNormalized(
        dist,
        this.controls.minDistance,
        this.controls.maxDistance,
      ),
    });
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.isPointerOrbiting || this.flightActive || this.panMomentum.lengthSq() > 0.0004) {
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverRaycastMs < 48) return;
    this.lastHoverRaycastMs = now;
    const hit = this.raycastHit(e.clientX, e.clientY);
    this.hoveredHit = hit;
    const outcome = this.resolvePointerOutcome(hit);
    const isActionable =
      outcome.action !== 'preserve-state' &&
      outcome.action !== 'clear-focus' &&
      outcome.action !== 'step-down-stage-1' &&
      outcome.action !== 'reset-overview';
    this.renderer.domElement.style.cursor = isActionable ? 'pointer' : 'grab';
  }

  private handlePointerUp(e: PointerEvent): void {
    this.isPointerOrbiting = false;
    const travel = Math.hypot(
      e.clientX - this.pointerDownClient.x,
      e.clientY - this.pointerDownClient.y,
    );
    if (travel > 5) {
      if (!this.controls.enableRotate || e.button === 1 || e.button === 2) {
        this.manualCameraAdjusted = true;
        this.tieredStage = 0;
        this.tieredTargetPersonId = null;
      }
      return;
    }

    const hit = this.raycastHit(e.clientX, e.clientY);
    const outcome = this.resolvePointerOutcome(hit);

    switch (outcome.action) {
      case 'preserve-state':
        return;
      case 'clear-focus':
        this.tieredStage = outcome.nextStage;
        this.tieredTargetPersonId = outcome.nextTargetPersonId;
        this.callbacks.onClearFocus?.();
        return;
      case 'reset-overview':
        this.tieredStage = outcome.nextStage;
        this.tieredTargetPersonId = outcome.nextTargetPersonId;
        this.callbacks.onClearFocus?.();
        this.fitAll();
        return;
      case 'select-union':
        if (hit?.unionId) {
          this.callbacks.onSelectUnion(hit.unionId);
        }
        return;
      case 'zoom-stage-1':
      case 'step-down-stage-1':
        this.tieredStage = outcome.nextStage;
        this.tieredTargetPersonId = outcome.nextTargetPersonId;
        this.manualCameraAdjusted = false;
        this.callbacks.onSelectPerson(outcome.personId, 1);
        return;
      case 'zoom-stage-2':
        this.tieredStage = outcome.nextStage;
        this.tieredTargetPersonId = outcome.nextTargetPersonId;
        this.manualCameraAdjusted = false;
        this.callbacks.onSelectPerson(outcome.personId, 2);
        return;
      case 'open-modal':
        this.tieredStage = outcome.nextStage;
        this.tieredTargetPersonId = outcome.nextTargetPersonId;
        this.callbacks.onDoubleClickPerson(outcome.personId);
        return;
      case 'select-in-place':
        this.tieredStage = outcome.nextStage;
        this.tieredTargetPersonId = outcome.nextTargetPersonId;
        this.callbacks.onSelectPerson(outcome.personId, 0);
        return;
    }
  }

  private handleDoubleClick(_e: MouseEvent): void {
    void _e;
    // All 3 stages (focus -> zoom in -> open profile modal) are smoothly driven via handlePointerUp clicks.
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || 800;
    const height = Math.max(1, this.container.clientHeight || 600);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /**
   * Roam-Aware Environment Constraints with Edge Friction:
   * Preserves the user's ±45° overview orbit angle while keeping panning smoothly bounded within
   * the tree plaza & forest perimeter (never leaving blank space or exposing world edges).
   */
  private clampCameraAboveTerrain(): void {
    const layout = this.currentLayout;
    if (!layout) return;

    const { minX, maxX, minY, maxY } = layout.bounds;
    const isMobileStacked = (this.container.clientWidth || window.innerWidth) <= 768;
    const floorBaseY = this.targetFloorY;

    // Preserve current relative orbit offset so ±45° rotation angle is never destroyed during clamping
    this.offsetTmp.copy(this.camera.position).sub(this.controls.target);
    const dist = Math.max(0.1, this.offsetTmp.length());
    const drawerShiftX =
      this.drawerOpen && !isMobileStacked ? Math.min(2.8, dist * 0.10) : 0;

    // Roomy vertical & horizontal limits confined comfortably inside the forest meadow
    const minTargetY = Math.max(floorBaseY + 1.0, minY - 2.6);
    const maxTargetY = maxY + 3.0;
    const paddingX = Math.max(4.5, (maxX - minX) * 0.28);
    const minTargetX = minX - paddingX;
    const maxTargetX = maxX + paddingX + drawerShiftX;

    // Soft progressive friction near pan borders so edge contact feels cushioned, not abrupt
    const edgeZone = 1.6;
    if (this.controls.target.x < minTargetX + edgeZone && this.panMomentum.x < 0) {
      const ratio = Math.max(0, (this.controls.target.x - minTargetX) / edgeZone);
      this.panMomentum.x *= 0.4 + 0.6 * ratio;
    } else if (this.controls.target.x > maxTargetX - edgeZone && this.panMomentum.x > 0) {
      const ratio = Math.max(0, (maxTargetX - this.controls.target.x) / edgeZone);
      this.panMomentum.x *= 0.4 + 0.6 * ratio;
    }

    if (this.controls.target.y < minTargetY + edgeZone && this.panMomentum.y < 0) {
      const ratio = Math.max(0, (this.controls.target.y - minTargetY) / edgeZone);
      this.panMomentum.y *= 0.4 + 0.6 * ratio;
    } else if (this.controls.target.y > maxTargetY - edgeZone && this.panMomentum.y > 0) {
      const ratio = Math.max(0, (maxTargetY - this.controls.target.y) / edgeZone);
      this.panMomentum.y *= 0.4 + 0.6 * ratio;
    }

    if (this.controls.target.x <= minTargetX) {
      this.controls.target.x = minTargetX;
      if (this.panMomentum.x < 0) this.panMomentum.x = 0;
    } else if (this.controls.target.x >= maxTargetX) {
      this.controls.target.x = maxTargetX;
      if (this.panMomentum.x > 0) this.panMomentum.x = 0;
    }

    if (this.controls.target.y <= minTargetY) {
      this.controls.target.y = minTargetY;
      if (this.panMomentum.y < 0) this.panMomentum.y = 0;
    } else if (this.controls.target.y >= maxTargetY) {
      this.controls.target.y = maxTargetY;
      if (this.panMomentum.y > 0) this.panMomentum.y = 0;
    }

    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -3, 3);
    this.camera.position.copy(this.controls.target).add(this.offsetTmp);

    // Smooth floor clearance without calling lookAt() so OrbitControls damping never shakes
    const minCameraY = floorBaseY + 1.05;
    if (this.camera.position.y < minCameraY) {
      const lift = minCameraY - this.camera.position.y;
      this.camera.position.y += lift;
      this.controls.target.y += lift * 0.5;
    }
  }

  private disposePersonVisual(visual: PersonVisual): void {
    this.peopleGroup.remove(visual.group);
    visual.backingMat.dispose();
    visual.bezelMat.dispose();
    visual.matBoardMat.dispose();
    visual.portraitMat.dispose();
    visual.nameplateMat.dispose();
  }

  private disposeUnionVisual(uVisual: UnionVisual): void {
    this.unionsGroup.remove(uVisual.group);
    if (uVisual.bridgeMesh) uVisual.bridgeMesh.geometry.dispose();
    if (uVisual.stemMesh) uVisual.stemMesh.geometry.dispose();
    uVisual.bridgeMat?.dispose();
    uVisual.claspMat?.dispose();
    for (const entry of uVisual.childSplines.values()) {
      entry.mesh.geometry.dispose();
      entry.material.dispose();
    }
    uVisual.childSplines.clear();
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    const dt = Math.min(0.05, rawDt);
    const navDt = Math.min(0.15, rawDt);
    this.lastTime = now;

    const camDistBefore = this.camera.position.distanceTo(this.controls.target);
    const currentNavLimits = computeCameraLimitsForDistance(
      this.zoomTargetDistance ?? camDistBefore,
      this.flatPanEngaged,
      this.getEffectiveOverviewThreshold(),
    );

    // Smooth camera-aligned 2D pan for both wheel inertia and interactive HUD joystick.
    // In manual zoom / locked planar mode, restrict panning strictly to linear world X and Y axes.
    const hasJoystick =
      Math.abs(this.joystickInput.x) > 0.015 || Math.abs(this.joystickInput.y) > 0.015;
    if (this.panMomentum.lengthSq() > 1e-8 || hasJoystick) {
      if (!currentNavLimits.rotationEnabled) {
        this.panRightAxis.set(1, 0, 0);
        this.panUpAxis.set(0, 1, 0);
      } else {
        this.camera.updateMatrixWorld();
        this.panRightAxis.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
        this.panUpAxis.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
      }

      let deltaRight = 0;
      let deltaUp = 0;

      if (this.panMomentum.lengthSq() > 1e-8) {
        const stepDecay = 1 - Math.exp(-14 * navDt);
        const stepX = this.panMomentum.x * stepDecay;
        const stepY = this.panMomentum.y * stepDecay;
        deltaRight += stepX;
        deltaUp += stepY;
        this.panMomentum.x -= stepX;
        this.panMomentum.y -= stepY;
      }

      if (hasJoystick) {
        const joySpeed = Math.max(4.5, camDistBefore * 0.95) * navDt;
        deltaRight += this.joystickInput.x * joySpeed;
        deltaUp += this.joystickInput.y * joySpeed;
      }

      this.controls.target.addScaledVector(this.panRightAxis, deltaRight);
      this.controls.target.addScaledVector(this.panUpAxis, deltaUp);
      this.camera.position.addScaledVector(this.panRightAxis, deltaRight);
      this.camera.position.addScaledVector(this.panUpAxis, deltaUp);
    }

    // Smooth zoom without unprompted pitch/tilt restoration
    if (!this.flightActive && this.zoomTargetDistance !== null) {
      this.offsetTmp.copy(this.camera.position).sub(this.controls.target);
      this.sphericalTmp.setFromVector3(this.offsetTmp);

      const blend = 1 - Math.exp(-12 * navDt);
      const nextDist = THREE.MathUtils.lerp(
        this.sphericalTmp.radius,
        this.zoomTargetDistance,
        blend,
      );

      this.sphericalTmp.radius = nextDist;
      this.offsetTmp.setFromSpherical(this.sphericalTmp);
      this.camera.position.copy(this.controls.target).add(this.offsetTmp);

      if (Math.abs(nextDist - this.zoomTargetDistance) < 0.02) {
        this.zoomTargetDistance = null;
      }
    }

    if (this.flightActive) {
      this.flightProgress = Math.min(
        1,
        (now - this.flightStartTimeMs) / (Math.max(0.05, this.flightDuration) * 1000),
      );
      const t = easeOutQuartic(this.flightProgress);
      this.flightTargetTmp.lerpVectors(this.flightStartTarget, this.flightEndTarget, t);
      this.controls.target.copy(this.flightTargetTmp);

      this.sphericalTmp.set(
        THREE.MathUtils.lerp(this.flightStartSpherical.radius, this.flightEndSpherical.radius, t),
        THREE.MathUtils.lerp(this.flightStartSpherical.phi, this.flightEndSpherical.phi, t),
        THREE.MathUtils.lerp(this.flightStartSpherical.theta, this.flightEndSpherical.theta, t),
      );
      this.offsetTmp.setFromSpherical(this.sphericalTmp);
      this.camera.position.copy(this.controls.target).add(this.offsetTmp);
      this.camera.lookAt(this.controls.target);

      if (this.flightProgress >= 1) {
        this.flightActive = false;
        this.applyNavigationLimitsForDistance(this.camera.position.distanceTo(this.controls.target));
        const prevDamping = this.controls.enableDamping;
        this.controls.enableDamping = false;
        this.controls.update();
        this.controls.enableDamping = prevDamping;
        this.emitCameraStateIfChanged(true);
      }
    } else {
      const postDist = this.camera.position.distanceTo(this.controls.target);
      this.applyNavigationLimitsForDistance(postDist);
      const prevTargetZ = this.controls.target.z;
      this.controls.update();
      if (!this.controls.enableRotate && Math.abs(this.controls.target.z - prevTargetZ) > 1e-6) {
        const dz = prevTargetZ - this.controls.target.z;
        this.controls.target.z = prevTargetZ;
        this.camera.position.z += dz;
      }
    }

    this.clampCameraAboveTerrain();

    // Update camera frustum for viewport virtualization
    this.camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    const posDecay = 1 - Math.exp(-7.5 * dt);
    const fadeDecay = 1 - Math.exp(-8.5 * dt);

    this.elapsedTime += dt;
    this.floorGroup.position.y += (this.targetFloorY - this.floorGroup.position.y) * posDecay;
    this.environment.setBaseY(this.floorGroup.position.y);
    this.environment.update(dt, this.elapsedTime, this.camera.position);

    const hoveredPersonId = this.hoveredHit?.personId;
    let visibleInViewportCount = 0;

    for (const [id, visual] of this.personVisuals.entries()) {
      // Advance position smoothly for bounds accuracy, or snap if invisible
      visual.currentPos.lerp(visual.targetPos, posDecay);

      this.tempSphere.center.set(
        visual.currentPos.x,
        visual.currentPos.y,
        visual.currentPos.z,
      );
      const inView = visual.leaving || this.frustum.intersectsSphere(this.tempSphere);
      visual.inViewport = inView;
      visual.group.visible = inView;

      if (!inView) {
        continue;
      }

      visibleInViewportCount += 1;
      this.hydrateVisualTexturesIfNeeded(visual);

      const isHovered = !visual.leaving && hoveredPersonId === id;
      const isFocused = !visual.leaving && this.focusedPersonId === id;

      const goalScale = visual.leaving
        ? 0.55
        : isFocused
          ? 1.06
          : isHovered
            ? 1.03
            : visual.targetScale;

      const goalLift = visual.leaving
        ? 0
        : isFocused
          ? Math.max(0.14, visual.targetLift)
          : isHovered
            ? Math.max(0.08, visual.targetLift)
            : visual.targetLift;
      const goalZLift = visual.leaving
        ? 0
        : isFocused
          ? 0.18
          : isHovered
            ? Math.max(0.1, visual.targetZLift)
            : visual.targetZLift;

      visual.currentScale += (goalScale - visual.currentScale) * posDecay;
      visual.currentOpacity += (visual.targetOpacity - visual.currentOpacity) * fadeDecay;
      visual.currentDimFactor += (visual.targetDimFactor - visual.currentDimFactor) * fadeDecay;
      visual.currentLift += (goalLift - visual.currentLift) * posDecay;
      visual.currentZLift += (goalZLift - visual.currentZLift) * posDecay;

      const goalHighlight = isFocused ? 1.0 : isHovered ? 0.85 : visual.targetHighlight;
      visual.currentHighlight += (goalHighlight - visual.currentHighlight) * fadeDecay;

      visual.group.position.set(
        visual.currentPos.x,
        visual.currentPos.y + visual.currentLift,
        visual.currentPos.z + visual.currentZLift,
      );
      visual.group.scale.setScalar(visual.currentScale);

      const op = visual.currentOpacity;
      const isTranslucent = op < 0.99;
      // Keep transparent=true statically to avoid shader recompilation; toggle depthWrite cleanly
      visual.backingMat.depthWrite = !isTranslucent;
      visual.bezelMat.depthWrite = !isTranslucent;
      visual.matBoardMat.depthWrite = !isTranslucent;
      visual.portraitMat.depthWrite = !isTranslucent;

      visual.backingMat.opacity = op;
      visual.bezelMat.opacity = op;
      visual.matBoardMat.opacity = op;
      visual.portraitMat.opacity = op;
      visual.nameplateMat.opacity = op;

      // Apply strict lineage visual contrast without any white washout veil
      const dim = visual.currentDimFactor;
      visual.portraitMat.color.setScalar(0.36 + dim * 0.64);
      visual.matBoardMat.color.setScalar(0.38 + dim * 0.56);

      const h = visual.currentHighlight;
      visual.bezelMat.emissiveIntensity = h > 0.2 ? 0.04 + h * 0.22 : 0;
      visual.bezelMat.color.setRGB(
        0.24 + h * 0.56,
        0.21 + h * 0.44,
        0.16 + h * 0.22,
      );

      if (visual.leaving && op < 0.025) {
        this.disposePersonVisual(visual);
        this.personVisuals.delete(id);
      }
    }

    this.renderedNodeCount = visibleInViewportCount;

    for (const [unionId, uVisual] of this.unionVisuals.entries()) {
      this.tempSphere.center.copy(uVisual.claspPos);
      this.tempSphere.radius = VIEWPORT_CULL_RADIUS * 2.4;
      const anyEndpointVisible =
        uVisual.leaving ||
        uVisual.partnerIds.some((pid) => this.personVisuals.get(pid)?.inViewport) ||
        uVisual.childIds.some((cid) => this.personVisuals.get(cid)?.inViewport) ||
        this.frustum.intersectsSphere(this.tempSphere);

      uVisual.group.visible = anyEndpointVisible;
      if (!anyEndpointVisible) continue;

      const targetOp = uVisual.leaving ? 0 : uVisual.isActiveLineage ? 1.0 : 0.3;
      uVisual.opacity += (targetOp - uVisual.opacity) * fadeDecay;
      const lineTranslucent = uVisual.opacity < 0.96;

      if (uVisual.bridgeMat) {
        uVisual.bridgeMat.depthWrite = !lineTranslucent;
        uVisual.bridgeMat.opacity = uVisual.opacity;
        uVisual.bridgeMat.color.copy(uVisual.isActiveLineage ? GOLD_ACTIVE : BRONZE_MUTED);
        uVisual.bridgeMat.emissive.copy(uVisual.isActiveLineage ? GOLD_EMISSIVE : BLACK_COLOR);
        uVisual.bridgeMat.emissiveIntensity = uVisual.isActiveLineage ? 0.54 : 0;
      }
      if (uVisual.claspMat) {
        const claspHovered =
          this.hoveredHit?.hitType === 'union' && this.hoveredHit.unionId === unionId;
        uVisual.claspMat.depthWrite = !lineTranslucent;
        uVisual.claspMat.opacity = Math.min(1, uVisual.opacity * 1.05);
        uVisual.claspMat.color.copy(uVisual.isActiveLineage ? GOLD_ACTIVE : BRONZE_MUTED);
        uVisual.claspMat.emissive.copy(uVisual.isActiveLineage ? GOLD_EMISSIVE : BLACK_COLOR);
        uVisual.claspMat.emissiveIntensity = claspHovered
          ? 0.65
          : uVisual.isActiveLineage
            ? 0.48
            : 0;
      }

      for (const entry of uVisual.childSplines.values()) {
        if (entry.drawProgress < 1) {
          entry.drawProgress = Math.min(1, entry.drawProgress + dt * 2.2);
          const count = Math.floor(entry.totalIndexCount * easeOutCubic(entry.drawProgress));
          entry.mesh.geometry.setDrawRange(0, count);
        }
        const entryActive = uVisual.isActiveLineage && entry.isChildActive;
        const entryTargetOp = uVisual.leaving ? 0 : entryActive ? 1.0 : 0.3;
        entry.opacity += (entryTargetOp - entry.opacity) * fadeDecay;
        const entryTranslucent = entry.opacity < 0.96;
        entry.material.depthWrite = !entryTranslucent;
        entry.material.opacity = entry.opacity;
        entry.material.color.copy(entryActive ? GOLD_ACTIVE : BRONZE_MUTED);
        entry.material.emissive.copy(entryActive ? GOLD_EMISSIVE : BLACK_COLOR);
        entry.material.emissiveIntensity = entryActive ? 0.48 : 0;
      }

      if (uVisual.leaving && uVisual.opacity < 0.02) {
        this.disposeUnionVisual(uVisual);
        this.unionVisuals.delete(unionId);
      }
    }

    if (this.privacyRedacted) {
      this.environment.group.visible = false;
      this.floorGroup.visible = false;
      this.peopleGroup.visible = false;
      this.unionsGroup.visible = false;
      this.renderer.setClearColor('#0F0D0B', 1);
      this.renderer.clear();
    } else {
      this.environment.group.visible = true;
      this.floorGroup.visible = true;
      this.peopleGroup.visible = true;
      this.unionsGroup.visible = true;
      this.renderer.render(this.scene, this.camera);
    }
    this.emitCameraStateIfChanged();
  };

  public setPrivacyRedacted(redacted: boolean): void {
    if (this.privacyRedacted === redacted) return;
    this.privacyRedacted = redacted;
    this.environment.group.visible = !redacted;
    this.floorGroup.visible = !redacted;
    this.peopleGroup.visible = !redacted;
    this.unionsGroup.visible = !redacted;
    if (redacted) {
      this.renderer.setClearColor('#0F0D0B', 1);
      this.renderer.clear();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getArchiveReference(): FamilyArchive | null {
    return this.currentArchive;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('pointerup', this.boundWindowPointerRelease);
    window.removeEventListener('pointercancel', this.boundWindowPointerRelease);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.boundPointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.boundPointerUp);
    this.renderer.domElement.removeEventListener('dblclick', this.boundDoubleClick);
    this.renderer.domElement.removeEventListener('wheel', this.boundWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);

    for (const visual of this.personVisuals.values()) {
      this.disposePersonVisual(visual);
    }
    this.personVisuals.clear();
    for (const uVisual of this.unionVisuals.values()) {
      this.disposeUnionVisual(uVisual);
    }
    this.unionVisuals.clear();

    this.environment.dispose();
    this.backingGeo.dispose();
    this.bezelGeo.dispose();
    this.matBoardGeo.dispose();
    this.portraitPlaneGeo.dispose();
    this.nameplatePlaneGeo.dispose();
    this.cardHitGeo.dispose();
    this.claspGeo.dispose();
    this.claspHitGeo.dispose();
    this.claspHitMat.dispose();

    this.controls.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
