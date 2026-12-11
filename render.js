// Three.js view: top-down orthographic camera, flat tiles, a text label on every object.
import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CONFIG } from './config.js';

export function createView(container, onCellTap) {
  const n = CONFIG.gridSize;
  const half = (n - 1) / 2;
  const span = n + 1; // grid plus half a cell margin each side

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(CONFIG.colors.background);
  container.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'labels';
  container.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  const tiles = new THREE.Group();
  const labels = new THREE.Group(); // labels are direct children so removal cleans up their DOM nodes
  scene.add(tiles, labels);

  const tileGeo = new THREE.PlaneGeometry(CONFIG.tileSize, CONFIG.tileSize);
  const playerGeo = new THREE.CircleGeometry(0.15, 32);
  const matCache = new Map();
  const mat = (color) => {
    if (!matCache.has(color)) matCache.set(color, new THREE.MeshBasicMaterial({ color }));
    return matCache.get(color);
  };

  const toWorld = (x, y) => [x - half, half - y];

  function addLabel(text, wx, wy, cls) {
    const el = document.createElement('div');
    el.className = 'label ' + (cls || '');
    el.textContent = text;
    const obj = new CSS2DObject(el);
    obj.position.set(wx, wy, 1);
    labels.add(obj);
  }

  let last = null;

  function draw(vm) {
    last = vm;
    tiles.clear();
    labels.clear();

    for (const c of vm.cells) {
      const [wx, wy] = toWorld(c.x, c.y);
      const m = new THREE.Mesh(tileGeo, mat(c.color));
      m.position.set(wx, wy, 0);
      tiles.add(m);
      if (c.label) addLabel(c.label, wx, wy + 0.1, c.labelClass);
    }

    for (const ln of vm.lines || []) {
      const [ax, ay] = toWorld(ln.from[0], ln.from[1]);
      const [bx, by] = toWorld(ln.to[0], ln.to[1]);
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ax, ay, 0.5), new THREE.Vector3(bx, by, 0.5)]);
      const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: ln.color, dashSize: 0.15, gapSize: 0.1 }));
      line.computeLineDistances();
      tiles.add(line);
      // label sits just outside the shortcut tile, along the line, so it doesn't cover other tiles' labels
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const t = 0.5 / len;
      addLabel(ln.label, ax + (bx - ax) * t, ay + (by - ay) * t, 'line-label');
    }

    if (vm.player) {
      const [wx, wy] = toWorld(vm.player.x, vm.player.y);
      const p = new THREE.Mesh(playerGeo, mat(CONFIG.colors.player));
      p.position.set(wx, wy - 0.27, 0.8);
      tiles.add(p);
      addLabel('You', wx, wy - 0.27, 'player-label');
    }
    render();
  }

  function render() {
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    labelRenderer.setSize(w, h);
    const aspect = w / h;
    const vh = aspect >= 1 ? span : span / aspect;
    const vw = vh * aspect;
    camera.left = -vw / 2; camera.right = vw / 2;
    camera.top = vh / 2; camera.bottom = -vh / 2;
    camera.updateProjectionMatrix();
    const cellPx = Math.min(w, h) / span;
    const fs = Math.max(CONFIG.labelFontMin, Math.min(CONFIG.labelFontMax, cellPx * CONFIG.labelFontScale));
    container.style.setProperty('--label-size', fs + 'px');
    container.style.setProperty('--cell-px', cellPx * CONFIG.tileSize + 'px');
    if (last) draw(last); else render();
  }

  new ResizeObserver(resize).observe(container);
  resize();

  // Tap / click -> grid cell
  labelRenderer.domElement.addEventListener('pointerup', (ev) => {
    const rect = labelRenderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector3(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      0,
    ).unproject(camera);
    const x = Math.round(ndc.x + half);
    const y = Math.round(half - ndc.y);
    if (x >= 0 && y >= 0 && x < n && y < n) onCellTap(x, y);
  });

  return { draw };
}
