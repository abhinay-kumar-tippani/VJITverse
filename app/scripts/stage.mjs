import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(appRoot, '..');

const glbSrc = path.join(repoRoot, 'assets', 'r05', 'VJITverse-Miniature.glb');
const registerSrc = path.join(repoRoot, 'campus', 'r05.json');
const overridesSrc = path.join(repoRoot, 'campus', 'overrides.json');
const outDir = path.join(appRoot, 'public', 'campus');

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

const RUNTIME_OVERRIDE_FIELDS = ['label', 'originXYZm', 'widthM', 'depthM'];

export function sanitizeRuntimeOverrides(rawOverrides, register) {
  if (!rawOverrides || typeof rawOverrides !== 'object' || Array.isArray(rawOverrides)) {
    throw new Error('Overrides file must be a JSON object.');
  }
  if (register && rawOverrides.baseRevision !== register.revision) {
    throw new Error(
      `Overrides baseRevision "${String(rawOverrides.baseRevision)}" does not match register revision "${register.revision}".`
    );
  }
  const cleanGroups = {};
  const { planScaleXZ } = rawOverrides;
  if (planScaleXZ !== undefined && (!Number.isFinite(planScaleXZ) || planScaleXZ <= 0)) {
    throw new Error('planScaleXZ must be a positive finite number.');
  }
  const srcGroups =
    rawOverrides.groups && typeof rawOverrides.groups === 'object' && !Array.isArray(rawOverrides.groups)
      ? rawOverrides.groups
      : {};
  for (const [id, entry] of Object.entries(srcGroups)) {
    if (register && !register.groups?.[id]) {
      throw new Error(`Unsupported Map ID "${id}" in overrides during staging.`);
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const cleanEntry = {};
    for (const field of RUNTIME_OVERRIDE_FIELDS) {
      if (entry[field] !== undefined) {
        cleanEntry[field] = entry[field];
      }
    }
    cleanGroups[id] = cleanEntry;
  }
  return {
    baseRevision: rawOverrides.baseRevision,
    ...(planScaleXZ !== undefined ? { planScaleXZ } : {}),
    groups: cleanGroups,
  };
}

function runStage() {
  const register = readJson(registerSrc);
  const overrides = readJson(overridesSrc);

  if (!fs.existsSync(glbSrc)) {
    console.error(`Missing GLB asset: ${glbSrc}`);
    process.exit(1);
  }

  const actualGlbHash = sha256File(glbSrc);
  if (register.glbSHA256 && actualGlbHash !== register.glbSHA256) {
    console.error(
      `GLB SHA-256 mismatch!\n  expected: ${register.glbSHA256}\n  actual:   ${actualGlbHash}`
    );
    process.exit(1);
  }

  const sumsPath = path.join(repoRoot, 'SHA256SUMS.txt');
  if (fs.existsSync(sumsPath)) {
    const sumsText = fs.readFileSync(sumsPath, 'utf8');
    for (const line of sumsText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^([0-9a-f]{64})\s+(.+)$/i);
      if (!match) continue;
      const [, expected, relPath] = match;
      if (relPath === 'assets/r05/VJITverse-Miniature.glb' && expected !== actualGlbHash) {
        console.error(`SHA256SUMS.txt mismatch for ${relPath}`);
        process.exit(1);
      }
      if (relPath === 'campus/r05.json') {
        const actualRegHash = sha256File(registerSrc);
        if (expected !== actualRegHash) {
          console.error(`SHA256SUMS.txt mismatch for ${relPath}`);
          process.exit(1);
        }
      }
    }
  }

  // Stage only runtime fields — never copy source paths, reference docs, PDFs, or private photos.
  const runtimeGroups = {};
  for (const [id, g] of Object.entries(register.groups || {})) {
    runtimeGroups[id] = {
      label: g.label,
      category: g.category,
      nodeName: g.nodeName,
      originXYZm: g.originXYZm,
      meshChildren: g.meshChildren,
      ...(g.floorsIncludingGround !== undefined ? { floorsIncludingGround: g.floorsIncludingGround } : {}),
      ...(g.assumedStoreyHeightM !== undefined ? { assumedStoreyHeightM: g.assumedStoreyHeightM } : {}),
      ...(g.draftWidthM !== undefined ? { draftWidthM: g.draftWidthM } : {}),
      ...(g.draftDepthM !== undefined ? { draftDepthM: g.draftDepthM } : {}),
      ...(g.approxOutlineLocalXZm !== undefined ? { approxOutlineLocalXZm: g.approxOutlineLocalXZm } : {}),
      ...(g.approxVoidsLocalXZm !== undefined ? { approxVoidsLocalXZm: g.approxVoidsLocalXZm } : {}),
      ...(g.deckFloorIndices !== undefined ? { deckFloorIndices: g.deckFloorIndices } : {}),
      ...(g.facilities !== undefined ? { facilities: g.facilities } : {}),
      ...(g.splitAtZMetres !== undefined ? { splitAtZMetres: g.splitAtZMetres } : {}),
      ...(g.openingsXZm !== undefined ? { openingsXZm: g.openingsXZm } : {}),
      ...(g.endpointsXZm !== undefined ? { endpointsXZm: g.endpointsXZm } : {}),
      ...(g.notes !== undefined ? { notes: g.notes } : {}),
    };
  }

  const runtimeRegister = {
    revision: register.revision,
    glbSHA256: register.glbSHA256,
    metrics: register.metrics,
    units: register.units,
    axes: register.axes,
    groups: runtimeGroups,
    roads: register.roads,
    excludedFromCampus: register.excludedFromCampus,
  };

  const runtimeOverrides = sanitizeRuntimeOverrides(overrides, register);

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  fs.copyFileSync(glbSrc, path.join(outDir, 'VJITverse-Miniature.glb'));
  fs.writeFileSync(path.join(outDir, 'r05.json'), JSON.stringify(runtimeRegister, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'overrides.json'), JSON.stringify(runtimeOverrides, null, 2) + '\n', 'utf8');

  console.log(
    `Staged VJITverse R${register.revision} into public/campus/ ` +
      `(GLB SHA-256 verified: ${actualGlbHash.slice(0, 12)}…, ` +
      `${Object.keys(runtimeGroups).length} groups, ${Object.keys(register.roads || {}).length} roads).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runStage();
}
