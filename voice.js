/* =====================================================
   voice.js — Speech Recognition + Text-to-Speech
   Web Speech API (offline capable in modern browsers)
   ===================================================== */

window.VoiceSystem = (() => {
  let recognition = null;
  let isListening = false;
  let silenceTimer = null;
  let currentTranscript = '';

  // ── Init Speech Recognition ───────────────────────────
  function initRecognition() {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      showToast('التعرف على الصوت غير مدعوم في هذا المتصفح', 'error');
      return null;
    }

    const rec = new SpeechRecognition();
    rec.lang = 'ar-SA';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      isListening = true;
      currentTranscript = '';
      setStatus('أستمع...', 'listening');
      setAIState('listening');
      activateVizualizer(true);
    };

    rec.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      if (finalTranscript) {
        currentTranscript += finalTranscript;
        // Reset silence timer
        clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          if (currentTranscript.trim()) {
            rec.stop();
            processUserSpeech(currentTranscript.trim());
          }
        }, (AppState.settings.silenceTimeout || 2) * 1000);
      }

      // Update overlay with interim text
      if (interimTranscript || finalTranscript) {
        updateOverlayText(interimTranscript || finalTranscript || 'أسمعك...');
      }
    };

    rec.onend = () => {
      isListening = false;
      activateVizualizer(false);
      clearTimeout(silenceTimer);

      if (currentTranscript.trim()) {
        processUserSpeech(currentTranscript.trim());
        currentTranscript = '';
      } else {
        hideVoiceOverlay();
        setStatus('جاهز', 'ready');
        setAIState('في انتظارك');
      }
    };

    rec.onerror = (event) => {
      isListening = false;
      activateVizualizer(false);
      hideVoiceOverlay();
      setStatus('جاهز', 'ready');
      setAIState('في انتظارك');

      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        showToast(`خطأ في الميكروفون: ${event.error}`, 'error');
      }
    };

    return rec;
  }

  // ── Start Listening ────────────────────────────────────
  function startListening() {
    if (isListening) return;

    recognition = initRecognition();
    if (!recognition) {
      // Fallback: text-only mode
      showToast('استخدم مربع الكتابة للتواصل مع المساعد', 'error');
      return;
    }

    try {
      speak('تفضل').then(() => {
        try {
          recognition.start();
          showVoiceOverlay('تفضل، أنا أسمعك...');
          document.getElementById('micBtn').classList.add('active');
          document.getElementById('aiEyeCore').classList.add('listening');
        } catch (e) {
          console.error('Recognition start error:', e);
        }
      });
    } catch (e) {
      console.error('Speak error:', e);
      try {
        recognition.start();
        showVoiceOverlay('تفضل، أنا أسمعك...');
      } catch {}
    }
  }

  // ── Stop Listening ─────────────────────────────────────
  function stopListening() {
    if (recognition && isListening) {
      recognition.stop();
    }
    isListening = false;
    document.getElementById('micBtn').classList.remove('active');
    document.getElementById('aiEyeCore').classList.remove('listening');
  }

  // ── Toggle Voice ───────────────────────────────────────
  function toggle() {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }

  // ── Process Speech ─────────────────────────────────────
  async function processUserSpeech(text) {
    hideVoiceOverlay();
    document.getElementById('micBtn').classList.remove('active');

    // Add user message to chat
    addChatMessage(text, 'user');

    // Get AI response
    setStatus('يفكر...', 'processing');
    setAIState('يفكر...');
    document.getElementById('aiEyeCore').classList.remove('listening');
    document.getElementById('aiEyeCore').classList.add('thinking');

    showTypingIndicator();

    const sceneDesc = VisionSystem.isActive()
      ? VisionSystem.buildSceneDescription(VisionSystem.getLastDetections())
      : null;

    let response;
    try {
      response = await AISystem.processCommand(text, sceneDesc);
    } catch (e) {
      response = 'عذراً، حدث خطأ. حاول مرة أخرى.';
    }

    removeTypingIndicator();
    document.getElementById('aiEyeCore').classList.remove('thinking');

    addChatMessage(response, 'bot');
    setStatus('جاهز', 'ready');
    setAIState('في انتظارك');

    await speak(response);
  }

  // ── Visualizer ─────────────────────────────────────────
  function activateVizualizer(active) {
    const viz = document.getElementById('voiceViz');
    if (!viz) return;
    viz.classList.toggle('active', active);
    if (active) {
      const bars = viz.querySelectorAll('.vbar');
      bars.forEach((bar, i) => {
        bar.style.setProperty('--i', i);
        if (active) {
          const animate = () => {
            if (!viz.classList.contains('active')) return;
            bar.style.setProperty('--h', (20 + Math.random() * 80) + '%');
            setTimeout(animate, 80 + Math.random() * 120);
          };
          setTimeout(animate, i * 30);
        }
      });
    }
  }

  return {
    startListening,
    stopListening,
    toggle,
    processUserSpeech,
    get isListening() { return isListening; },
  };
})();

// ── TTS using Web Speech API ─────────────────────────
window._speechQueue = [];
window._speaking = false;

function speak(text) {
  return new Promise(resolve => {
    if (!text) { resolve(); return; }

    const synth = window.speechSynthesis;
    if (!synth) { resolve(); return; }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-SA';
    utterance.rate = AppState?.settings?.speechRate || 1;
    utterance.pitch = AppState?.settings?.speechPitch || 1;
    utterance.volume = 1;

    // Try to get Arabic voice
    const voices = synth.getVoices();
    const arVoice = voices.find(v => v.lang.startsWith('ar'));
    if (arVoice) utterance.voice = arVoice;

    utterance.onend = () => { resolve(); };
    utterance.onerror = () => { resolve(); };

    // Cancel any ongoing speech
    synth.cancel();
    synth.speak(utterance);
  });
}

// Force voices to load
if (window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}

// ── Chat UI helpers ───────────────────────────────────
function addChatMessage(text, role) {
  const chatBox = document.getElementById('chatBox');
  if (!chatBox) return;

  const msg = document.createElement('div');
  msg.className = `chat-msg ${role}`;

  const now = new Date();
  const time = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

  msg.innerHTML = `
    <div class="msg-bubble">${escapeHtml(text)}</div>
    <span class="msg-time">${time}</span>
  `;

  chatBox.appendChild(msg);
  chatBox.scrollTop = chatBox.scrollHeight;
}

function showTypingIndicator() {
  const chatBox = document.getElementById('chatBox');
  if (!chatBox) return;

  const typing = document.createElement('div');
  typing.className = 'chat-msg bot typing-indicator';
  typing.id = 'typingIndicator';
  typing.innerHTML = `
    <div class="msg-bubble">
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
    </div>
  `;
  chatBox.appendChild(typing);
  chatBox.scrollTop = chatBox.scrollHeight;
}

function removeTypingIndicator() {
  const el = document.getElementById('typingIndicator');
  if (el) el.remove();
}

function setAIState(text) {
  safeText('aiState', text);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(text));
  return div.innerHTML;
}

// ── Global wrappers ───────────────────────────────────
function toggleVoice() { VoiceSystem.toggle(); }

function sendTextMessage() {
  const input = document.getElementById('textInput');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  VoiceSystem.processUserSpeech(text);
}

document.addEventListener('DOMContentLoaded', () => {
  const textInput = document.getElementById('textInput');
  if (textInput) {
    textInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendTextMessage();
    });
  }
});

function quickCommand(text) {
  switchScreen('assistant');
  setTimeout(() => VoiceSystem.processUserSpeech(text), 300);
}
