import type { CampusState } from '../../campus';
import type { PlayerPose } from '../../walk';

// Register coordinates use metres, +X east, -Z north. Keep the map north up
// and turn only the field-of-view cone. The full map handles selection.
export function drawRadar(canvas: HTMLCanvasElement, campus: CampusState, pose: PlayerPose) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const r = canvas.width / 2;
  const scale = r / 90;
  c.resetTransform();
  c.clearRect(0, 0, r * 2, r * 2);
  c.save();
  c.translate(r, r + 24);
  c.scale(scale, scale);
  c.translate(-pose.x, -pose.z);
  const polygon = (points: readonly [number, number][]) => {
    points.forEach(([x, z], i) => (i === 0 ? c.moveTo(x, z) : c.lineTo(x, z)));
  };
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.save();
  const path = campus.resolvedGroups.get('PATH');
  if (path) {
    c.translate(path.origin[0], path.origin[2]);
    c.scale(path.scaleX, path.scaleZ);
  }
  for (const road of Object.values(campus.register.roads)) {
    c.beginPath();
    polygon(road.lineWorldXZm);
    c.lineWidth = road.draftWidthM + 1.4;
    c.strokeStyle = '#c6cbbb';
    c.stroke();
    c.lineWidth = Math.max(1, road.draftWidthM - 0.9);
    c.strokeStyle = '#6c7771';
    c.stroke();
  }
  c.restore();
  const labels: Record<string, string> = { R8: 'A', R7: 'B', S: 'S', C: 'C', N: 'N', R5: 'D', R4: 'E', K: 'K' };
  for (const [id, group] of campus.resolvedGroups) {
    const shape = campus.register.groups[id];
    if (!shape?.approxOutlineLocalXZm) continue;
    const [x, , z] = group.origin;
    if (Math.abs(x - pose.x) > 165 || Math.abs(z - pose.z) > 190) continue;
    c.save();
    c.translate(x, z);
    c.scale(group.scaleX, group.scaleZ);
    c.beginPath();
    polygon(shape.approxOutlineLocalXZm);
    c.closePath();
    for (const voidShape of shape.approxVoidsLocalXZm ?? []) {
      polygon(voidShape);
      c.closePath();
    }
    c.fillStyle = group.category === 'landscape' ? '#578970' : group.category === 'court' ? '#528697' : '#a6aca4';
    c.fill('evenodd');
    c.strokeStyle = 'rgba(255,255,255,.65)';
    c.lineWidth = 1;
    c.stroke();
    if (labels[id]) {
      c.font = 'bold 11px system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
      c.fillStyle = '#192626';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(labels[id], 0, 0);
    }
    c.restore();
  }
  c.restore();
  c.save();
  c.translate(r, r + 24);
  c.rotate(-pose.yaw);
  const cone = c.createLinearGradient(0, 0, 0, -r);
  cone.addColorStop(0, '#ffcf76b3');
  cone.addColorStop(1, '#ffcf7600');
  c.beginPath();
  c.moveTo(0, 0);
  c.arc(0, 0, r, -2.28, -0.86);
  c.closePath();
  c.fillStyle = cone;
  c.fill();
  c.beginPath();
  polygon([
    [0, -22],
    [-14, 14],
    [0, 9],
    [14, 14],
  ]);
  c.closePath();
  c.lineWidth = 5;
  c.strokeStyle = '#152222';
  c.stroke();
  c.fillStyle = '#ffd285';
  c.fill();
  c.restore();
}
