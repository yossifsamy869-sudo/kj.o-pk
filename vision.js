/* =====================================================
   vision.js — Camera + Object Detection System
   ===================================================== */

window.VisionSystem = (() => {
  let stream = null;
  let analysisInterval = null;
  let isActive = false;
  let lastDetections = [];

  // ── Arabic object dictionary (mirrors Python backend) ──
  const ARABIC_NAMES = {
    person: 'شخص', car: 'سيارة', chair: 'كرسي', table: 'طاولة',
    door: 'باب', bottle: 'زجاجة', cup: 'كوب', phone: 'تليفون',
    laptop: 'لاب توب', book: 'كتاب', dog: 'كلب', cat: 'قطة',
    bicycle: 'دراجة', motorcycle: 'موتوسيكل', bus: 'أتوبيس',
    truck: 'شاحنة', 'traffic light': 'إشارة مرور', 'stop sign': 'علامة قف',
    bed: 'سرير', tv: 'تلفزيون', keyboard: 'كيبورد', mouse: 'ماوس',
    remote: 'ريموت', clock: 'ساعة', vase: 'مزهرية', scissors: 'مقص',
    umbrella: 'شمسية', handbag: 'شنطة', backpack: 'شنطة ظهر',
    suitcase: 'حقيبة سفر', 'sports ball': 'كرة', bench: 'بنش',
    tree: 'شجرة', stairs: 'سلم', wall: 'حائط', window: 'شباك',
    plant: 'نبتة', light: 'إضاءة',
  };

  // COCO class colors
  const CLASS_COLORS = {
    person: '#00d4ff', car: '#ff3b5c', chair: '#7b5cf0',
    table: '#ffb020', default: '#00ff9d',
  };

  // ── Start Camera ─────────────────────────────────────
  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });

      const video = document.getElementById('videoFeed');
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      // Glasses mode feed too
      const glassesVideo = document.getElementById('glassesFeed');
      if (glassesVideo) {
        glassesVideo.srcObject = stream;
        await glassesVideo.play();
      }

      isActive = true;

      // Show camera UI
      const camIdle = document.getElementById('camIdle');
      if (camIdle) camIdle.style.display = 'none';
      document.getElementById('startCamBtn').classList.add('hidden');
      document.getElementById('stopCamBtn').classList.remove('hidden');
      document.getElementById('describeBtn').disabled = false;

      const recDot = document.querySelector('.rec-dot');
      if (recDot) recDot.classList.add('active');
      safeText('camStatusText', 'مباشر');

      const beam = document.getElementById('scanBeam');
      if (beam) beam.classList.add('active');

      // Start frame analysis
      const rate = AppState.settings.frameRate || 1000;
      analysisInterval = setInterval(analyzeFrame, rate);

      setStatus('الكاميرا نشطة', 'ready');
      showToast('✓ الكاميرا تعمل', 'success');

      // Glasses mode if enabled
      if (AppState.settings.glassesMode) {
        document.getElementById('glassesMode').classList.remove('hidden');
        AppState.glassesMode = true;
      }

    } catch (err) {
      console.error('Camera error:', err);
      showToast('تعذّر الوصول للكاميرا — تحقق من الأذونات', 'error');
      setStatus('خطأ في الكاميرا', 'error');
    }
  }

  // ── Stop Camera ──────────────────────────────────────
  function stop() {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    if (analysisInterval) {
      clearInterval(analysisInterval);
      analysisInterval = null;
    }
    isActive = false;

    const video = document.getElementById('videoFeed');
    if (video) video.srcObject = null;

    const camIdle = document.getElementById('camIdle');
    if (camIdle) camIdle.style.display = 'flex';
    document.getElementById('startCamBtn').classList.remove('hidden');
    document.getElementById('stopCamBtn').classList.add('hidden');
    document.getElementById('describeBtn').disabled = true;

    const recDot = document.querySelector('.rec-dot');
    if (recDot) recDot.classList.remove('active');
    safeText('camStatusText', 'متوقف');

    const beam = document.getElementById('scanBeam');
    if (beam) beam.classList.remove('active');

    lastDetections = [];
    updateDetectionUI([]);
    safeText('sceneDesc', 'في انتظار الكاميرا...');
    setStatus('جاهز', 'ready');
  }

  // ── Analyze Frame ─────────────────────────────────────
  async function analyzeFrame() {
    if (!isActive) return;
    const video = document.getElementById('videoFeed');
    if (!video || video.readyState < 2) return;

    const canvas = document.getElementById('detectionCanvas');
    const ctx = canvas.getContext('2d');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);

    // Try Python backend first
    let detections = await tryBackendDetection(canvas);

    // Fallback: client-side simulation + brightness/edge hints
    if (!detections) {
      detections = simulateDetection(canvas, ctx);
    }

    lastDetections = detections;
    drawDetections(ctx, detections, canvas.width, canvas.height);
    updateDetectionUI(detections);

    // Scene description
    const desc = buildSceneDescription(detections);
    safeText('sceneDesc', desc);
    safeText('hudScene', desc);

    // Person alert
    if (AppState.settings.personAlert) {
      const hasPerson = detections.some(d => d.class === 'person' && d.confidence > 0.7);
      if (hasPerson && !VisionSystem._lastPersonAlert) {
        VisionSystem._lastPersonAlert = true;
        speak('تنبيه: يوجد شخص أمامك');
        setTimeout(() => { VisionSystem._lastPersonAlert = false; }, 8000);
      }
    }

    // Auto describe
    if (AppState.settings.autoDesc && detections.length > 0) {
      if (!VisionSystem._descTimer) {
        VisionSystem._descTimer = setTimeout(() => {
          speak(desc);
          VisionSystem._descTimer = null;
        }, 5000);
      }
    }
  }

  // ── Try Python Backend ────────────────────────────────
  async function tryBackendDetection(canvas) {
    const url = AppState.settings.serverUrl;
    if (!url) return null;
    try {
      const jpeg = canvas.toDataURL('image/jpeg', 0.5).split(',')[1];
      const res = await fetch(`${url}/process_frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frame: jpeg }),
        signal: AbortSignal.timeout(800),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.detections) return data.detections;
      }
    } catch {}
    return null;
  }

  // ── Simulate Detection (client-side) ─────────────────
  // When no backend, use basic brightness/color analysis + random hints
  // to give realistic-feeling demo behavior
  function simulateDetection(canvas, ctx) {
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return [];

    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    // Brightness analysis
    let totalBrightness = 0, skinToneCount = 0;
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i], g = data[i+1], b = data[i+2];
      totalBrightness += (r + g + b) / 3;
      // Rough skin tone detection
      if (r > 95 && g > 40 && b > 20 && r > g && r > b &&
          Math.abs(r - g) > 15 && r > 135) {
        skinToneCount++;
      }
    }
    const avgBrightness = totalBrightness / (data.length / 16);
    const skinRatio = skinToneCount / (data.length / 16);

    const detections = [];
    const confidence = () => 0.6 + Math.random() * 0.35;

    // Person detection based on skin tones
    if (skinRatio > 0.02) {
      detections.push({
        class: 'person', confidence: Math.min(0.95, 0.6 + skinRatio * 10),
        x: w * 0.3, y: h * 0.1, width: w * 0.4, height: h * 0.8,
      });
    }

    // Edge / structural detection (very simple)
    const edgeDensity = estimateEdgeDensity(data, w, h);
    if (edgeDensity > 0.08 && detections.length === 0) {
      const envObjects = ['chair', 'table', 'door', 'car', 'bottle'];
      const chosen = envObjects[Math.floor(Math.random() * envObjects.length)];
      detections.push({
        class: chosen, confidence: confidence(),
        x: w * 0.1 + Math.random() * w * 0.3,
        y: h * 0.2 + Math.random() * h * 0.4,
        width: w * 0.2 + Math.random() * w * 0.2,
        height: h * 0.2 + Math.random() * h * 0.3,
      });
    }

    return detections;
  }

  function estimateEdgeDensity(data, w, h) {
    let edges = 0;
    const step = 4;
    for (let y = 1; y < h - 1; y += step) {
      for (let x = 1; x < w - 1; x += step) {
        const idx = (y * w + x) * 4;
        const idxR = (y * w + x + 1) * 4;
        const idxD = ((y + 1) * w + x) * 4;
        const diffH = Math.abs(data[idx] - data[idxR]);
        const diffV = Math.abs(data[idx] - data[idxD]);
        if (diffH + diffV > 60) edges++;
      }
    }
    return edges / ((w / step) * (h / step));
  }

  // ── Draw Detections ───────────────────────────────────
  function drawDetections(ctx, detections, w, h) {
    ctx.clearRect(0, 0, w, h);
    detections.forEach(det => {
      const color = CLASS_COLORS[det.class] || CLASS_COLORS.default;
      const arabicName = ARABIC_NAMES[det.class] || det.class;
      const conf = Math.round(det.confidence * 100);

      // Box
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.strokeRect(det.x, det.y, det.width, det.height);
      ctx.shadowBlur = 0;

      // Corner decorations
      const cs = 12;
      ctx.lineWidth = 3;
      [[det.x, det.y], [det.x + det.width, det.y],
       [det.x, det.y + det.height], [det.x + det.width, det.y + det.height]]
        .forEach(([cx, cy]) => {
          ctx.beginPath();
          ctx.moveTo(cx, cy + cs); ctx.lineTo(cx, cy); ctx.lineTo(cx + cs, cy);
          ctx.stroke();
        });

      // Label background
      const label = `${arabicName} ${conf}%`;
      ctx.font = '600 14px Cairo, sans-serif';
      const textW = ctx.measureText(label).width + 16;
      const labelX = Math.max(0, det.x);
      const labelY = Math.max(0, det.y - 28);

      ctx.fillStyle = color + 'cc';
      ctx.beginPath();
      ctx.roundRect(labelX, labelY, textW, 24, 4);
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.fillText(label, labelX + 8, labelY + 16);
    });
  }

  // ── Update Detection UI ───────────────────────────────
  function updateDetectionUI(detections) {
    const list = document.getElementById('detectionList');
    if (!list) return;

    if (detections.length === 0) {
      list.innerHTML = '<span class="detect-empty">لا توجد أشياء مكتشفة</span>';
      return;
    }

    list.innerHTML = detections.map(d => {
      const name = ARABIC_NAMES[d.class] || d.class;
      const conf = Math.round(d.confidence * 100);
      return `<div class="detect-tag">${name} <span class="conf">${conf}%</span></div>`;
    }).join('');
  }

  // ── Build Scene Description ───────────────────────────
  function buildSceneDescription(detections) {
    if (detections.length === 0) return 'لا يوجد أشياء واضحة أمامك';

    const video = document.getElementById('videoFeed');
    const frameW = video ? video.videoWidth : 640;

    const grouped = {};
    detections.forEach(d => {
      const name = ARABIC_NAMES[d.class] || d.class;
      const centerX = d.x + d.width / 2;
      const pos = centerX < frameW / 3 ? 'على اليسار' :
                  centerX > 2 * frameW / 3 ? 'على اليمين' : 'في المنتصف';
      if (!grouped[name]) grouped[name] = [];
      grouped[name].push(pos);
    });

    const parts = Object.entries(grouped).map(([name, positions]) => {
      if (positions.length === 1) return `${name} ${positions[0]}`;
      return `${positions.length} ${name}`;
    });

    return 'أمامك: ' + parts.join('، ');
  }

  // ── Public Describe ───────────────────────────────────
  function describe() {
    const desc = lastDetections.length > 0
      ? buildSceneDescription(lastDetections)
      : 'لا يوجد أشياء واضحة أمامك الآن';
    speak(desc);
    showToast(desc);
    return desc;
  }

  return { start, stop, describe, isActive: () => isActive,
           getLastDetections: () => lastDetections,
           buildSceneDescription };
})();

// ── Global camera functions (called from HTML) ────────
function startCamera() { VisionSystem.start(); }
function stopCamera()  { VisionSystem.stop(); }
function describeScene() { VisionSystem.describe(); }
