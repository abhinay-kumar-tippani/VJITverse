import * as THREE from 'three';
import { buildStudy, enabledStudies, studies } from './studies';
import './study-viewer.css';
import {
  viewParent,
  relatedViews,
  recordedInfo,
  extraViews,
  isRecorded,
  isExtra,
  clampView,
  stairRise,
  type ViewId,
} from './recorded-rooms';

export function openStudies(root: HTMLElement, onExit: () => void, initial?: ViewId): HTMLDialogElement {
  const choices = studies.filter(([id]) => enabledStudies[id]);
  if (!choices.length) throw new Error('No previews enabled');
  const dialog = document.createElement('dialog');
  dialog.className = 'study-viewer';
  dialog.setAttribute('aria-label', 'Campus space previews');
  dialog.innerHTML = `
    <header>
      <div class="study-tag">VJITverse <span>Space previews</span></div>
      <select aria-label="Choose a space"></select>
      <button class="vj-btn" type="button" data-exit>Exit preview</button>
    </header>
    <div class="study-view">
      <div class="study-badge"></div>
      <select class="related-view" aria-label="Related views"></select>
      <div class="study-hint">Drag to look around <span> · W / S to move · Arrow keys to look</span></div>
    </div>
    <footer>
      <div class="study-info" role="status"></div>
      <div class="study-tools">
        <button class="vj-btn" type="button" data-back>Back</button>
        <button class="vj-btn" type="button" data-reset>Reset view</button>
        <button class="vj-btn" type="button" data-next data-primary>Forward</button>
      </div>
    </footer>`;
  const select = dialog.querySelector('select')!;
  choices.forEach(([id, title]) => select.add(new Option(title, id)));
  if (initial) select.value = viewParent(initial);
  const related = dialog.querySelector<HTMLSelectElement>('.related-view')!;
  const view = dialog.querySelector<HTMLElement>('.study-view')!;
  const back = dialog.querySelector<HTMLButtonElement>('[data-back]')!;
  const forward = dialog.querySelector<HTMLButtonElement>('[data-next]')!;
  const reset = dialog.querySelector<HTMLButtonElement>('[data-reset]')!;
  const badge = dialog.querySelector<HTMLElement>('.study-badge')!;
  const info = dialog.querySelector<HTMLElement>('.study-info')!;
  const camera = new THREE.PerspectiveCamera(65, 1, 0.045, 90);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D view. W and S move along the aisle. Arrow keys look around.');
  view.prepend(canvas);
  let current: ReturnType<typeof buildStudy> | undefined;
  let selection: readonly [ViewId, string, string, number, number, number] = choices[0];
  let distance = 0,
    pitch = 0,
    yaw = 0;
  let frame = 0;
  function draw() {
    frame = 0;
    if (!current || !dialog.open) return;
    camera.position.set(
      0,
      selection[0] === 'palms' ? 6.6 : 1.57 + (selection[0] === 'stairs' ? stairRise(distance) : 0),
      -distance
    );
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    renderer.render(current.scene, camera);
  }
  function refresh() {
    const [, , , near, far] = selection;
    distance = clampView(distance, near, far);
    pitch = THREE.MathUtils.clamp(pitch, -1.28, 1.18);
    back.disabled = distance <= near;
    forward.disabled = distance >= far;
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function resize() {
    const width = view.clientWidth,
      height = view.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = width >= 760;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    camera.aspect = width / height;
    // Preserve a horizontal view of the doorway even on tall portrait screens.
    const doorwayFov = THREE.MathUtils.radToDeg(2 * Math.atan(0.84 / camera.aspect));
    camera.fov = THREE.MathUtils.clamp(Math.max(doorwayFov, 72 / Math.sqrt(camera.aspect)), 60, 116);
    camera.updateProjectionMatrix();
    refresh();
  }
  function resetView() {
    distance = selection[3];
    pitch = selection[5];
    yaw = 0;
    refresh();
  }
  function switchView(requested?: ViewId) {
    const base = choices[select.selectedIndex];
    const options = relatedViews.filter((id) => viewParent(id) === base[0]);
    related.replaceChildren(new Option(base[0] === 'sports' ? 'Ground floor' : base[1], base[0]));
    for (const id of options) {
      const text = isRecorded(id) ? recordedInfo(id)[0] : extraViews[id][0];
      related.add(new Option(text, id));
    }
    related.hidden = options.length === 0;
    if (requested) related.value = requested;
    const id = (related.value || base[0]) as ViewId;
    if (options.length && id === base[0] && base[0] !== 'sports')
      related.options[0].text = 'More views (' + options.length + ')';

    current?.dispose();
    if (isRecorded(id)) selection = [id, ...recordedInfo(id)];
    else if (isExtra(id)) selection = [id, ...extraViews[id]];
    else selection = base;
    current = buildStudy(selection[0]);
    canvas.setAttribute('aria-description', selection[1] + '. ' + selection[2]);
    info.textContent = selection[2];
    badge.textContent =
      String(select.selectedIndex + 1).padStart(2, '0') + ' / ' + choices.length + '   ·   Separate model';
    renderer.shadowMap.needsUpdate = true;
    resetView();
  }
  function move(dir: number) {
    distance += dir * Math.min(1, (selection[4] - selection[3]) / 6);
    refresh();
  }
  related.onchange = () => {
    switchView(related.value as ViewId);
    canvas.focus();
  };
  select.addEventListener('change', () => {
    switchView();
    canvas.focus();
  });
  reset.onclick = resetView;
  back.onclick = () => move(-1);
  forward.onclick = () => move(1);
  const exit = dialog.querySelector<HTMLButtonElement>('[data-exit]')!;
  exit.onclick = () => dialog.close();
  // A drag immediately before rotation can suppress the next compatibility click.
  // Consume only a completed single-finger tap ending inside this button.
  exit.addEventListener(
    'touchend',
    (event) => {
      if (event.touches.length || event.changedTouches.length !== 1) return;
      const touch = event.changedTouches[0];
      if (!exit.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return;
      if (event.cancelable) event.preventDefault();
      exit.click();
    },
    { passive: false }
  );
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.target === select || e.target === related || e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.code) {
      case 'KeyW':
        move(1);
        break;
      case 'KeyS':
        move(-1);
        break;
      case 'ArrowUp':
        pitch += 0.085;
        break;
      case 'ArrowDown':
        pitch -= 0.085;
        break;
      case 'ArrowLeft':
        yaw += 0.12;
        break;
      case 'ArrowRight':
        yaw -= 0.12;
        break;
      default:
        return;
    }
    e.preventDefault();
    refresh();
  });
  let drag: { x: number; y: number; id: number } | null = null;
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary) return;
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  canvas.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    yaw -= (e.clientX - drag.x) * 0.006;
    pitch -= (e.clientY - drag.y) * 0.006;
    drag.x = e.clientX;
    drag.y = e.clientY;
    refresh();
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  const observer = new ResizeObserver(resize);
  function dispose() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    current?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    dialog.remove();
  }
  try {
    root.append(dialog);
    dialog.showModal();
    switchView(initial);
    resize();
    observer.observe(view);
    canvas.focus();
  } catch (error) {
    dispose();
    throw error;
  }
  dialog.addEventListener(
    'close',
    () => {
      dispose();
      onExit();
    },
    { once: true }
  );
  return dialog;
}
