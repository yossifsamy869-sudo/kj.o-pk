/* =====================================================
   ai.js — AI Brain (offline command processing)
   Falls back to client-side logic when no Python backend
   ===================================================== */

window.AISystem = (() => {
  const history = [];

  // ── Process Command ───────────────────────────────────
  async function processCommand(userText, sceneDescription = null) {
    history.push({ role: 'user', content: userText });

    let response;

    // 1. Try Python backend
    response = await tryBackend(userText, sceneDescription);

    // 2. Fallback to client-side logic
    if (!response) {
      response = generateOfflineResponse(userText, sceneDescription);
    }

    history.push({ role: 'assistant', content: response });

    // Keep last 20 messages
    if (history.length > 20) history.splice(0, history.length - 20);

    return response;
  }

  // ── Python Backend ────────────────────────────────────
  async function tryBackend(text, scene) {
    const url = AppState?.settings?.serverUrl;
    if (!url) return null;

    try {
      const res = await fetch(`${url}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, scene, history }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = await res.json();
        return data.response || null;
      }
    } catch {}
    return null;
  }

  // ── Offline Response Engine ───────────────────────────
  function generateOfflineResponse(text, scene) {
    const t = text.toLowerCase().trim();

    // ── Vision Commands ──────────────────────────────────
    if (matchAny(t, ['أمامي', 'حولي', 'شايف إيه', 'في الأوضة', 'وصف', 'البيئة', 'الطريق', 'موجود إيه', 'فيه إيه'])) {
      if (scene) return `${scene}. هل تريد مزيداً من التفاصيل؟`;
      if (!VisionSystem.isActive()) return 'الكاميرا غير نشطة. اذهب إلى تبويب الكاميرا وشغّلها أولاً';
      return 'لا أرى أشياء واضحة أمامك الآن';
    }

    // ── Person Detection ──────────────────────────────────
    if (matchAny(t, ['مين ده', 'فيه ناس', 'فيه حد', 'شخص', 'ناس'])) {
      if (scene && scene.includes('شخص')) return `نعم، ${scene}`;
      return 'لا أرى أي شخص أمامك الآن';
    }

    // ── Direction / Navigation ────────────────────────────
    if (matchAny(t, ['امشي', 'اتحرك', 'فين أمشي', 'الطريق آمن', 'أعدي', 'اعبر'])) {
      if (scene) return `بناءً على ما أراه: ${scene}. تحرك بحذر وانتبه لما حولك`;
      return 'الطريق يبدو واضحاً، لكن كن حذراً دائماً عند التحرك';
    }

    // ── Time ──────────────────────────────────────────────
    if (matchAny(t, ['الساعة', 'الوقت', 'كام الساعة', 'الساعة كام'])) {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes().toString().padStart(2, '0');
      const period = h < 12 ? 'صباحاً' : h < 17 ? 'ظهراً' : h < 20 ? 'مساءً' : 'ليلاً';
      const h12 = h % 12 || 12;
      return `الساعة الآن ${h12}:${m} ${period}`;
    }

    // ── Date ──────────────────────────────────────────────
    if (matchAny(t, ['النهارده', 'اليوم', 'التاريخ', 'كام التاريخ'])) {
      const now = new Date();
      const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      const months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
      return `اليوم ${days[now.getDay()]}، ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
    }

    // ── Greetings ─────────────────────────────────────────
    if (matchAny(t, ['أهلاً', 'هاي', 'مرحباً', 'السلام', 'صباح', 'مساء', 'هلو', 'هاى'])) {
      const greetings = [
        'أهلاً بك! أنا Vision-C، مساعدك الذكي. كيف يمكنني مساعدتك؟',
        'مرحباً! أنا هنا لمساعدتك. تفضل بسؤالك!',
        'أهلاً وسهلاً! اسألني عن أي شيء أمامك أو أي سؤال تريده',
      ];
      return greetings[Math.floor(Math.random() * greetings.length)];
    }

    // ── Identity ──────────────────────────────────────────
    if (matchAny(t, ['اسمك إيه', 'مين أنت', 'إيه اسمك', 'عرّف نفسك'])) {
      return 'أنا Vision-C، مساعدك الذكي للمكفوفين. يمكنني وصف ما أمامك، توجيهك، وإخبارك بالوقت والتاريخ. أنا أعمل أوفلاين بدون انترنت!';
    }

    // ── Capabilities ─────────────────────────────────────
    if (matchAny(t, ['تقدر تعمل إيه', 'مساعدة', 'ساعدني', 'إيه اللي تقدر', 'كيف تساعدني'])) {
      return 'أقدر أساعدك في: وصف ما أمامك من أشياء وأشخاص، إخبارك بالوقت والتاريخ، توجيهك أثناء المشي، والإجابة على أسئلتك. فقط تكلم وأنا أسمعك!';
    }

    // ── Camera control via voice ──────────────────────────
    if (matchAny(t, ['شغّل الكاميرا', 'افتح الكاميرا', 'تشغيل الكاميرا'])) {
      if (!VisionSystem.isActive()) {
        switchScreen('camera');
        setTimeout(() => VisionSystem.start(), 500);
        return 'حسناً، جاري تشغيل الكاميرا';
      }
      return 'الكاميرا شغّالة بالفعل';
    }

    if (matchAny(t, ['أوقف الكاميرا', 'قفّل الكاميرا', 'وقّف الكاميرا'])) {
      if (VisionSystem.isActive()) {
        VisionSystem.stop();
        return 'تم إيقاف الكاميرا';
      }
      return 'الكاميرا متوقفة بالفعل';
    }

    // ── Gratitude ─────────────────────────────────────────
    if (matchAny(t, ['شكراً', 'تسلم', 'ممنون', 'شكرًا', 'جزاك الله'])) {
      return 'العفو! أنا هنا دائماً لمساعدتك. لا تتردد في السؤال';
    }

    // ── Farewell ──────────────────────────────────────────
    if (matchAny(t, ['باي', 'مع السلامة', 'سلام', 'إلى اللقاء', 'تصبح على خير'])) {
      return 'مع السلامة! كن بخير، وأنا هنا متى احتجتني';
    }

    // ── Emergency ─────────────────────────────────────────
    if (matchAny(t, ['استغاثة', 'نجدة', 'مساعدة سريعة', 'خطر', 'طوارئ'])) {
      return 'في حالة الطوارئ، اتصل بالإسعاف على 123، أو الشرطة على 122. هل أنت بأمان الآن؟';
    }

    // ── Describe using active camera ──────────────────────
    if (VisionSystem.isActive()) {
      const desc = VisionSystem.buildSceneDescription(VisionSystem.getLastDetections());
      if (desc && desc !== 'لا يوجد أشياء واضحة أمامك') {
        return `سمعتك. ${desc}`;
      }
    }

    // ── Default ───────────────────────────────────────────
    const defaults = [
      'أنا هنا لمساعدتك. هل تريد أن أصف لك ما أمامك؟',
      'لم أفهم تماماً. هل يمكنك تكرار ذلك؟',
      'يمكنني مساعدتك في وصف محيطك أو الإجابة على أسئلتك. ما الذي تريده؟',
    ];
    return defaults[Math.floor(Math.random() * defaults.length)];
  }

  // ── Helpers ───────────────────────────────────────────
  function matchAny(text, keywords) {
    return keywords.some(kw => text.includes(kw));
  }

  return { processCommand };
})();
