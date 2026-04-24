import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// ── Scene setup ──
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf5f0e8);
scene.fog = new THREE.FogExp2(0xf5f0e8, 0.012);

const link = document.createElement('link');
link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap';
link.rel = 'stylesheet';
document.head.appendChild(link);

// ── Pomodoro State ──
const MODES = {
  focus: { label: 'Focus', durations: [15, 20, 25, 30, 45, 50, 60], default: 25 },
  short: { label: 'Short Break', durations: [3, 5, 10], default: 5 },
  long: { label: 'Long Break', durations: [10, 15, 20, 30], default: 15 }
};

let currentMode = 'focus';
let selectedDuration = MODES.focus.default * 60; // seconds
let timeRemaining = selectedDuration;
let timerRunning = false;
let timerStarted = false; // has user pressed start at least once this session
let lastTimestamp = 0;
let sessionCount = 0;

// Leaf shedding state
let initialLeafCount = 0;
let leafVisibleCount = 0;
let leafShedOrder = []; // indices sorted for shedding

// ── UI ──
const ui = document.createElement('div');
ui.id = 'pomo-ui';
ui.innerHTML = `
  <div class="pomo-panel">
    <div class="pomo-modes">
      <button class="mode-btn active" data-mode="focus">Focus</button>
      <button class="mode-btn" data-mode="short">Short Break</button>
      <button class="mode-btn" data-mode="long">Long Break</button>
    </div>
    <div class="pomo-duration-row">
      <label class="pomo-label">Duration</label>
      <div class="pomo-duration-select">
        ${MODES.focus.durations.map(d =>
          `<button class="dur-btn${d === MODES.focus.default ? ' active' : ''}" data-dur="${d}">${d}m</button>`
        ).join('')}
      </div>
    </div>
    <div class="pomo-timer">25:00</div>
    <div class="pomo-progress-wrap">
      <div class="pomo-progress-bar"></div>
    </div>
    <div class="pomo-controls">
      <button class="ctrl-btn" id="startBtn">Start</button>
      <button class="ctrl-btn secondary" id="pauseBtn" disabled>Pause</button>
      <button class="ctrl-btn secondary" id="resetBtn">Reset</button>
    </div>
    <div class="pomo-session-count">Session <span id="sessionNum">0</span></div>
  </div>
`;
document.body.appendChild(ui);

// Styles
const style = document.createElement('style');
style.textContent = `
  #pomo-ui {
    position: fixed; top: 20px; left: 50%; transform: translateX(-50%);
    z-index: 100; font-family: 'Inter', sans-serif;
    pointer-events: none;
  }
  .pomo-panel {
    pointer-events: auto;
    background: rgba(255,255,255,0.72);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border: 1px solid rgba(0,0,0,0.08);
    border-radius: 16px;
    padding: 18px 24px 16px;
    min-width: 310px;
    display: flex; flex-direction: column; align-items: center; gap: 12px;
  }
  .pomo-modes {
    display: flex; gap: 4px; width: 100%;
    background: rgba(0,0,0,0.04); border-radius: 10px; padding: 3px;
  }
  .mode-btn {
    flex: 1; padding: 7px 0; border: none; background: transparent;
    font-family: 'Inter', sans-serif; font-size: 11.5px; font-weight: 500;
    color: rgba(0,0,0,0.45); cursor: pointer; border-radius: 8px;
    transition: all 0.2s; letter-spacing: 0.01em;
  }
  .mode-btn.active {
    background: #fff; color: #b85a71;
    box-shadow: 0 1px 4px rgba(0,0,0,0.06);
  }
  .mode-btn:hover:not(.active) { color: rgba(0,0,0,0.65); }
  .pomo-duration-row {
    display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%;
  }
  .pomo-label {
    font-size: 10px; font-weight: 500; text-transform: uppercase;
    letter-spacing: 0.08em; color: rgba(0,0,0,0.32);
  }
  .pomo-duration-select {
    display: flex; gap: 4px; flex-wrap: wrap; justify-content: center;
  }
  .dur-btn {
    padding: 5px 10px; border: 1px solid rgba(0,0,0,0.08); background: transparent;
    font-family: 'Inter', sans-serif; font-size: 11px; font-weight: 500;
    color: rgba(0,0,0,0.4); cursor: pointer; border-radius: 6px;
    transition: all 0.2s;
  }
  .dur-btn.active {
    background: #b85a71; color: #fff; border-color: #b85a71;
  }
  .dur-btn:hover:not(.active) { border-color: rgba(0,0,0,0.2); color: rgba(0,0,0,0.6); }
  .pomo-timer {
    font-size: 48px; font-weight: 300; letter-spacing: -0.02em;
    color: #1a1a1a; line-height: 1; font-variant-numeric: tabular-nums;
    padding: 4px 0;
  }
  .pomo-progress-wrap {
    width: 100%; height: 3px; background: rgba(0,0,0,0.06);
    border-radius: 2px; overflow: hidden;
  }
  .pomo-progress-bar {
    height: 100%; width: 100%; background: linear-gradient(90deg, #e8909c, #d4687a);
    border-radius: 2px; transition: width 0.3s ease;
  }
  .pomo-controls {
    display: flex; gap: 8px; width: 100%;
  }
  .ctrl-btn {
    flex: 1; padding: 9px 0; border: none;
    font-family: 'Inter', sans-serif; font-size: 12px; font-weight: 600;
    cursor: pointer; border-radius: 8px; transition: all 0.2s;
    letter-spacing: 0.02em;
  }
  .ctrl-btn:not(.secondary) {
    background: #b85a71; color: #fff;
  }
  .ctrl-btn:not(.secondary):hover { background: #a34d63; }
  .ctrl-btn.secondary {
    background: rgba(0,0,0,0.05); color: rgba(0,0,0,0.5);
    border: 1px solid rgba(0,0,0,0.06);
  }
  .ctrl-btn.secondary:hover:not(:disabled) { background: rgba(0,0,0,0.08); color: rgba(0,0,0,0.7); }
  .ctrl-btn:disabled { opacity: 0.35; cursor: default; }
  .pomo-session-count {
    font-size: 10.5px; font-weight: 500; color: rgba(0,0,0,0.28);
    letter-spacing: 0.04em;
  }
  #sessionNum { color: #b85a71; font-weight: 600; }
`;
document.head.appendChild(style);

// UI references
const timerDisplay = ui.querySelector('.pomo-timer');
const progressBar = ui.querySelector('.pomo-progress-bar');
const startBtn = ui.querySelector('#startBtn');
const pauseBtn = ui.querySelector('#pauseBtn');
const resetBtn = ui.querySelector('#resetBtn');
const sessionNumEl = ui.querySelector('#sessionNum');
const modeButtons = ui.querySelectorAll('.mode-btn');
const durContainer = ui.querySelector('.pomo-duration-select');

function updateTimerDisplay() {
  const m = Math.floor(timeRemaining / 60);
  const s = Math.floor(timeRemaining % 60);
  timerDisplay.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  const progress = selectedDuration > 0 ? timeRemaining / selectedDuration : 1;
  progressBar.style.width = `${progress * 100}%`;
}

function renderDurationButtons(mode) {
  const durations = MODES[mode].durations;
  const defaultDur = MODES[mode].default;
  durContainer.innerHTML = durations.map(d =>
    `<button class="dur-btn${d === defaultDur ? ' active' : ''}" data-dur="${d}">${d}m</button>`
  ).join('');
  selectedDuration = defaultDur * 60;
  timeRemaining = selectedDuration;
  attachDurListeners();
  updateTimerDisplay();
}

function attachDurListeners() {
  durContainer.querySelectorAll('.dur-btn').forEach(b => {
    b.addEventListener('click', () => {
      if (timerRunning) return;
      durContainer.querySelectorAll('.dur-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      selectedDuration = parseInt(b.dataset.dur) * 60;
      timeRemaining = selectedDuration;
      timerStarted = false;
      updateTimerDisplay();
      regrowTree();
    });
  });
}
attachDurListeners();

modeButtons.forEach(b => {
  b.addEventListener('click', () => {
    if (timerRunning) return;
    modeButtons.forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    currentMode = b.dataset.mode;
    timerStarted = false;
    renderDurationButtons(currentMode);
    regrowTree();
  });
});

startBtn.addEventListener('click', () => {
  if (timerRunning) return;
  timerRunning = true;
  timerStarted = true;
  lastTimestamp = performance.now();
  startBtn.disabled = true;
  pauseBtn.disabled = false;
  pauseBtn.textContent = 'Pause';

  // Initialize shedding
  if (leafVisibleCount === initialLeafCount) {
    buildShedOrder();
  }
});

pauseBtn.addEventListener('click', () => {
  if (!timerStarted) return;
  timerRunning = !timerRunning;
  if (timerRunning) {
    lastTimestamp = performance.now();
    pauseBtn.textContent = 'Pause';
    startBtn.disabled = true;
  } else {
    pauseBtn.textContent = 'Resume';
    startBtn.disabled = false;
    startBtn.textContent = 'Start';
    // Actually keep start disabled while paused, resume via pause btn
    startBtn.disabled = true;
  }
});

resetBtn.addEventListener('click', () => {
  timerRunning = false;
  timerStarted = false;
  timeRemaining = selectedDuration;
  startBtn.disabled = false;
  startBtn.textContent = 'Start';
  pauseBtn.disabled = true;
  pauseBtn.textContent = 'Pause';
  updateTimerDisplay();
  regrowTree();
});

function onTimerComplete() {
  timerRunning = false;
  timerStarted = false;
  if (currentMode === 'focus') sessionCount++;
  sessionNumEl.textContent = sessionCount;
  startBtn.disabled = false;
  startBtn.textContent = 'Start';
  pauseBtn.disabled = true;
  pauseBtn.textContent = 'Pause';
}

// ── MUTE BUTTON ──
let audioMuted = false;
const muteBtn = document.createElement('button');
const svgSoundOn = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
const svgSoundOff = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
muteBtn.innerHTML = svgSoundOn;
muteBtn.style.cssText = `
  position: fixed; bottom: 20px; right: 20px;
  z-index: 100; width: 36px; height: 36px;
  font-size: 16px; line-height: 1;
  background: rgba(255,255,255,0.72); color: #1a1a1a;
  border: 1px solid rgba(0,0,0,0.08); border-radius: 50%;
  cursor: pointer; backdrop-filter: blur(12px); transition: all 0.2s ease;
  display: flex; align-items: center; justify-content: center;
  padding: 0; box-sizing: border-box; font-family: 'Inter', sans-serif;
`;
muteBtn.addEventListener('mouseenter', () => { muteBtn.style.background = 'rgba(255,255,255,0.9)'; });
muteBtn.addEventListener('mouseleave', () => { muteBtn.style.background = 'rgba(255,255,255,0.72)'; });
muteBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  audioMuted = !audioMuted;
  if (audioCtx) {
    if (audioMuted) { audioCtx.suspend(); muteBtn.innerHTML = svgSoundOff; }
    else { audioCtx.resume(); muteBtn.innerHTML = svgSoundOn; }
  }
});
document.body.appendChild(muteBtn);

// ── AMBIENT SOUND ──
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function createWindNoise() {
  const bufferSize = audioCtx.sampleRate * 4;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer; noise.loop = true;
  const bandpass = audioCtx.createBiquadFilter();
  bandpass.type = 'bandpass'; bandpass.frequency.value = 350; bandpass.Q.value = 0.4;
  const lowpass = audioCtx.createBiquadFilter();
  lowpass.type = 'lowpass'; lowpass.frequency.value = 600; lowpass.Q.value = 0.5;
  const windGain = audioCtx.createGain(); windGain.gain.value = 0.12;
  noise.connect(bandpass); bandpass.connect(lowpass); lowpass.connect(windGain); windGain.connect(audioCtx.destination);
  noise.start();
  function modulateWind() {
    const now = audioCtx.currentTime; const cycle = 6 + Math.random() * 4;
    windGain.gain.setValueAtTime(windGain.gain.value, now);
    windGain.gain.linearRampToValueAtTime(0.10 + Math.random() * 0.06, now + cycle * 0.4);
    windGain.gain.linearRampToValueAtTime(0.04 + Math.random() * 0.03, now + cycle);
    setTimeout(modulateWind, cycle * 1000);
  }
  modulateWind();
  function modulateFreq() {
    const now = audioCtx.currentTime; const cycle = 5 + Math.random() * 5;
    bandpass.frequency.setValueAtTime(bandpass.frequency.value, now);
    bandpass.frequency.linearRampToValueAtTime(250 + Math.random() * 250, now + cycle);
    setTimeout(modulateFreq, cycle * 1000);
  }
  modulateFreq();
}

function createTonePad() {
  [174.61, 220, 261.63, 329.63].forEach(freq => {
    const osc = audioCtx.createOscillator(); osc.type = 'sine'; osc.frequency.value = freq;
    const g = audioCtx.createGain(); g.gain.value = 0;
    osc.connect(g); g.connect(audioCtx.destination); osc.start();
    function pulse() {
      const now = audioCtx.currentTime; const d = Math.random() * 3;
      const a = 2 + Math.random() * 3, h = 1 + Math.random() * 2, r = 2 + Math.random() * 3;
      const v = 0.012 + Math.random() * 0.008;
      g.gain.setValueAtTime(0, now + d);
      g.gain.linearRampToValueAtTime(v, now + d + a);
      g.gain.setValueAtTime(v, now + d + a + h);
      g.gain.linearRampToValueAtTime(0, now + d + a + h + r);
      setTimeout(pulse, (d + a + h + r) * 1000);
    }
    pulse();
  });
}

let audioStarted = false;
function startAudio() {
  if (audioStarted) return; audioStarted = true;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  createWindNoise(); createTonePad();
}
document.addEventListener('click', startAudio, { once: false });
document.addEventListener('keydown', startAudio, { once: false });

// ── Camera & Renderer ──
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 8, 25);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.05;
controls.target.set(0, 8, 0);
controls.autoRotate = true; controls.autoRotateSpeed = -0.5;
controls.update();

// ── Mouse Interaction ──
const mouse = new THREE.Vector2(9999, 9999);
const raycaster = new THREE.Raycaster();
const mouseWorld = new THREE.Vector3(9999, 9999, 9999);
const mouseRadius = 3.5, mouseStrength = 0.12;
let mouseActive = false;

window.addEventListener('mouseenter', () => { mouseActive = true; });
window.addEventListener('mousemove', (e) => {
  mouseActive = true;
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  const planeNormal = camera.getWorldDirection(new THREE.Vector3()).negate();
  const dynPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, new THREE.Vector3(0, 8, 0));
  raycaster.ray.intersectPlane(dynPlane, mouseWorld);
});
window.addEventListener('mouseleave', () => { mouseActive = false; mouseWorld.set(9999, 9999, 9999); });

// ── Flat circle texture ──
function createFlatCircleTexture(size) {
  const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = 'white'; ctx.fill();
  return new THREE.CanvasTexture(canvas);
}
const flatCircle = createFlatCircleTexture(64);

// ── Cherry Blossom Palette (fixed pink) ──
const leafPalette = [0xf8bbd0, 0xf48fb1, 0xf06292, 0xec407a, 0xfce4ec, 0xe91e63, 0xf8bbd0, 0xffc1e3].map(c => new THREE.Color(c));

// ── Build Trunk & Branches ──
const trunkPositions = [], trunkColors = [], trunkSizes = [];
const branchTips = [];

function addBranch(startX, startY, startZ, angle, pitch, length, radius, depth) {
  const segments = Math.floor(length * 8);
  const brown = new THREE.Color(0x5c3a1e);
  const darkBrown = new THREE.Color(0x3b2410);
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const currentRadius = radius * (1 - t * 0.7);
    const particlesInRing = Math.max(3, Math.floor(currentRadius * 20));
    const x = startX + Math.sin(angle) * Math.cos(pitch) * length * t;
    const y = startY + Math.sin(pitch) * length * t;
    const z = startZ + Math.cos(angle) * Math.cos(pitch) * length * t;
    for (let j = 0; j < particlesInRing; j++) {
      const theta = (j / particlesInRing) * Math.PI * 2 + Math.random() * 0.5;
      const r = currentRadius * (0.7 + Math.random() * 0.3);
      trunkPositions.push(x + Math.cos(theta) * r, y + (Math.random() - 0.5) * 0.15, z + Math.sin(theta) * r);
      const color = brown.clone().lerp(darkBrown, Math.random());
      trunkColors.push(color.r, color.g, color.b);
      trunkSizes.push(2.5 + Math.random() * 1.5);
    }
    if (depth < 4 && t > 0.3 && Math.random() < 0.04 && length > 0.8) {
      addBranch(x, y, z, angle + (Math.random() - 0.5) * 2.5, pitch + (Math.random() * 0.5 - 0.1),
        length * (0.4 + Math.random() * 0.3), currentRadius * 0.6, depth + 1);
    }
  }
  return {
    x: startX + Math.sin(angle) * Math.cos(pitch) * length,
    y: startY + Math.sin(pitch) * length,
    z: startZ + Math.cos(angle) * Math.cos(pitch) * length
  };
}

addBranch(0, 0, 0, 0, Math.PI * 0.47, 10, 0.9, 0);
for (let i = 0; i < 7; i++) {
  const startH = 4 + Math.random() * 5;
  const ang = (i / 7) * Math.PI * 2 + Math.random() * 0.4;
  const pit = Math.PI * (0.15 + Math.random() * 0.25);
  const len = 4 + Math.random() * 4;
  const tip = addBranch(Math.sin(ang) * 0.3, startH, Math.cos(ang) * 0.3, ang, pit, len, 0.35 + Math.random() * 0.2, 1);
  branchTips.push(tip);
  for (let j = 0; j < 2 + Math.floor(Math.random() * 3); j++) {
    const tt = 0.3 + Math.random() * 0.6;
    const sx = Math.sin(ang) * 0.3 + Math.sin(ang) * Math.cos(pit) * len * tt;
    const sy = startH + Math.sin(pit) * len * tt;
    const sz = Math.cos(ang) * 0.3 + Math.cos(ang) * Math.cos(pit) * len * tt;
    const subTip = addBranch(sx, sy, sz, ang + (Math.random() - 0.5) * 1.8, Math.PI * (0.1 + Math.random() * 0.3),
      2 + Math.random() * 3, 0.15 + Math.random() * 0.1, 2);
    branchTips.push(subTip);
  }
}

const trunkGeometry = new THREE.BufferGeometry();
trunkGeometry.setAttribute('position', new THREE.Float32BufferAttribute(trunkPositions, 3));
trunkGeometry.setAttribute('color', new THREE.Float32BufferAttribute(trunkColors, 3));
trunkGeometry.setAttribute('size', new THREE.Float32BufferAttribute(trunkSizes, 1));

const trunkMaterial = new THREE.PointsMaterial({
  map: flatCircle, size: 0.1, sizeAttenuation: true, vertexColors: true,
  transparent: true, alphaTest: 0.5, opacity: 1.0, depthWrite: true, blending: THREE.NormalBlending
});
const trunkParticles = new THREE.Points(trunkGeometry, trunkMaterial);
trunkParticles.name = 'trunkParticles'; trunkParticles.renderOrder = 0;
scene.add(trunkParticles);

// ── Leaf Canopy ──
const leafPositions = [], leafColors = [], leafSizes = [], leafOriginalY = [];
const LEAF_COUNT = 15000;

function addLeafCluster(cx, cy, cz, radius, count) {
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = radius * Math.pow(Math.random(), 0.5);
    const x = cx + r * Math.sin(phi) * Math.cos(theta);
    const y = cy + r * Math.sin(phi) * Math.sin(theta) * 0.7;
    const z = cz + r * Math.cos(phi);
    if (y < 3) continue;
    leafPositions.push(x, y, z);
    const color = leafPalette[Math.floor(Math.random() * leafPalette.length)].clone();
    const distFromCenter = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2);
    if (distFromCenter < radius * 0.4) color.multiplyScalar(0.75);
    leafColors.push(color.r, color.g, color.b);
    leafSizes.push(1.5 + Math.random() * 7);
    leafOriginalY.push(y);
  }
}

branchTips.forEach(tip => addLeafCluster(tip.x, tip.y, tip.z, 2.5 + Math.random() * 1.5, 400));
addLeafCluster(0, 12, 0, 8, LEAF_COUNT - branchTips.length * 400);

// Save original positions for regrow
const leafOriginalPositions = new Float32Array(leafPositions);
const leafOriginalColors = new Float32Array(leafColors);
const leafOriginalSizes = new Float32Array(leafSizes);
const leafOriginalYBackup = leafOriginalY.slice();

initialLeafCount = leafPositions.length / 3;
leafVisibleCount = initialLeafCount;

const leafGeometry = new THREE.BufferGeometry();
leafGeometry.setAttribute('position', new THREE.Float32BufferAttribute(leafPositions, 3));
leafGeometry.setAttribute('color', new THREE.Float32BufferAttribute(leafColors, 3));
leafGeometry.setAttribute('size', new THREE.Float32BufferAttribute(leafSizes, 1));
// drawRange controls how many leaves are visible
leafGeometry.setDrawRange(0, initialLeafCount);

const leafMaterial = new THREE.PointsMaterial({
  map: flatCircle, size: 0.45, sizeAttenuation: true, vertexColors: true,
  transparent: true, alphaTest: 0.3, opacity: 0.3, depthWrite: false, blending: THREE.NormalBlending
});
const leafParticlesMesh = new THREE.Points(leafGeometry, leafMaterial);
leafParticlesMesh.name = 'leafParticles'; leafParticlesMesh.renderOrder = 1;
scene.add(leafParticlesMesh);

// ── Falling Leaves ──
const fallingCount = 200;
const fallingPositions = new Float32Array(fallingCount * 3);
const fallingColors = new Float32Array(fallingCount * 3);
const fallingSpeeds = [], fallingSwayPhase = [];

for (let i = 0; i < fallingCount; i++) {
  fallingPositions[i * 3] = (Math.random() - 0.5) * 20;
  fallingPositions[i * 3 + 1] = 5 + Math.random() * 18;
  fallingPositions[i * 3 + 2] = (Math.random() - 0.5) * 20;
  const color = leafPalette[Math.floor(Math.random() * leafPalette.length)];
  fallingColors[i * 3] = color.r; fallingColors[i * 3 + 1] = color.g; fallingColors[i * 3 + 2] = color.b;
  fallingSpeeds.push(0.3 + Math.random() * 0.7);
  fallingSwayPhase.push(Math.random() * Math.PI * 2);
}

const fallingGeometry = new THREE.BufferGeometry();
fallingGeometry.setAttribute('position', new THREE.Float32BufferAttribute(fallingPositions, 3));
fallingGeometry.setAttribute('color', new THREE.Float32BufferAttribute(fallingColors, 3));
const fallingMaterial = new THREE.PointsMaterial({
  map: flatCircle, size: 0.35, sizeAttenuation: true, vertexColors: true,
  transparent: true, alphaTest: 0.3, opacity: 0.45, depthWrite: false, blending: THREE.NormalBlending
});
const fallingLeaves = new THREE.Points(fallingGeometry, fallingMaterial);
fallingLeaves.name = 'fallingLeaves'; fallingLeaves.renderOrder = 2;
scene.add(fallingLeaves);

// ── Ground Particles ──
const groundCount = 5000;
const groundPositions = new Float32Array(groundCount * 3);
const groundColors = new Float32Array(groundCount * 3);
for (let i = 0; i < groundCount; i++) {
  const angle = Math.random() * Math.PI * 2;
  const r = Math.random() * 18;
  groundPositions[i * 3] = Math.cos(angle) * r;
  groundPositions[i * 3 + 1] = (Math.random() - 0.5) * 0.15;
  groundPositions[i * 3 + 2] = Math.sin(angle) * r;
  const base = 0.15 + Math.random() * 0.15;
  const green = 0.25 + Math.random() * 0.2;
  groundColors[i * 3] = base * 0.7; groundColors[i * 3 + 1] = green; groundColors[i * 3 + 2] = base * 0.3;
}
const groundGeometry = new THREE.BufferGeometry();
groundGeometry.setAttribute('position', new THREE.Float32BufferAttribute(groundPositions, 3));
groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(groundColors, 3));
const groundMaterial = new THREE.PointsMaterial({
  size: 0.08, sizeAttenuation: true, vertexColors: true, transparent: true,
  alphaTest: 0.5, opacity: 1.0, map: flatCircle, depthWrite: true, blending: THREE.NormalBlending
});
const groundParticlesMesh = new THREE.Points(groundGeometry, groundMaterial);
groundParticlesMesh.name = 'groundParticles'; groundParticlesMesh.renderOrder = -1;
scene.add(groundParticlesMesh);

// ── Lighting ──
const ambientLight = new THREE.AmbientLight(0xfff5e6, 0.8);
ambientLight.name = 'ambientLight';
scene.add(ambientLight);

// ── Leaf Shedding Logic ──
// We reorder the leaf buffer so outer/top leaves come last (shed first).
// During focus timer, we reduce drawRange count to hide leaves progressively.

function buildShedOrder() {
  // Compute distance of each leaf from tree center — outer leaves shed first
  const n = initialLeafCount;
  const posArr = leafGeometry.attributes.position.array;
  const indices = [];
  for (let i = 0; i < n; i++) {
    const x = posArr[i * 3], y = posArr[i * 3 + 1], z = posArr[i * 3 + 2];
    // Distance from trunk center axis (xz) weighted with height
    const dist = Math.sqrt(x * x + z * z) + (y - 6) * 0.3 + Math.random() * 2;
    indices.push({ idx: i, dist });
  }
  // Sort: closest to center first (keep longest), farthest last (shed first)
  indices.sort((a, b) => a.dist - b.dist);

  // Reorder all leaf buffers according to this sort
  const posOld = new Float32Array(posArr);
  const colArr = leafGeometry.attributes.color.array;
  const colOld = new Float32Array(colArr);
  const sizArr = leafGeometry.attributes.size.array;
  const sizOld = new Float32Array(sizArr);
  const origYOld = leafOriginalY.slice();
  const origPosOld = new Float32Array(leafOriginalPositions);
  const origColOld = new Float32Array(leafOriginalColors);
  const origSizOld = new Float32Array(leafOriginalSizes);
  const origYBackupOld = leafOriginalYBackup.slice();

  for (let i = 0; i < n; i++) {
    const src = indices[i].idx;
    posArr[i * 3] = posOld[src * 3];
    posArr[i * 3 + 1] = posOld[src * 3 + 1];
    posArr[i * 3 + 2] = posOld[src * 3 + 2];
    colArr[i * 3] = colOld[src * 3];
    colArr[i * 3 + 1] = colOld[src * 3 + 1];
    colArr[i * 3 + 2] = colOld[src * 3 + 2];
    sizArr[i] = sizOld[src];
    leafOriginalY[i] = origYOld[src];
    leafOriginalPositions[i * 3] = origPosOld[src * 3];
    leafOriginalPositions[i * 3 + 1] = origPosOld[src * 3 + 1];
    leafOriginalPositions[i * 3 + 2] = origPosOld[src * 3 + 2];
    leafOriginalColors[i * 3] = origColOld[src * 3];
    leafOriginalColors[i * 3 + 1] = origColOld[src * 3 + 1];
    leafOriginalColors[i * 3 + 2] = origColOld[src * 3 + 2];
    leafOriginalSizes[i] = origSizOld[src];
    leafOriginalYBackup[i] = origYBackupOld[src];
  }

  leafGeometry.attributes.position.needsUpdate = true;
  leafGeometry.attributes.color.needsUpdate = true;
  leafGeometry.attributes.size.needsUpdate = true;

  leafVisibleCount = n;
}

// Regrow: restore all leaves to original positions
let regrowAnimating = false;
let regrowStartTime = 0;
const regrowDuration = 1.8;
let regrowStartPositions = null;
let regrowStartSizes = null;

function regrowTree() {
  // Snap visible count back to full
  leafVisibleCount = initialLeafCount;
  leafGeometry.setDrawRange(0, initialLeafCount);

  // Start a smooth regrow animation
  const posArr = leafGeometry.attributes.position.array;
  const sizArr = leafGeometry.attributes.size.array;
  regrowStartPositions = new Float32Array(posArr);
  regrowStartSizes = new Float32Array(sizArr);
  regrowStartTime = clock.getElapsedTime();
  regrowAnimating = true;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

// ── Animation ──
const clock = new THREE.Clock();

function animate() {
  const time = clock.getElapsedTime();

  // ── Timer tick ──
  if (timerRunning && timeRemaining > 0) {
    const now = performance.now();
    const dt = (now - lastTimestamp) / 1000;
    lastTimestamp = now;
    timeRemaining = Math.max(0, timeRemaining - dt);
    updateTimerDisplay();

    // Update leaf shedding based on progress
    const progress = 1 - (timeRemaining / selectedDuration); // 0 → 1
    const targetVisible = Math.max(0, Math.floor(initialLeafCount * (1 - progress)));
    if (targetVisible < leafVisibleCount) {
      leafVisibleCount = targetVisible;
      leafGeometry.setDrawRange(0, leafVisibleCount);
    }

    // Increase falling speed as timer progresses
    fallingMaterial.opacity = 0.45 + progress * 0.3;

    if (timeRemaining <= 0) {
      onTimerComplete();
    }
  }

  // ── Regrow animation ──
  if (regrowAnimating) {
    const elapsed = time - regrowStartTime;
    const rawT = Math.min(elapsed / regrowDuration, 1.0);
    const t = easeOutCubic(rawT);

    const posArr = leafGeometry.attributes.position.array;
    const sizArr = leafGeometry.attributes.size.array;
    for (let i = 0; i < initialLeafCount; i++) {
      posArr[i * 3] = regrowStartPositions[i * 3] + (leafOriginalPositions[i * 3] - regrowStartPositions[i * 3]) * t;
      posArr[i * 3 + 1] = regrowStartPositions[i * 3 + 1] + (leafOriginalPositions[i * 3 + 1] - regrowStartPositions[i * 3 + 1]) * t;
      posArr[i * 3 + 2] = regrowStartPositions[i * 3 + 2] + (leafOriginalPositions[i * 3 + 2] - regrowStartPositions[i * 3 + 2]) * t;
      sizArr[i] = regrowStartSizes[i] + (leafOriginalSizes[i] - regrowStartSizes[i]) * t;
      leafOriginalY[i] = leafOriginalYBackup[i];
    }
    leafGeometry.attributes.position.needsUpdate = true;
    leafGeometry.attributes.size.needsUpdate = true;

    if (rawT >= 1.0) regrowAnimating = false;
  }

  // ── Sway canopy leaves + mouse repulsion ──
  const leafPos = leafGeometry.attributes.position.array;
  const mxW = mouseWorld.x, myW = mouseWorld.y, mzW = mouseWorld.z;
  const mRadSq = mouseRadius * mouseRadius;
  const visCount = leafVisibleCount;
  for (let i = 0; i < visCount; i++) {
    const origY = leafOriginalY[i];
    if (origY === undefined) continue;
    leafPos[i * 3] += Math.sin(time * 0.8 + i * 0.01) * 0.001;
    leafPos[i * 3 + 1] = origY + Math.sin(time * 1.2 + i * 0.05) * 0.03;
    if (mouseActive) {
      const dx = leafPos[i * 3] - mxW, dy = leafPos[i * 3 + 1] - myW, dz = leafPos[i * 3 + 2] - mzW;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < mRadSq && distSq > 0.001) {
        const dist = Math.sqrt(distSq);
        const force = (1 - dist / mouseRadius) * mouseStrength;
        leafPos[i * 3] += (dx / dist) * force;
        leafPos[i * 3 + 1] += (dy / dist) * force;
        leafPos[i * 3 + 2] += (dz / dist) * force;
      }
    }
  }
  leafGeometry.attributes.position.needsUpdate = true;

  // ── Falling leaves ──
  const fallPos = fallingGeometry.attributes.position.array;
  for (let i = 0; i < fallingCount; i++) {
    fallPos[i * 3 + 1] -= fallingSpeeds[i] * 0.01;
    fallPos[i * 3] += Math.sin(time * 1.5 + fallingSwayPhase[i]) * 0.008;
    fallPos[i * 3 + 2] += Math.cos(time * 1.2 + fallingSwayPhase[i]) * 0.005;
    if (mouseActive) {
      const fdx = fallPos[i * 3] - mxW, fdy = fallPos[i * 3 + 1] - myW, fdz = fallPos[i * 3 + 2] - mzW;
      const fdistSq = fdx * fdx + fdy * fdy + fdz * fdz;
      if (fdistSq < mRadSq && fdistSq > 0.001) {
        const fdist = Math.sqrt(fdistSq);
        const fforce = (1 - fdist / mouseRadius) * mouseStrength * 1.5;
        fallPos[i * 3] += (fdx / fdist) * fforce;
        fallPos[i * 3 + 1] += (fdy / fdist) * fforce;
        fallPos[i * 3 + 2] += (fdz / fdist) * fforce;
      }
    }
    if (fallPos[i * 3 + 1] < 0) {
      fallPos[i * 3 + 1] = 12 + Math.random() * 6;
      fallPos[i * 3] = (Math.random() - 0.5) * 16;
      fallPos[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
  }
  fallingGeometry.attributes.position.needsUpdate = true;

  // ── Trunk mouse repulsion ──
  if (mouseActive) {
    const tPosArr = trunkGeometry.attributes.position.array;
    for (let i = 0; i < tPosArr.length / 3; i++) {
      const tdx = tPosArr[i * 3] - mxW, tdy = tPosArr[i * 3 + 1] - myW, tdz = tPosArr[i * 3 + 2] - mzW;
      const tdistSq = tdx * tdx + tdy * tdy + tdz * tdz;
      if (tdistSq < mRadSq && tdistSq > 0.001) {
        const tdist = Math.sqrt(tdistSq);
        const tforce = (1 - tdist / mouseRadius) * mouseStrength * 0.5;
        tPosArr[i * 3] += (tdx / tdist) * tforce;
        tPosArr[i * 3 + 1] += (tdy / tdist) * tforce;
        tPosArr[i * 3 + 2] += (tdz / tdist) * tforce;
      }
    }
  }
  trunkGeometry.attributes.position.needsUpdate = true;

  controls.update();
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateTimerDisplay();