/* =====================================================
   app.js — Core App Logic
   ===================================================== */

// ─── State ───────────────────────────────────────────
window.AppState = {
  currentScreen: 'home',
  settings: {
    speechRate: 1,
    speechPitch: 1,
    silenceTimeout: 2,
    confidence: 0.5,
    frameRate: 1000,
    autoDesc: false,
    personAlert: true,
    glassesMode: false,
    serverUrl: 'http://localhost:5000',
  },
  cameraActive: false,
  glassesMode: false,
};

// ─── Boot ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  setupNavigation();
  setupKeyboardShortcuts();

  // Simulate boot
  setTimeout(() => {
    document.getElementById('bootScreen').classList.add('done');
    setTimeout(() => {
      document.getElementById('bootScreen').style.display = 'none';
      document.getElementById('app').classList.remove('hidden');
      showToast('Vision-C جاهز ✓', 'success');
      speak('مرحباً بك في Vision-C');
    }, 800);
  }, 2400);

  // Update HUD clock
  setInterval(updateHUDClock, 1000);
});

// ─── Navigation ───────────────────────────────────────
function setupNavigation() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const screenName = btn.dataset.screen;
      switchScreen(screenName);
    });
  });
}

function switchScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.screen === name);
  });
  const screen = document.getElementById(`screen-${name}`);
  if (screen) {
    screen.classList.add('active');
    AppState.currentScreen = name;
  }
}

// ─── Keyboard Shortcuts ───────────────────────────────
function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    // ArrowUp = زر رفع الصوت (simulate)
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!VoiceSystem.isListening) {
        showVoiceOverlay();
        VoiceSystem.startListening();
      }
    }
  });
}

// ─── Settings ─────────────────────────────────────────
function loadSettings() {
  const saved = localStorage.getItem('visionc-settings');
  if (saved) {
    try {
      AppState.settings = { ...AppState.settings, ...JSON.parse(saved) };
    } catch {}
  }
  applySettingsToUI();
}

function applySettingsToUI() {
  const s = AppState.settings;
  safeSet('speechRate', s.speechRate);
  safeSet('speechPitch', s.speechPitch);
  safeSet('silenceTimeout', s.silenceTimeout);
  safeSet('confidence', s.confidence);
  safeSet('frameRate', s.frameRate);
  safeSet('serverUrl', s.serverUrl || 'http://localhost:5000');

  safeText('speechRateVal', s.speechRate + 'x');
  safeText('speechPitchVal', s.speechPitch + 'x');
  safeText('silenceTimeoutVal', s.silenceTimeout + ' ث');
  safeText('confidenceVal', Math.round(s.confidence * 100) + '%');

  toggleClass('autoDescToggle', 'active', s.autoDesc);
  toggleClass('personAlertToggle', 'active', s.personAlert);
  toggleClass('glassesToggle', 'active', s.glassesMode);
}

function saveSettings() {
  AppState.settings.speechRate    = parseFloat(document.getElementById('speechRate').value);
  AppState.settings.speechPitch   = parseFloat(document.getElementById('speechPitch').value);
  AppState.settings.silenceTimeout = parseFloat(document.getElementById('silenceTimeout').value);
  AppState.settings.confidence    = parseFloat(document.getElementById('confidence').value);
  AppState.settings.frameRate     = parseInt(document.getElementById('frameRate').value);
  AppState.settings.serverUrl     = document.getElementById('serverUrl').value.trim();

  localStorage.setItem('visionc-settings', JSON.stringify(AppState.settings));
  showToast('تم حفظ الإعدادات ✓', 'success');
  speak('تم حفظ الإعدادات');
}

function updateSpeechRate(v) {
  safeText('speechRateVal', parseFloat(v).toFixed(1) + 'x');
}
function updateSpeechPitch(v) {
  safeText('speechPitchVal', parseFloat(v).toFixed(1) + 'x');
}
function updateSilenceTimeout(v) {
  safeText('silenceTimeoutVal', parseFloat(v) + ' ث');
}
function updateConfidence(v) {
  safeText('confidenceVal', Math.round(v * 100) + '%');
}

function toggleAutoDesc() {
  AppState.settings.autoDesc = !AppState.settings.autoDesc;
  toggleClass('autoDescToggle', 'active', AppState.settings.autoDesc);
}
function togglePersonAlert() {
  AppState.settings.personAlert = !AppState.settings.personAlert;
  toggleClass('personAlertToggle', 'active', AppState.settings.personAlert);
}
function toggleGlassesMode() {
  AppState.settings.glassesMode = !AppState.settings.glassesMode;
  toggleClass('glassesToggle', 'active', AppState.settings.glassesMode);
}

async function testServer() {
  const url = document.getElementById('serverUrl').value.trim();
  const resultEl = document.getElementById('serverTestResult');
  resultEl.textContent = 'جاري الاختبار...';
  resultEl.className = 'server-test-result';

  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      resultEl.textContent = '✓ السيرفر متصل وشغال!';
      resultEl.className = 'server-test-result ok';
    } else {
      throw new Error('Bad response');
    }
  } catch (e) {
    resultEl.textContent = '✗ السيرفر غير متاح (التطبيق يعمل بدونه)';
    resultEl.className = 'server-test-result fail';
  }
}

// ─── Status Bar ───────────────────────────────────────
function setStatus(text, type = 'ready') {
  safeText('statusLabel', text);
  const dot = document.getElementById('statusDot');
  if (dot) {
    dot.className = 'status-dot';
    if (type === 'listening') dot.classList.add('listening');
    else if (type === 'processing') dot.classList.add('processing');
    else if (type === 'error') dot.classList.add('error');
  }
}

// ─── Glasses Mode ─────────────────────────────────────
function exitGlassesMode() {
  document.getElementById('glassesMode').classList.add('hidden');
  AppState.glassesMode = false;
}

function updateHUDClock() {
  const el = document.getElementById('hudTime');
  if (!el) return;
  const now = new Date();
  el.textContent = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

// ─── Voice Overlay ────────────────────────────────────
function showVoiceOverlay(text = 'تفضل، أنا أسمعك...') {
  document.getElementById('voiceOverlay').classList.remove('hidden');
  safeText('overlayText', text);
}
function hideVoiceOverlay() {
  document.getElementById('voiceOverlay').classList.add('hidden');
}
function updateOverlayText(text) {
  safeText('overlayText', text);
}

// ─── Toast ────────────────────────────────────────────
function showToast(message, type = '') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

// ─── Helpers ──────────────────────────────────────────
function safeSet(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}
function safeText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function toggleClass(id, cls, condition) {
  const el = document.getElementById(id);
  if (el) el.classList.toggle(cls, condition);
}
