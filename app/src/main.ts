import './style.css';
import { resolveAnchors } from './anchors';
import { checkJoinWarnings } from './campus';
import { CampusSceneApp, createCampusSceneApp } from './scene';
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
        draws: { calls: number; triangles: number };
      } | null;
      applyOverrides: (raw: unknown) => { warnings: string[]; anchorsCount: number };
      resetOverrides: () => void;
      getAnchor: (id: string) => ReturnType<typeof resolveAnchors>[number] | undefined;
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

  ui.setLoading('Starting VJITverse…', 0.02);

  try {
    const app = await createCampusSceneApp(canvas, {
      onProgress: (label, frac) => ui.setLoading(label, frac),
      onFps: (fps) => ui.updateFps(fps),
      onPointerLockChange: (locked) => ui.setPointerLocked(locked),
      onOverviewRender: () => ui.refreshAnchors(),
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
              draws: activeApp.getDrawCallStats(),
            }
          : null,
      applyOverrides: (raw: unknown) => {
        if (!activeApp) throw new Error('App not loaded yet.');
        activeApp.applyOverridesAndRebuild(raw);
        ui.refreshAnchors();
        const warnings = checkJoinWarnings(activeApp.campus);
        return {
          warnings,
          anchorsCount: resolveAnchors(activeApp.campus).length,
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
        activeApp ? resolveAnchors(activeApp.campus).find((a) => a.id === id) : undefined,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Unable to load the campus scene.';
    ui.setError(msg, () => {
      void boot();
    });
  } finally {
    loading = false;
  }
}

void boot();
