import * as THREE from 'three';
import './style.css';

const BLOCK_SIZE = 0.05;
const TABLE_DRAG_DEADZONE = 0.02;
const TABLE_DRAG_SMOOTHING = 0.35;
const COLORS = [0xff5f6d, 0xffc857, 0x63d6a8, 0x5fa8ff, 0xb58cff];
const TABLE_DEFAULT = { width: 0.8, depth: 0.6, rotation: 0 };
const HAND_JOINTS = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip', 'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip', 'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip', 'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip', 'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip'];

const ui = {
  hero: document.querySelector('#welcome-card'),
  enter: document.querySelector('#enter-ar'),
  preview: document.querySelector('#desktop-preview'),
  status: document.querySelector('#status-card'),
  statusText: document.querySelector('#status-text'),
  help: document.querySelector('#help-card'),
  helpTitle: document.querySelector('#help-title'),
  helpText: document.querySelector('#help-text'),
  confirm: document.querySelector('#confirm-table'),
  desktop: document.querySelector('#desktop-controls'),
};

const scene = new THREE.Scene();
scene.background = null;
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.01, 30);
camera.position.set(0, 1.35, 1.65);
camera.lookAt(0, 0.35, 0);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xc6e8ff, 0x152536, 2.2));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.7);
keyLight.position.set(-1.5, 2.5, 1.3); scene.add(keyLight);

const world = new THREE.Group(); scene.add(world);
const table = new THREE.Group(); world.add(table);
const tableTop = new THREE.Group(); table.add(tableTop);
const grid = new THREE.Group(); table.add(grid);
const tray = new THREE.Group(); world.add(tray);
const placed = new THREE.Group(); world.add(placed);
const setupButtons = new THREE.Group(); world.add(setupButtons);
const persistentButtons = new THREE.Group(); world.add(persistentButtons);
const confirmButton = new THREE.Group(); world.add(confirmButton);
const placementCursor = new THREE.Group(); world.add(placementCursor);
const cursorRing = new THREE.Mesh(new THREE.RingGeometry(.018, .026, 24), new THREE.MeshBasicMaterial({ color: 0x79e4da, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false }));
cursorRing.rotation.x = -Math.PI / 2; cursorRing.renderOrder = 15; placementCursor.add(cursorRing);
const pointerBeam = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8, depthTest: false, depthWrite: false }));
pointerBeam.renderOrder = 14; pointerBeam.visible = false; world.add(pointerBeam);

let tableState = { ...TABLE_DEFAULT, y: 0.35, x: 0, z: 0, confirmed: false, locked: false, aligned: false, spawnedInFront: false };
let setupMode = true;
let desktopMode = false;
let session = null;
let handObjects = [];
let pinchState = new Map();
let held = null;
let ghost = null;
let hoverTarget = null;
let dragging = false;
let tableDrag = null;
let pinchDrag = null;
let buildDrag = null;
let previewBlocks = [];
let selectedColor = COLORS[0];
const occupancy = new Map();

function blockMaterial(color, opacity = 1) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02, transparent: opacity < 1, opacity });
}

function addHandHighlight(hand) {
  if (hand.userData.handHighlightAdded) return;
  const jointMaterial = new THREE.MeshBasicMaterial({ color: 0x23f4df, transparent: true, opacity: .95, depthTest: false, depthWrite: false });
  const fingertipMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthTest: false, depthWrite: false });
  let added = 0;
  for (const name of HAND_JOINTS) {
    const joint = hand.joints?.[name];
    if (!joint) continue;
    const isTip = name.endsWith('-tip');
    const marker = new THREE.Mesh(new THREE.SphereGeometry(isTip ? .018 : .01, 8, 8), isTip ? fingertipMaterial : jointMaterial);
    marker.renderOrder = 20;
    joint.add(marker);
    added += 1;
  }
  if (added > 0) hand.userData.handHighlightAdded = true;
}

// All blocks are made here so this can be swapped for a GLB factory later.
function createBlock(color, { ghost: isGhost = false } = {}) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(BLOCK_SIZE * .96, BLOCK_SIZE * .96, BLOCK_SIZE * .96), blockMaterial(color, isGhost ? .45 : 1));
  body.castShadow = true;
  group.add(body);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BLOCK_SIZE * .965, BLOCK_SIZE * .965, BLOCK_SIZE * .965)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: isGhost ? .28 : .3 }));
  group.add(edges);
  group.userData.color = color;
  group.userData.block = true;
  group.userData.body = body;
  group.userData.edgeMaterial = edges.material;
  return group;
}

function makeLabel(text, color = '#eaf6ff') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height); ctx.font = '700 28px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(text, 128, 48);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.16, .06), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  mesh.position.y = .034; mesh.rotation.x = -Math.PI / 2; return mesh;
}

function makeControl(label, action, x, z, parent = setupButtons) {
  const g = new THREE.Group(); g.position.set(x, .018, z); g.userData.action = action;
  const isConfirm = action === 'confirm';
  const plate = new THREE.Mesh(new THREE.BoxGeometry(isConfirm ? .24 : .12, .018, isConfirm ? .11 : .065), new THREE.MeshStandardMaterial({ color: isConfirm ? 0x236b70 : 0x17344c, roughness: .65 })); plate.userData.action = action;
  g.add(plate, makeLabel(label)); parent.add(g); return g;
}

function rebuildTable() {
  tableTop.clear(); grid.clear(); setupButtons.clear(); persistentButtons.clear(); confirmButton.clear();
  syncTableTransform();
  const top = new THREE.Mesh(new THREE.BoxGeometry(tableState.width, .018, tableState.depth), new THREE.MeshStandardMaterial({ color: 0x53d4cc, transparent: true, opacity: .22, roughness: .4 }));
  top.userData.table = true; tableTop.add(top);
  const lines = new THREE.GridHelper(Math.max(tableState.width, tableState.depth), Math.round(Math.max(tableState.width, tableState.depth) / BLOCK_SIZE), 0x79e4da, 0x4b8b9a);
  lines.scale.set(tableState.width / Math.max(tableState.width, tableState.depth), 1, tableState.depth / Math.max(tableState.width, tableState.depth)); lines.position.y = .012; lines.material.transparent = true; lines.material.opacity = .3; grid.add(lines);
  // The tabletop is positioned by pinching and physically dragging it. Keep one
  // confirmation control in-world, without requiring button presses for placement.
  placeConfirmButton();
  setupButtons.visible = setupMode;
  grid.visible = setupMode || desktopMode;
  placementCursor.visible = tableState.confirmed || desktopMode;
  rebuildTray();
}

function placeConfirmButton() {
  confirmButton.clear();
  confirmButton.position.set(tableState.x, tableState.y + .14, tableState.z + tableState.depth / 2 + .18);
  confirmButton.rotation.y = tableState.rotation;
  confirmButton.visible = setupMode;
  makeControl('CONFIRM', 'confirm', 0, 0, confirmButton);
}

function syncTableTransform() {
  table.position.set(tableState.x, tableState.y, tableState.z); table.rotation.y = tableState.rotation;
  setupButtons.position.copy(table.position); setupButtons.rotation.y = table.rotation.y;
  persistentButtons.position.copy(table.position); persistentButtons.rotation.y = table.rotation.y;
  tray.position.copy(table.position); tray.rotation.y = table.rotation.y;
}

function rebuildTray() {
  tray.clear(); tray.visible = tableState.confirmed || desktopMode;
  tray.position.copy(table.position); tray.rotation.y = table.rotation.y;
  const z = tableState.depth / 2 - .075;
  const trayY = .043;
  COLORS.forEach((color, i) => { const b = createBlock(color); b.position.set((i - 2) * .075, trayY, z); b.userData.tray = true; tray.add(b); });
  const remove = new THREE.Mesh(new THREE.BoxGeometry(.18, .035, .08), new THREE.MeshStandardMaterial({ color: 0x9f4455, roughness: .75 })); remove.position.set(.32, .018, z); remove.userData.removeZone = true; tray.add(remove); tray.add(makeLabel('REMOVE', '#ffd7dc')).position.set(.32, .04, z);
}

function updateHelp() {
  ui.help.classList.remove('hidden');
  if (setupMode && !tableState.aligned) { ui.helpTitle.textContent = 'Place your tabletop'; ui.helpText.textContent = 'Pinch with your index fingertip just above the table center.'; }
  else if (setupMode) { ui.helpTitle.textContent = 'Move your tabletop'; ui.helpText.textContent = 'Use your right hand. Pinch anywhere, move your whole hand to position the surface precisely, then release and confirm.'; }
  else { ui.helpTitle.textContent = 'Build with hand pointer'; ui.helpText.textContent = 'Point at a cell and pinch. Drag left/right or forward/back to extend a row, or raise your hand while pinched to stack upward. Release to place.'; }
  ui.confirm.classList.toggle('hidden', !setupMode || !tableState.aligned);
}

function setStatus(text, tone = 'good') { ui.status.classList.remove('hidden'); ui.statusText.textContent = text; document.querySelector('.status-dot').style.background = tone === 'bad' ? '#ff7180' : '#79e4da'; }

function alignTable(point) { tableState.x = point.x; tableState.y = point.y - .018; tableState.z = point.z; tableState.aligned = true; tableDrag = null; rebuildTable(); updateHelp(); }
function beginTableDrag(handIndex, point, hand) {
  const anchor = handAnchorPoint(hand) || point;
  tableDrag = { handIndex, startAnchor: anchor.clone(), startTable: table.position.clone(), startPoint: point.clone(), lastTarget: table.position.clone(), active: false };
  setStatus('Pinch held · move farther to drag');
}

function updateTableDrag(hand, fallbackPoint) {
  if (!tableDrag) return;
  const anchor = handAnchorPoint(hand) || fallbackPoint;
  const delta = anchor.clone().sub(tableDrag.startAnchor);
  if (!tableDrag.active) {
    if (delta.length() < TABLE_DRAG_DEADZONE) return;
    tableDrag.active = true;
    setStatus('Dragging tabletop · release to place');
  }
  const target = tableDrag.startTable.clone().add(delta);
  tableDrag.lastTarget.lerp(target, TABLE_DRAG_SMOOTHING);
  tableState.x = tableDrag.lastTarget.x; tableState.y = tableDrag.lastTarget.y; tableState.z = tableDrag.lastTarget.z;
  syncTableTransform();
}
function adjust(action) {
  const step = .05;
  if (action === 'widthUp') tableState.width = Math.min(1.4, tableState.width + step); if (action === 'widthDown') tableState.width = Math.max(.3, tableState.width - step);
  if (action === 'depthUp') tableState.depth = Math.min(1.2, tableState.depth + step); if (action === 'depthDown') tableState.depth = Math.max(.3, tableState.depth - step);
  if (action === 'heightUp') tableState.y += step; if (action === 'heightDown') tableState.y -= step;
  if (action === 'rotateLeft') tableState.rotation -= Math.PI / 12; if (action === 'rotateRight') tableState.rotation += Math.PI / 12;
  if (action === 'align' && desktopMode) { setupMode = true; tableState.confirmed = false; tableState.locked = false; tableState.aligned = true; }
  if (action === 'confirm') { setupMode = false; tableState.confirmed = true; tableState.locked = true; setupButtons.visible = false; grid.visible = false; setStatus('Table locked · reload to place again'); updateHelp(); }
  rebuildTable();
}

function localCell(point) {
  const inv = new THREE.Vector3(point.x - table.position.x, 0, point.z - table.position.z); inv.applyAxisAngle(new THREE.Vector3(0, 1, 0), -table.rotation.y);
  const gx = Math.floor((inv.x + tableState.width / 2) / BLOCK_SIZE); const gz = Math.floor((inv.z + tableState.depth / 2) / BLOCK_SIZE);
  const cols = Math.floor(tableState.width / BLOCK_SIZE); const rows = Math.floor(tableState.depth / BLOCK_SIZE);
  if (gx < 0 || gz < 0 || gx >= cols || gz >= rows) return null;
  return { gx, gz, cols, rows, localX: (gx + .5) * BLOCK_SIZE - tableState.width / 2, localZ: (gz + .5) * BLOCK_SIZE - tableState.depth / 2 };
}
function cellWorld(cell, height) { const p = new THREE.Vector3(cell.localX, .018 + BLOCK_SIZE / 2 + height * BLOCK_SIZE, cell.localZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), table.rotation.y); return p.add(table.position); }
function key(cell) { return `${cell.gx},${cell.gz}`; }

function updateGhost(point, hand = null) {
  if (!held) return;
  const cell = localCell(point);
  if (!cell) {
    const invalidPoint = point.clone(); invalidPoint.y = table.position.y + .025;
    ghost.position.copy(invalidPoint); ghost.visible = true; ghost.userData.valid = false; setGhostAppearance(false); updateCursor(point, null, false, hand); return;
  }
  const k = key(cell); const height = occupancy.get(k) || 0; const p = cellWorld(cell, height); ghost.position.copy(p); ghost.visible = true; ghost.userData.valid = true; ghost.userData.cell = cell; ghost.userData.height = height;
  setGhostAppearance(true); updateCursor(point, cell, true, hand);
}
function setGhostAppearance(valid) {
  if (!ghost) return;
  setPreviewAppearance(ghost, valid);
}
function setPreviewAppearance(block, valid) {
  block.userData.body.material.color.setHex(valid ? block.userData.color : 0xff365f);
  block.userData.body.material.opacity = valid ? .45 : .35;
  block.userData.edgeMaterial.color.setHex(valid ? 0xffffff : 0xff365f);
}
function clearPreviewBlocks() {
  for (const block of previewBlocks) block.removeFromParent();
  previewBlocks = [];
}
function updateBuildPreview(point, hand) {
  if (!buildDrag || !ghost) { updateGhost(point, hand); return; }
  const current = localCell(point);
  if (!current) {
    clearPreviewBlocks();
    updateGhost(point, hand);
    buildDrag.cells = [];
    buildDrag.valid = false;
    return;
  }

  const dx = current.gx - buildDrag.anchorCell.gx;
  const dz = current.gz - buildDrag.anchorCell.gz;
  const useX = Math.abs(dx) >= Math.abs(dz);
  const distance = useX ? dx : dz;
  const direction = Math.sign(distance) || 1;
  const count = Math.abs(distance);
  const handAnchor = hand ? handAnchorPoint(hand) : null;
  const levels = handAnchor && buildDrag.startAnchor
    ? THREE.MathUtils.clamp(1 + Math.round(Math.max(0, handAnchor.y - buildDrag.startAnchor.y) / BLOCK_SIZE), 1, 20)
    : 1;
  const cells = [];
  for (let step = 0; step <= count; step += 1) {
    const gx = useX ? buildDrag.anchorCell.gx + step * direction : buildDrag.anchorCell.gx;
    const gz = useX ? buildDrag.anchorCell.gz : buildDrag.anchorCell.gz + step * direction;
    const cell = {
      gx,
      gz,
      cols: buildDrag.anchorCell.cols,
      rows: buildDrag.anchorCell.rows,
      localX: (gx + .5) * BLOCK_SIZE - tableState.width / 2,
      localZ: (gz + .5) * BLOCK_SIZE - tableState.depth / 2,
    };
    const baseHeight = occupancy.get(key(cell)) || 0;
    for (let level = 0; level < levels; level += 1) cells.push({ cell, height: baseHeight + level });
  }
  if (!cells.length) {
    clearPreviewBlocks();
    updateGhost(point, hand);
    buildDrag.cells = [];
    buildDrag.valid = false;
    return;
  }

  clearPreviewBlocks();
  buildDrag.cells = cells;
  buildDrag.valid = true;
  for (const [index, entry] of cells.entries()) {
    const block = index === 0 ? ghost : createBlock(held.userData.color, { ghost: true });
    if (index > 0) { previewBlocks.push(block); world.add(block); }
    block.position.copy(cellWorld(entry.cell, entry.height));
    block.visible = true;
    setPreviewAppearance(block, true);
  }
  updateCursor(point, current, true, hand);
}
function updateCursor(point, cell, valid, hand = null) {
  if (!tableState.confirmed && !desktopMode) return;
  placementCursor.visible = true;
  const target = cell ? cellWorld(cell, 0) : point.clone();
  target.y = table.position.y + .023;
  placementCursor.position.copy(target);
  cursorRing.material.color.setHex(valid ? 0x79e4da : 0xff365f);
  if (hand) {
    const pointerJoint = hand?.joints?.['index-finger-phalanx-distal'] || hand?.joints?.['index-finger-phalanx-intermediate'] || hand?.joints?.['index-finger-tip'];
    const start = pointerJoint?.getWorldPosition(new THREE.Vector3()) || handAnchorPoint(hand);
    if (start) {
      pointerBeam.geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        start.x, start.y, start.z, target.x, target.y, target.z,
      ], 3));
      pointerBeam.geometry.computeBoundingSphere();
      pointerBeam.visible = true;
    }
  }
}
function removeBlock(block) { if (!block) return; const k = block.userData.cell && key(block.userData.cell); if (k) { const list = occupancy.get(k) || 0; occupancy.set(k, Math.max(0, list - 1)); } placed.remove(block); }
function pickNearest(point) {
  let best = null; let dist = .055;
  const candidates = [...tray.children, ...placed.children];
  for (const b of candidates) { if (!b.userData.block) continue; const d = b.getWorldPosition(new THREE.Vector3()).distanceTo(point); if (d < dist) { dist = d; best = b; } }
  if (best?.parent === placed) { const k = best.userData.cell && key(best.userData.cell); if (k) occupancy.set(k, Math.max(0, (occupancy.get(k) || 1) - 1)); }
  return best;
}
function startHold(pickPoint, placementPoint, hand = null) {
  buildDrag = null;
  clearPreviewBlocks();
  const selectionPoint = placementPoint || pickPoint;
  held = pickNearest(selectionPoint) || pickNearest(pickPoint);
  if (!held) {
    if (!placementPoint) return false;
    if (!localCell(placementPoint)) return false;
    held = createBlock(selectedColor, { ghost: false });
    held.userData.originalParent = null;
    held.userData.spawnedFromPointer = true;
  }
  selectedColor = held.userData.color;
  if (!held.userData.spawnedFromPointer) held.userData.originalParent = held.parent;
  held.userData.originalPosition = held.position.clone();
  if (held.parent === tray) tray.remove(held); else if (held.parent === placed) placed.remove(held);
  const color = held.userData.color;
  ghost = createBlock(color, { ghost: true }); world.add(ghost); ghost.visible = false; grid.visible = true;
  if (placementPoint) updateGhost(placementPoint, hand);
  dragging = true;
  setStatus('Block ready · drag sideways to extend, raise hand to stack');
  return true;
}
function finishHold(point) {
  if (!held) return;
  const removeZone = tray.children.find(x => x.userData.removeZone); const removePos = removeZone?.getWorldPosition(new THREE.Vector3());
  if (removePos && point && point.distanceTo(removePos) < .12 && held.userData.originalParent === placed) { held = null; clearPreviewBlocks(); ghost?.removeFromParent(); ghost = null; dragging = false; buildDrag = null; if (!desktopMode) grid.visible = false; return; }
  if (buildDrag?.valid && buildDrag.cells?.length) {
    selectedColor = held.userData.color;
    for (const [index, entry] of buildDrag.cells.entries()) {
      const block = index === 0 ? held : createBlock(held.userData.color);
      block.position.copy(cellWorld(entry.cell, entry.height));
      block.userData.cell = entry.cell;
      block.userData.height = entry.height;
      placed.add(block);
      occupancy.set(key(entry.cell), Math.max(occupancy.get(key(entry.cell)) || 0, entry.height + 1));
    }
  }
  else if (ghost?.visible && ghost.userData.valid) { const cell = ghost.userData.cell; const h = ghost.userData.height; selectedColor = held.userData.color; held.position.copy(cellWorld(cell, h)); held.userData.cell = cell; held.userData.height = h; placed.add(held); occupancy.set(key(cell), h + 1); }
  else if (held.userData.originalParent === placed) { held.position.copy(held.userData.originalPosition); placed.add(held); occupancy.set(key(held.userData.cell), (held.userData.height || 0) + 1); }
  else if (held.userData.originalParent === tray) tray.add(held);
  held = null; clearPreviewBlocks(); ghost?.removeFromParent(); ghost = null; dragging = false; buildDrag = null; if (!desktopMode) grid.visible = false;
}

function fingertip(hand) { return hand?.joints?.['index-finger-tip'] || null; }
function thumbtip(hand) { return hand?.joints?.['thumb-tip'] || null; }
function getPinch(hand, id) { const index = fingertip(hand), thumb = thumbtip(hand); if (!index || !thumb) return false; return index.getWorldPosition(new THREE.Vector3()).distanceTo(thumb.getWorldPosition(new THREE.Vector3())) < .028; }
function fingertipPoint(hand) { return fingertip(hand)?.getWorldPosition(new THREE.Vector3()) || null; }
// Use the palm only for translating a held block. The pointer itself follows
// the index finger so the wrist does not need to bend toward the tabletop.
function handAnchorPoint(hand) {
  const joints = ['wrist', 'index-finger-metacarpal', 'middle-finger-metacarpal'];
  const points = joints.map(name => hand?.joints?.[name]?.getWorldPosition(new THREE.Vector3())).filter(Boolean);
  if (!points.length) return null;
  const anchor = new THREE.Vector3();
  for (const point of points) anchor.add(point);
  return anchor.multiplyScalar(1 / points.length);
}
function beginPinchDrag(handIndex, hand, placement) {
  const anchor = handAnchorPoint(hand);
  if (!anchor || !placement) return;
  pinchDrag = { handIndex, startAnchor: anchor, startPlacement: placement.clone(), smoothedPlacement: placement.clone() };
  if (ghost?.visible && ghost.userData.valid && ghost.userData.cell) {
    buildDrag = { handIndex, startAnchor: anchor.clone(), anchorCell: { ...ghost.userData.cell }, cells: [], valid: true };
  }
}
function pinchPlacement(hand, fallback) {
  if (!pinchDrag) return fallback;
  const anchor = handAnchorPoint(hand);
  if (!anchor) return fallback;
  const target = pinchDrag.startPlacement.clone().add(anchor).sub(pinchDrag.startAnchor);
  pinchDrag.smoothedPlacement.lerp(target, .5);
  return pinchDrag.smoothedPlacement.clone();
}
function pointerPoint(hand) {
  const tip = fingertip(hand)?.getWorldPosition(new THREE.Vector3());
  const distal = hand?.joints?.['index-finger-phalanx-distal']?.getWorldPosition(new THREE.Vector3());
  const intermediate = hand?.joints?.['index-finger-phalanx-intermediate']?.getWorldPosition(new THREE.Vector3());
  const origin = distal || intermediate || tip;
  const direction = tip && origin ? tip.clone().sub(origin).normalize() : null;
  if (!origin || !direction || direction.lengthSq() < .01) return null;
  const smoothed = hand.userData.pointerDirection;
  if (smoothed) smoothed.lerp(direction, .4).normalize();
  else hand.userData.pointerDirection = direction.clone();
  const rayDirection = hand.userData.pointerDirection;
  if (Math.abs(rayDirection.y) < .08) return null;
  const distance = (table.position.y + .018 - origin.y) / rayDirection.y;
  if (distance < 0 || distance > 5) return null;
  return origin.add(rayDirection.multiplyScalar(distance));
}
function processHands() {
  for (const [i, hand] of handObjects.entries()) {
    if (hand.userData.handedness && hand.userData.handedness !== 'right') { pinchState.set(i, false); continue; }
    if (!hand.userData.handHighlightAdded) addHandHighlight(hand);
    const p = fingertipPoint(hand); if (!p) continue; const rawPlacement = pointerPoint(hand); const pinched = getPinch(hand, i); const was = pinchState.get(i) || false; const placement = pinched && !was && hand.userData.lastPointerPoint ? hand.userData.lastPointerPoint.clone() : rawPlacement; const wasSetupMode = setupMode;
    if (!pinched && rawPlacement) hand.userData.lastPointerPoint = rawPlacement.clone();
    if (setupMode && !tableState.aligned && pinched && !was) { alignTable(p); beginTableDrag(i, p, hand); }
    if (setupMode && tableState.aligned && pinched && !was) {
      const setupPoint = placement || p;
      const confirmHit = confirmButton.children.find(b => setupPoint.distanceTo(b.getWorldPosition(new THREE.Vector3())) < .18);
      if (confirmHit) adjust('confirm');
      else {
        const hit = setupButtons.children.find(b => setupPoint.distanceTo(b.getWorldPosition(new THREE.Vector3())) < (b.userData.action === 'confirm' ? .18 : .09));
        if (hit) adjust(hit.userData.action);
        else if (!tableDrag) beginTableDrag(i, p, hand);
      }
    }
    if (setupMode && tableDrag?.handIndex === i && pinched) updateTableDrag(hand, p);
    if (setupMode && tableDrag?.handIndex === i && !pinched && was) { tableDrag = null; placeConfirmButton(); setStatus('Table position set'); }
    if (!wasSetupMode && pinched && !was) {
      if (startHold(p, placement, hand)) beginPinchDrag(i, hand, placement);
    }
    if (!wasSetupMode && !pinched && was) {
      finishHold(pinchDrag?.handIndex === i ? pinchPlacement(hand, placement) : placement);
      pinchDrag = null;
    }
    if (!wasSetupMode && pinched && held) {
      const holdPlacement = pinchDrag?.handIndex === i ? pinchPlacement(hand, placement) : placement;
      if (holdPlacement) {
        if (buildDrag?.handIndex === i) updateBuildPreview(holdPlacement, hand);
        else updateGhost(holdPlacement, hand);
      }
    }
    if (!wasSetupMode && !held && placement) { const cell = localCell(placement); updateCursor(placement, cell, Boolean(cell), hand); }
    if (!wasSetupMode && !held && !placement) { placementCursor.visible = false; pointerBeam.visible = false; }
    pinchState.set(i, pinched);
  }
}

function desktopPoint(e) { const r = renderer.domElement.getBoundingClientRect(); const ndc = new THREE.Vector2((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1); const ray = new THREE.Raycaster(); ray.setFromCamera(ndc,camera); const plane = new THREE.Plane(new THREE.Vector3(0,1,0), -table.position.y); const out = new THREE.Vector3(); ray.ray.intersectPlane(plane,out); return out; }
renderer.domElement.addEventListener('pointerdown', e => { if (!desktopMode || setupMode) return; const p = desktopPoint(e); startHold(p); });
renderer.domElement.addEventListener('pointermove', e => { if (!desktopMode || !dragging) return; updateGhost(desktopPoint(e)); });
renderer.domElement.addEventListener('pointerup', e => { if (!desktopMode || !dragging) return; finishHold(desktopPoint(e)); });
document.addEventListener('keydown', e => { if (e.key === 'Delete' && hoverTarget) removeBlock(hoverTarget); });

ui.enter.addEventListener('click', async () => { if (!navigator.xr) { setStatus('WebXR is unavailable in this browser', 'bad'); return; } try { const supported = await navigator.xr.isSessionSupported('immersive-ar'); if (!supported) throw new Error('Immersive AR is not supported'); session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hand-tracking'], optionalFeatures: ['local-floor', 'dom-overlay'], domOverlay: { root: document.body } }); renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(session); desktopMode = false; setupMode = true; tableState.confirmed = false; tableState.locked = false; tableState.aligned = false; tableState.spawnedInFront = false; ui.hero.classList.add('hidden'); ui.desktop.classList.add('hidden'); setStatus('Right hand connected · point at the table and pinch'); updateHelp(); session.addEventListener('end', () => { session = null; pinchDrag = null; pointerBeam.visible = false; tableState.spawnedInFront = false; tableState.aligned = false; tableState.confirmed = false; tableState.locked = false; setupMode = true; ui.hero.classList.remove('hidden'); ui.help.classList.add('hidden'); ui.status.classList.add('hidden'); }); } catch (e) { setStatus(`Could not start Mixed Reality: ${e.message}`, 'bad'); } });
ui.preview.addEventListener('click', () => { desktopMode = true; setupMode = false; tableState.aligned = true; tableState.confirmed = true; tableState.y = .35; rebuildTable(); ui.hero.classList.add('hidden'); ui.desktop.classList.remove('hidden'); setStatus('Desktop preview · table ready'); updateHelp(); });
document.querySelectorAll('[data-action]').forEach(b => b.addEventListener('click', () => adjust(b.dataset.action)));
ui.confirm.addEventListener('click', () => adjust('confirm'));

rebuildTable(); updateHelp();
window.addEventListener('resize', () => { camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth,innerHeight); });
function spawnTableInFront() {
  const xrCamera = renderer.xr.getCamera(camera);
  const position = xrCamera.getWorldPosition(new THREE.Vector3());
  const direction = xrCamera.getWorldDirection(new THREE.Vector3());
  direction.y = 0;
  if (direction.lengthSq() < .001) direction.set(0, 0, -1);
  direction.normalize();
  const target = position.add(direction.multiplyScalar(.8));
  tableState.x = target.x; tableState.z = target.z; tableState.y = position.y - .72; tableState.aligned = true; tableState.spawnedInFront = true;
  rebuildTable(); updateHelp();
}
function animate() { processHands(); renderer.render(scene,camera); if (session && !tableState.spawnedInFront) spawnTableInFront(); }
renderer.setAnimationLoop(animate);
for (let i=0;i<2;i++) { const h = renderer.xr.getHand(i); h.addEventListener('connected', event => { h.userData.handedness = event.data?.handedness || ''; }); h.addEventListener('disconnected', () => { h.userData.handedness = ''; }); handObjects.push(h); scene.add(h); }
for (const hand of handObjects) addHandHighlight(hand);
