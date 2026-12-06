const { ipcRenderer, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Save Folder: C:\Users\<You>\Pictures\GreyBooth
const saveDir = path.join(os.homedir(), 'Pictures', 'GreyBooth');
if (!fs.existsSync(saveDir)) fs.mkdirSync(saveDir, { recursive: true });

// Traffic Lights
document.getElementById('btn-close').onclick = () => ipcRenderer.send('win-close');
document.getElementById('btn-min').onclick = () => ipcRenderer.send('win-min');
document.getElementById('btn-max').onclick = () => ipcRenderer.send('win-max');

// Elements
const video = document.getElementById('webcam');
video.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;';

const canvas = document.getElementById('gl-canvas');
const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true });
const effectsOverlay = document.getElementById('effects-overlay');
const effectsGrid = document.getElementById('effects-grid');
const btnEffects = document.getElementById('btn-effects');
const galleryOverlay = document.getElementById('gallery-overlay');
const galleryGrid = document.getElementById('gallery-grid');
const btnGallery = document.getElementById('btn-gallery');
const btnShutter = document.getElementById('btn-shutter');
const iconCamera = document.getElementById('icon-camera');
const iconStop = document.getElementById('icon-stop');
const countdownEl = document.getElementById('countdown');
const flashEl = document.getElementById('flash');
const filmstrip = document.getElementById('filmstrip');
const recBadge = document.getElementById('rec-badge');
const recTimeEl = document.getElementById('rec-time');
const previewModal = document.getElementById('preview-modal');
const previewImg = document.getElementById('preview-img');
const previewVid = document.getElementById('preview-vid');

// 27 Filters (3 Pages x 9)
const EFFECTS = [
  // Page 1: Distortion
  { id: 1,  name: 'Bulge' },
  { id: 2,  name: 'Dent' },
  { id: 3,  name: 'Twirl' },
  { id: 4,  name: 'Squeeze' },
  { id: 0,  name: 'Normal' },
  { id: 5,  name: 'Mirror' },
  { id: 6,  name: 'Light Tunnel' },
  { id: 7,  name: 'Fish Eye' },
  { id: 8,  name: 'Stretch' },
  // Page 2: Color & Style
  { id: 9,  name: 'Thermal' },
  { id: 10, name: 'X-Ray' },
  { id: 11, name: 'Comic Book' },
  { id: 12, name: 'Sepia' },
  { id: 0,  name: 'Normal' },
  { id: 13, name: 'Black & White' },
  { id: 14, name: 'Pop Art' },
  { id: 15, name: 'Glow' },
  { id: 16, name: 'Color Pencil' },
  // Page 3: Halftone & Retro
  { id: 17, name: 'B/W Halftone' },
  { id: 18, name: 'Color Halftone' },
  { id: 19, name: 'Negative' },
  { id: 20, name: 'Vintage' },
  { id: 0,  name: 'Normal' },
  { id: 21, name: 'Cyanotype' },
  { id: 22, name: 'Warm Film' },
  { id: 23, name: 'Vignette' },
  { id: 24, name: 'Posterize' }
];

const TOTAL_PAGES = 3;
let currentMode = 'single';
let currentFilter = 0;
let showEffectsGrid = false;
let showGallery = false;
let effectsPage = 0;
let thumbContexts = [];
let isBusy = false;
let mediaRecorder = null;
let recordedChunks = [];
let recTimer = null;

// --- WebGL Shaders ---
const vsSource = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    v_uv.y = 1.0 - v_uv.y;
    v_uv.x = 1.0 - v_uv.x;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const fsSource = `
  precision mediump float;
  uniform sampler2D u_tex;
  uniform int u_filter;
  varying vec2 v_uv;

  // Helper: Rotated Halftone Dot Pattern (Newspaper / CMYK style)
  float halftoneDot(vec2 uv, float angle, float freq, float val) {
    vec2 p = vec2(uv.x * 1.777, uv.y); // 16:9 aspect fix so dots stay round
    float s = sin(angle);
    float c = cos(angle);
    vec2 rot = vec2(p.x * c - p.y * s, p.x * s + p.y * c) * freq;
    vec2 cell = fract(rot) - 0.5;
    float dist = length(cell);
    float radius = sqrt(clamp(val, 0.0, 1.0)) * 0.62;
    return 1.0 - smoothstep(radius - 0.08, radius + 0.08, dist);
  }

  void main() {
    vec2 uv = v_uv;
    vec2 c = vec2(0.5, 0.5);
    vec2 d = uv - c;
    float r = length(d);
    float a = atan(d.y, d.x);

    if (u_filter == 1) { // Bulge
      if (r < 0.45) {
        float rn = pow(r / 0.45, 1.65) * 0.45;
        uv = c + vec2(cos(a), sin(a)) * rn;
      }
    } else if (u_filter == 2) { // Dent
      if (r < 0.45) {
        float rn = pow(r / 0.45, 0.55) * 0.45;
        uv = c + vec2(cos(a), sin(a)) * rn;
      }
    } else if (u_filter == 3) { // Twirl
      if (r < 0.48) {
        float angle = (0.48 - r) * 6.0;
        uv = c + vec2(cos(a + angle), sin(a + angle)) * r;
      }
    } else if (u_filter == 4) { // Squeeze
      uv.x = c.x + d.x * (1.0 + 0.6 * cos(d.y * 3.14159));
    } else if (u_filter == 5) { // Mirror
      if (uv.x > 0.5) uv.x = 1.0 - uv.x;
    } else if (u_filter == 6) { // Light Tunnel
      if (r > 0.28) uv = c + normalize(d) * 0.28;
    } else if (u_filter == 7) { // Fish Eye
      float rn = pow(r, 1.45) * 1.15;
      uv = c + vec2(cos(a), sin(a)) * rn;
    } else if (u_filter == 8) { // Stretch
      uv.y = c.y + d.y * (1.0 - 0.45 * cos(d.x * 3.14159));
    }

    vec2 safeUv = clamp(uv, 0.0, 1.0);
    vec4 col = texture2D(u_tex, safeUv);
    float lum = dot(col.rgb, vec3(0.299, 0.587, 0.114));

    if (u_filter == 9) { // Thermal
      vec3 t = mix(vec3(0.0, 0.0, 0.7), vec3(0.0, 0.9, 1.0), smoothstep(0.0, 0.33, lum));
      t = mix(t, vec3(1.0, 0.9, 0.0), smoothstep(0.33, 0.66, lum));
      t = mix(t, vec3(1.0, 0.1, 0.0), smoothstep(0.66, 1.0, lum));
      col.rgb = t;
    } else if (u_filter == 10) { // X-Ray
      col.rgb = vec3(1.0 - lum) * vec3(0.7, 0.9, 1.0);
    } else if (u_filter == 11) { // Comic Book
      col.rgb = floor(col.rgb * 4.5) / 4.5;
      col.rgb = mix(vec3(lum), col.rgb, 1.5);
    } else if (u_filter == 12) { // Sepia
      col.rgb = vec3(
        dot(col.rgb, vec3(0.393, 0.769, 0.189)),
        dot(col.rgb, vec3(0.349, 0.686, 0.168)),
        dot(col.rgb, vec3(0.272, 0.534, 0.131))
      );
    } else if (u_filter == 13) { // Black & White
      col.rgb = vec3(lum);
    } else if (u_filter == 14) { // Pop Art
      col.rgb = smoothstep(0.2, 0.8, col.rgb);
      col.rgb = vec3(col.r * 1.2, col.g * 0.9, col.b * 1.3);
    } else if (u_filter == 15) { // Glow
      col.rgb = pow(col.rgb, vec3(0.8)) * 1.15;
    } else if (u_filter == 16) { // Color Pencil
      vec3 rx = texture2D(u_tex, clamp(safeUv + vec2(0.0025, 0.0), 0.0, 1.0)).rgb;
      vec3 ry = texture2D(u_tex, clamp(safeUv + vec2(0.0, 0.0025), 0.0, 1.0)).rgb;
      float edge = length(col.rgb - rx) + length(col.rgb - ry);
      col.rgb = mix(col.rgb * 1.15, vec3(0.08), clamp(edge * 4.5, 0.0, 0.85));
    } else if (u_filter == 17) { // Pro B/W Halftone (45° Newspaper Screen)
      float contrastLum = clamp((lum - 0.5) * 1.35 + 0.5, 0.0, 1.0);
      float ink = halftoneDot(safeUv, 0.7854, 135.0, 1.0 - contrastLum);
      vec3 paper = vec3(0.95, 0.94, 0.91);
      vec3 blackInk = vec3(0.07, 0.07, 0.08);
      col.rgb = mix(paper, blackInk, ink);
    } else if (u_filter == 18) { // Pro Color Halftone (CMYK Angled Comic Screen)
      vec3 boosted = clamp((col.rgb - 0.5) * 1.25 + 0.5, 0.0, 1.0);
      boosted = mix(vec3(dot(boosted, vec3(0.299, 0.587, 0.114))), boosted, 1.45);
      boosted = clamp(boosted, 0.0, 1.0);

      float k = 1.0 - max(max(boosted.r, boosted.g), boosted.b);
      float invK = max(1.0 - k, 0.001);
      float cCh = (1.0 - boosted.r - k) / invK;
      float mCh = (1.0 - boosted.g - k) / invK;
      float yCh = (1.0 - boosted.b - k) / invK;

      float freq = 120.0;
      float cDot = halftoneDot(safeUv, 0.2618, freq, cCh); // 15° Cyan
      float mDot = halftoneDot(safeUv, 1.3090, freq, mCh); // 75° Magenta
      float yDot = halftoneDot(safeUv, 0.0000, freq, yCh); // 0° Yellow
      float kDot = halftoneDot(safeUv, 0.7854, freq, k * 0.9); // 45° Black

      vec3 outCol = vec3(0.97, 0.96, 0.93); // Comic paper
      outCol *= mix(vec3(1.0), vec3(0.08, 0.72, 0.92), cDot * 0.88);
      outCol *= mix(vec3(1.0), vec3(0.92, 0.12, 0.56), mDot * 0.88);
      outCol *= mix(vec3(1.0), vec3(0.98, 0.88, 0.08), yDot * 0.88);
      outCol *= (1.0 - kDot * 0.88);
      col.rgb = outCol;
    } else if (u_filter == 19) { // Negative
      col.rgb = 1.0 - col.rgb;
    } else if (u_filter == 20) { // Vintage
      col.rgb = vec3(col.r * 1.05 + 0.04, col.g * 0.95 + 0.02, col.b * 0.8);
      col.rgb *= 1.0 - smoothstep(0.35, 0.85, r) * 0.45;
    } else if (u_filter == 21) { // Cyanotype
      col.rgb = mix(vec3(0.04, 0.14, 0.32), vec3(0.75, 0.92, 1.0), lum);
    } else if (u_filter == 22) { // Warm Film
      col.rgb = vec3(col.r * 1.12, col.g * 1.02, col.b * 0.86);
    } else if (u_filter == 23) { // Vignette
      col.rgb *= 1.0 - smoothstep(0.3, 0.78, r) * 0.65;
    } else if (u_filter == 24) { // Posterize
      col.rgb = floor(col.rgb * 3.0 + 0.5) / 3.0;
    }

    gl_FragColor = col;
  }
`;

function compileShader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

const program = gl.createProgram();
gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vsSource));
gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fsSource));
gl.linkProgram(program);
gl.useProgram(program);

const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
const posLoc = gl.getAttribLocation(program, 'a_pos');
gl.enableVertexAttribArray(posLoc);
gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

const tex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

const filterLoc = gl.getUniformLocation(program, 'u_filter');

// Start Webcam
navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false })
  .then(stream => {
    video.srcObject = stream;
    video.play();
    renderLoop();
  })
  .catch(err => alert('Camera access error: ' + err.message));

function syncCanvasResolution() {
  const targetW = video.videoWidth || 1280;
  const targetH = video.videoHeight || 720;
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
}

function renderLoop() {
  if (video.readyState >= 2) {
    syncCanvasResolution();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.viewport(0, 0, canvas.width, canvas.height);

    if (showEffectsGrid && thumbContexts.length === 9) {
      const startIdx = effectsPage * 9;
      for (let i = 0; i < 9; i++) {
        gl.uniform1i(filterLoc, EFFECTS[startIdx + i].id);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const ctx = thumbContexts[i];
        ctx.drawImage(canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
      }
    } else if (!showGallery) {
      gl.uniform1i(filterLoc, currentFilter);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  requestAnimationFrame(renderLoop);
}

// --- Rounded Effects Cards UI ---
function buildEffectsGrid() {
  effectsGrid.innerHTML = '';
  thumbContexts = [];
  const startIdx = effectsPage * 9;

  for (let i = 0; i < 9; i++) {
    const eff = EFFECTS[startIdx + i];
    const card = document.createElement('div');
    card.className = 'effect-card' + (eff.id === currentFilter ? ' selected' : '');

    const wrap = document.createElement('div');
    wrap.className = 'effect-thumb-wrap';

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.className = 'effect-thumb-canvas';
    thumbCanvas.width = 256;
    thumbCanvas.height = 160;
    thumbContexts.push(thumbCanvas.getContext('2d'));

    const label = document.createElement('div');
    label.className = 'effect-label';
    label.textContent = eff.name;

    wrap.appendChild(thumbCanvas);
    card.appendChild(wrap);
    card.appendChild(label);

    card.onclick = () => {
      currentFilter = eff.id;
      toggleEffects(false);
    };
    effectsGrid.appendChild(card);
  }

  const dots = Array.from({ length: TOTAL_PAGES }, (_, idx) => (idx === effectsPage ? '●' : '○')).join(' ');
  document.getElementById('page-dots').textContent = dots;
}

function toggleEffects(force) {
  showEffectsGrid = typeof force === 'boolean' ? force : !showEffectsGrid;
  if (showEffectsGrid && showGallery) toggleGallery(false);
  effectsOverlay.classList.toggle('hidden', !showEffectsGrid);
  btnEffects.classList.toggle('active', showEffectsGrid);
  if (showEffectsGrid) buildEffectsGrid();
}

btnEffects.onclick = () => toggleEffects();
document.getElementById('page-prev').onclick = () => { effectsPage = (effectsPage - 1 + TOTAL_PAGES) % TOTAL_PAGES; buildEffectsGrid(); };
document.getElementById('page-next').onclick = () => { effectsPage = (effectsPage + 1) % TOTAL_PAGES; buildEffectsGrid(); };

// --- Gallery Panel UI ---
function renderGallery() {
  galleryGrid.innerHTML = '';
  const files = fs.readdirSync(saveDir)
    .filter(f => /\.(png|jpg|jpeg|webm|mp4)$/i.test(f))
    .map(f => ({ name: f, full: path.join(saveDir, f), time: fs.statSync(path.join(saveDir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time);

  if (!files.length) {
    galleryGrid.innerHTML = '<div class="gallery-empty">No photos or videos captured yet.</div>';
    return;
  }

  files.forEach(file => {
    const isVideo = /\.(webm|mp4)$/i.test(file.name);
    const card = document.createElement('div');
    card.className = 'gallery-card';

    const media = document.createElement(isVideo ? 'video' : 'img');
    media.src = 'file://' + file.full;
    if (isVideo) media.muted = true;
    card.appendChild(media);

    const del = document.createElement('button');
    del.className = 'thumb-del';
    del.textContent = '×';
    del.onclick = (e) => {
      e.stopPropagation();
      if (fs.existsSync(file.full)) fs.unlinkSync(file.full);
      renderGallery();
    };
    card.appendChild(del);

    card.onclick = () => openPreview(file.full, isVideo ? 'video' : 'image');
    galleryGrid.appendChild(card);
  });
}

function toggleGallery(force) {
  showGallery = typeof force === 'boolean' ? force : !showGallery;
  if (showGallery && showEffectsGrid) toggleEffects(false);
  galleryOverlay.classList.toggle('hidden', !showGallery);
  btnGallery.classList.toggle('active', showGallery);
  if (showGallery) renderGallery();
}

btnGallery.onclick = () => toggleGallery();
document.getElementById('btn-close-gallery').onclick = () => toggleGallery(false);
document.getElementById('btn-open-folder').onclick = () => shell.openPath(saveDir);

function openPreview(filePath, type) {
  previewModal.classList.remove('hidden');
  if (type === 'video') {
    previewImg.classList.add('hidden');
    previewVid.classList.remove('hidden');
    previewVid.src = 'file://' + filePath;
  } else {
    previewVid.classList.add('hidden');
    previewImg.classList.remove('hidden');
    previewImg.src = 'file://' + filePath;
  }
}

document.getElementById('preview-close').onclick = () => {
  previewModal.classList.add('hidden');
  previewVid.pause();
};

// --- Left 3 Mode Buttons ---
const modeMap = { 'mode-4': 'quad', 'mode-1': 'single', 'mode-vid': 'video' };
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.onclick = () => {
    if (isBusy) return;
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = modeMap[btn.id];
  };
});

// --- Synthesized Mac Shutter & Beep Sounds ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playBeep(freq = 880, dur = 0.08) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.connect(gain); gain.connect(audioCtx.destination);
  osc.start(); osc.stop(audioCtx.currentTime + dur);
}

function playShutterSound() {
  const bufferSize = audioCtx.sampleRate * 0.07;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
  noise.connect(audioCtx.destination);
  noise.start();
}

function triggerFlash() {
  playShutterSound();
  flashEl.classList.add('active');
  setTimeout(() => flashEl.classList.remove('active'), 80);
}

async function runCountdown(seconds = 3) {
  countdownEl.classList.remove('hidden');
  for (let i = seconds; i > 0; i--) {
    countdownEl.textContent = i;
    playBeep(720, 0.07);
    await new Promise(r => setTimeout(r, 850));
  }
  countdownEl.classList.add('hidden');
}

function addToFilmstrip(filePath, type) {
  filmstrip.classList.remove('hidden');
  const wrap = document.createElement('div');
  wrap.className = 'thumb-wrap';

  const media = document.createElement(type === 'video' ? 'video' : 'img');
  media.src = 'file://' + filePath;
  if (type === 'video') media.muted = true;
  wrap.appendChild(media);

  const del = document.createElement('button');
  del.className = 'thumb-del';
  del.textContent = '×';
  del.onclick = (e) => {
    e.stopPropagation();
    wrap.remove();
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    if (!filmstrip.children.length) filmstrip.classList.add('hidden');
  };
  wrap.appendChild(del);

  wrap.onclick = () => openPreview(filePath, type);
  filmstrip.prepend(wrap);
}

// --- Shutter Button Actions ---
btnShutter.onclick = async () => {
  if (showEffectsGrid) toggleEffects(false);
  if (showGallery) toggleGallery(false);

  if (currentMode === 'video') {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop();
      return;
    }
    startVideoRecording();
    return;
  }

  if (isBusy) return;
  isBusy = true;

  if (currentMode === 'single') {
    await runCountdown(3);
    triggerFlash();
    const dataUrl = canvas.toDataURL('image/png');
    const filePath = path.join(saveDir, `GreyBooth_${Date.now()}.png`);
    fs.writeFileSync(filePath, Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
    addToFilmstrip(filePath, 'image');
  } else if (currentMode === 'quad') {
    const shots = [];
    await runCountdown(3);
    for (let i = 0; i < 4; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, 900));
      triggerFlash();
      const img = new Image();
      img.src = canvas.toDataURL('image/png');
      await new Promise(r => (img.onload = r));
      shots.push(img);
    }
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d');
    const hw = out.width / 2, hh = out.height / 2;
    ctx.drawImage(shots[0], 0, 0, hw, hh);
    ctx.drawImage(shots[1], hw, 0, hw, hh);
    ctx.drawImage(shots[2], 0, hh, hw, hh);
    ctx.drawImage(shots[3], hw, hh, hw, hh);

    const filePath = path.join(saveDir, `GreyBooth_4Strip_${Date.now()}.png`);
    fs.writeFileSync(filePath, Buffer.from(out.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''), 'base64'));
    addToFilmstrip(filePath, 'image');
  }

  isBusy = false;
};

function startVideoRecording() {
  isBusy = true;
  recordedChunks = [];
  const stream = canvas.captureStream(30);
  mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });

  mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunks.push(e.data); };
  mediaRecorder.onstop = async () => {
    clearInterval(recTimer);
    recBadge.classList.add('hidden');
    iconStop.classList.add('hidden');
    iconCamera.classList.remove('hidden');
    isBusy = false;

    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    const buffer = Buffer.from(await blob.arrayBuffer());
    const filePath = path.join(saveDir, `GreyBooth_Video_${Date.now()}.webm`);
    fs.writeFileSync(filePath, buffer);
    addToFilmstrip(filePath, 'video');
  };

  mediaRecorder.start();
  iconCamera.classList.add('hidden');
  iconStop.classList.remove('hidden');
  recBadge.classList.remove('hidden');

  let secs = 0;
  recTimeEl.textContent = '00:00';
  recTimer = setInterval(() => {
    secs++;
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    recTimeEl.textContent = `${m}:${s}`;
  }, 1000);
}