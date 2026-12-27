import './style.css';
import './ui-kit.css';
import { resolveAnchors } from './anchors';
import { checkJoinWarnings } from './campus';
import { CampusSceneApp, PerfStats, createCampusSceneApp } from './scene';
import { GateStudyState, PilotStats } from './pilot';
import { BktPilotStats, BktVariantState } from './pilot-bkt';
import { WingsPilotStats, WingsVariantState } from './pilot-wings';
import { createUI } from './ui';

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const ui = createUI(uiRoot);
let activeApp: CampusSceneApp | null = null;
let loading = false;

declare global {
  interface Window {
    __vjitverse?: {
      getStatus: () => {
        loaded: boolean;
        mode: string;
        rootCount: number;
        pose: { x: number; y: number; z: number; yaw: number; pitch: number };
        fov: number;
        zoom: number;
        speedMode: string;
        preset: string;
        draws: { calls: number; triangles: number };
        activePanel: string;
        selectedId: string | null;
      } | null;
      getPerfStats: () => PerfStats | null;
      applyOverrides: (raw: unknown) => {
        warnings: string[];
        anchorsCount: number;
        recoveredFromUnsafePose: boolean;
        recoveryMessage?: string;
      };
      resetOverrides: () => void;
      getAnchor: (id: string) => ReturnType<typeof resolveAnchors>[number] | undefined;
      getColliderLabels: (groupId: string) => string[];
      visitAnchor: (id: string, gate?: 'boys' | 'girls') => { ok: boolean; reason?: string };
      visitPoint: (x: number, z: number, yaw: number, pitch?: number) => { ok: boolean; reason?: string };
      resetToG0: () => { ok: boolean; reason?: string };
      setMode: (mode: 'walk' | 'overview') => void;
      zoomMap: (factor: number) => void;
      focusMapPlace: (id: string, zoom?: number) => boolean;
      fitMap: () => void;
      setPilotEnabled: (enabled: boolean) => void;
      setGateStudy: (patch: Partial<GateStudyState>) => GateStudyState | null;
      getGateStudy: () => GateStudyState | null;
      getPilotStats: () => PilotStats | null;
      setBktVariants: (patch: Partial<BktVariantState>) => BktVariantState | null;
      getBktVariants: () => BktVariantState | null;
      getBktStats: () => BktPilotStats | null;
      setWingsVariants: (patch: Partial<WingsVariantState>) => WingsVariantState | null;
      getWingsVariants: () => WingsVariantState | null;
      getWingsStats: () => WingsPilotStats | null;
    };
  }
}

async function boot() {
  if (loading) return;
  loading = true;

  if (activeApp) {
    activeApp.dispose();
    activeApp = null;
  }

  ui.setLoading('Checking campus register…', null);

  try {
    const app = await createCampusSceneApp(canvas, {
      onProgress: (label, frac) => ui.setLoading(label, frac),
      onFps: (fps, stateLabel) => ui.updateFps(fps, stateLabel),
      onPointerLockChange: (locked) => ui.setPointerLocked(locked),
      onOverviewRender: () => ui.updateOverviewProjection(),
      onFirstMoveOrInput: () => ui.onWalkInput(),
      onContextLost: () => ui.setContextLost(true, () => void boot()),
      onContextRestored: () => ui.setContextLost(false, () => void boot()),
    });
    activeApp = app;
    ui.attachApp(app);
    ui.setReady();

    window.__vjitverse = {
      getStatus: () =>
        activeApp
          ? {
              loaded: true,
              mode: activeApp.getMode(),
              rootCount: activeApp.campus.rootById.size,
              pose: activeApp.walk.getPose(),
              fov: activeApp.walk.camera.fov,
              zoom: activeApp.overview.getZoom(),
              speedMode: activeApp.walk.getSpeedMode(),
              preset: activeApp.lighting.getPreset(),
              draws: activeApp.getDrawCallStats(),
              activePanel: ui.getActivePanel(),
              selectedId: ui.getSelectedId(),
            }
          : null,
      getPerfStats: () => (activeApp ? activeApp.getPerfStats() : null),
      applyOverrides: (raw: unknown) => {
        if (!activeApp) throw new Error('App not loaded yet.');
        const res = activeApp.applyOverridesAndRebuild(raw);
        ui.refreshAnchors();
        const warnings = checkJoinWarnings(activeApp.campus);
        return {
          warnings,
          anchorsCount: resolveAnchors(activeApp.campus, {
            collisionWorld: activeApp.collisionWorld,
            sampleGround: activeApp.sampleGround,
          }).length,
          recoveredFromUnsafePose: res.recoveredFromUnsafePose,
          recoveryMessage: res.recoveryMessage,
        };
      },
      resetOverrides: () => {
        if (!activeApp) return;
        activeApp.applyOverridesAndRebuild({
          baseRevision: activeApp.campus.register.revision,
          groups: {},
        });
        ui.refreshAnchors();
      },
      getAnchor: (id: string) =>
        activeApp
          ? resolveAnchors(activeApp.campus, {
              collisionWorld: activeApp.collisionWorld,
              sampleGround: activeApp.sampleGround,
            }).find((a) => a.id === id)
          : undefined,
      getColliderLabels: (groupId: string) =>
        activeApp
          ? Array.from(
              new Set(
                activeApp.collisionWorld.colliders
                  .filter((c) => c.groupId === groupId)
                  .map((c) => c.label)
              )
            )
          : [],
      visitAnchor: (id: string, gate?: 'boys' | 'girls') => ui.visitAnchor(id, gate),
      visitPoint: (x: number, z: number, yaw: number, pitch = 0.08) =>
        activeApp
          ? activeApp.visitPoint(x, z, yaw, pitch)
          : { ok: false, reason: 'App not loaded yet.' },
      resetToG0: () => ui.resetToG0(),
      setMode: (mode) => ui.setMode(mode),
      zoomMap: (factor) => {
        activeApp?.zoomOverview(factor);
        ui.updateOverviewProjection();
      },
      focusMapPlace: (id, zoom) => ui.focusMapPlace(id, zoom),
      fitMap: () => {
        activeApp?.resetOverviewFit();
        ui.updateOverviewProjection();
      },
      setPilotEnabled: (enabled) => ui.setPilotEnabled(enabled),
      setGateStudy: (patch) => {
        if (!activeApp) return null;
        const next = activeApp.setGateStudy(patch);
        ui.syncGateStudyUi();
        return next;
      },
      getGateStudy: () => (activeApp ? activeApp.getGateStudy() : null),
      getPilotStats: () => (activeApp ? activeApp.getPilotStats() : null),
      setBktVariants: (patch) => {
        if (!activeApp) return null;
        const next = activeApp.setBktVariants(patch);
        ui.syncGateStudyUi();
        return next;
      },
      getBktVariants: () => (activeApp ? activeApp.getBktVariants() : null),
      getBktStats: () => (activeApp ? activeApp.getBktStats() : null),
      setWingsVariants: (patch) => {
        if (!activeApp) return null;
        const next = activeApp.setWingsVariants(patch);
        ui.syncGateStudyUi();
        return next;
      },
      getWingsVariants: () => (activeApp ? activeApp.getWingsVariants() : null),
      getWingsStats: () => (activeApp ? activeApp.getWingsStats() : null),
    };
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : 'The 3D tour couldn’t load. You can still look up places.';
    const friendly = /webgl/i.test(rawMsg)
      ? '3D graphics are unavailable in this browser or device. You can still search and browse campus places.'
      : rawMsg.includes('couldn’t load')
        ? rawMsg
        : 'The 3D tour couldn’t load. You can still look up places.';
    ui.setError(friendly, () => {
      void boot();
    });
  } finally {
    loading = false;
  }
}

void boot();
