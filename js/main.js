/* ==========================================================================
   ASTON MARTIN ARAMCO F1 — SCROLL, HISTÓRIA, MOTOR EXPLODIDO & POV PILOTO
   ========================================================================== */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const sketchfabFrame = document.getElementById('sketchfab-frame');
    const canvas = document.getElementById('f1-canvas');
    const povCanvas = document.getElementById('pov-canvas');
    const loaderOverlay = document.getElementById('loader-overlay');
    const webglStage = document.getElementById('webgl-stage');

    const storySection = document.getElementById('historia-3d');
    const engineSection = document.getElementById('motor-3d');
    const garageSection = document.getElementById('garagem');
    const chapters = Array.from(document.querySelectorAll('.story-chapter'));
    const hud = document.querySelector('.story-hud');
    const hudFill = document.getElementById('story-progress-fill');
    const hudDots = Array.from(document.querySelectorAll('.hud-dot'));
    const hudAngle = document.getElementById('hud-angle');
    const hudViewLabel = document.getElementById('hud-view-label');

    // Elementos da seção do Motor V6 Híbrido (Vídeo 1080p sincronizado com o scroll)
    const engineVideo = document.getElementById('engine-scrub-video');
    const enginePctEl = document.getElementById('engine-explode-pct');
    const engineProgressFill = document.getElementById('engine-progress-fill');
    const engineParts = Array.from(document.querySelectorAll('.eng-part'));

    let inEngineActive = false;
    let targetVideoTime = 0;
    let smoothedVideoTime = 0;

    if (engineVideo) {
      engineVideo.pause();
      engineVideo.addEventListener('loadeddata', () => {
        engineVideo.pause();
        engineVideo.currentTime = 0;
      });
    }

    const glbInput = document.getElementById('glb-file-input');
    const modelStatus = document.getElementById('model-status');
    const modelBadge = document.getElementById('model-badge');
    const btnUseSketchfab = document.getElementById('btn-use-sketchfab');

    // Hotspot do Cockpit + HUD Visão do Piloto
    const cockpitHotspot = document.getElementById('cockpit-hotspot');
    const driverPovHud = document.getElementById('driver-pov-hud');
    const btnExitPov = document.getElementById('btn-exit-pov');

    const driverPOV = povCanvas && window.DriverPOVScene ? new window.DriverPOVScene(povCanvas) : null;

    // Motor ativo: 'sketchfab' (AMR23) ou 'three' (Desconstrução do Motor / Fallback / .glb local)
    let activeEngine = 'sketchfab';
    let userLockedThree = false;
    let threeCar = null;
    let isGarageMode = false;
    let isDriverPOV = false;
    let manualGarageBg = null;

    function enterDriverPOV(hitPos) {
      if (isDriverPOV) return;
      isDriverPOV = true;
      document.body.classList.add('pov-active');
      if (cockpitHotspot) cockpitHotspot.classList.add('hidden-spot');

      if (activeEngine === 'sketchfab') {
        sketchfabCar.enterDriverPOV(hitPos);
      } else if (threeCar) {
        threeCar.enterDriverPOV();
      }

      if (driverPovHud) driverPovHud.classList.remove('hidden');
      if (driverPOV) driverPOV.start();
    }

    function exitDriverPOV() {
      if (!isDriverPOV) return;
      isDriverPOV = false;
      document.body.classList.remove('pov-active');
      if (driverPovHud) driverPovHud.classList.add('hidden');
      if (driverPOV) driverPOV.stop();

      sketchfabCar.exitDriverPOV();
      if (threeCar) threeCar.exitDriverPOV();

      updateScrollChoreography();
    }

    function ensureThreeFallback() {
      if (!threeCar && typeof window.AstonMartinCar3D === 'function') {
        threeCar = new window.AstonMartinCar3D(
          canvas,
          (loadedName) => {
            if (modelStatus) modelStatus.textContent = `Modelo ativo: ${loadedName}`;
          },
          () => enterDriverPOV(null)
        );
      }
      return threeCar;
    }

    function switchEngine(mode, skipChoreo) {
      if (activeEngine === mode) return;
      activeEngine = mode;
      const isThree = mode === 'three';
      sketchfabFrame.classList.toggle('hidden', isThree);
      canvas.classList.toggle('hidden', !isThree);
      if (btnUseSketchfab) btnUseSketchfab.classList.toggle('hidden', !userLockedThree);
      sketchfabCar.setActive(!isThree);

      if (isThree) {
        ensureThreeFallback();
        if (loaderOverlay) loaderOverlay.classList.add('loaded');
      }
      if (!skipChoreo) updateScrollChoreography();
    }

    const sketchfabCar = new window.SketchfabCarController(sketchfabFrame, {
      onReady: () => {
        if (loaderOverlay) loaderOverlay.classList.add('loaded');
        if (modelStatus) modelStatus.textContent = 'Sketchfab: AMR23 (Redgrund)';
        updateScrollChoreography();
      },
      onError: (err) => {
        console.warn('Fallback para Three.js local:', err);
        userLockedThree = true;
        if (modelStatus) modelStatus.textContent = 'Modo Offline: AMR25 Three.js';
        if (modelBadge) {
          modelBadge.innerHTML = '<span class="live-dot"></span>AMR25 • MODO OFFLINE';
        }
        switchEngine('three');
      },
      onCockpitDoubleClick: (hitPos) => {
        enterDriverPOV(hitPos);
      }
    });

    setTimeout(() => {
      if (!sketchfabCar.isReady && activeEngine === 'sketchfab') {
        if (loaderOverlay) loaderOverlay.classList.add('loaded');
      }
    }, 9000);

    if (cockpitHotspot) {
      cockpitHotspot.addEventListener('dblclick', (e) => {
        e.preventDefault();
        enterDriverPOV(null);
      });
    }

    if (btnExitPov) {
      btnExitPov.addEventListener('click', () => exitDriverPOV());
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isDriverPOV) {
        exitDriverPOV();
      }
    });

    // Importação opcional de .GLB local
    if (glbInput) {
      glbInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const car = ensureThreeFallback();
        if (!car) return;
        userLockedThree = true;
        if (modelStatus) modelStatus.textContent = `Carregando ${file.name}...`;
        switchEngine('three');
        car.loadGLTFFile(file).catch((err) => {
          console.error(err);
          if (modelStatus) modelStatus.textContent = 'Erro ao ler .GLB (arquivo inválido)';
        });
      });
    }

    if (btnUseSketchfab) {
      btnUseSketchfab.addEventListener('click', () => {
        userLockedThree = false;
        if (modelStatus) modelStatus.textContent = 'Sketchfab: AMR23 (Redgrund)';
        switchEngine('sketchfab');
      });
    }

    const keyframes = [
      {
        yawOffset: 0,
        threeYaw: -0.62,
        pitch: 0.22,
        distFactor: 1.0,
        threeDist: 5.7,
        desktopPan: 0,
        threeOffsetY: 0.42,
        label: 'VISTA: HERO 3/4',
        theme: 'night'
      },
      {
        yawOffset: 0.50,
        threeYaw: -0.35,
        pitch: 0.22,
        distFactor: 0.96,
        threeDist: 5.2,
        desktopPan: -0.95,
        threeOffsetY: 0.35,
        label: 'VISTA: FRONTAL 3/4',
        theme: 'emerald'
      },
      {
        yawOffset: Math.PI * 0.55,
        threeYaw: -Math.PI / 2,
        pitch: 0.10,
        distFactor: 1.08,
        threeDist: 6.1,
        desktopPan: 0.95,
        threeOffsetY: 0.35,
        label: 'VISTA: PERFIL LATERAL',
        theme: 'editorial'
      },
      {
        yawOffset: Math.PI * 1.10,
        threeYaw: -Math.PI,
        pitch: 0.18,
        distFactor: 0.92,
        threeDist: 4.8,
        desktopPan: -0.88,
        threeOffsetY: 0.42,
        label: 'VISTA: TRASEIRA & DIFUSOR',
        theme: 'studio'
      },
      {
        yawOffset: Math.PI * 1.56,
        threeYaw: -Math.PI * 1.42,
        pitch: 0.25,
        distFactor: 1.02,
        threeDist: 5.5,
        desktopPan: 0.92,
        threeOffsetY: 0.35,
        label: 'VISTA: TÚNEL DE VENTO',
        theme: 'studio-silver'
      },
      {
        yawOffset: Math.PI * 2.0,
        threeYaw: -Math.PI * 2.5,
        pitch: 1.36,
        distFactor: 1.15,
        threeDist: 6.3,
        desktopPan: -0.88,
        threeOffsetY: 0.05,
        label: 'VISTA: SUPERIOR AERO',
        theme: 'night'
      }
    ];

    function lerp(a, b, t) {
      return a + (b - a) * t;
    }

    function clamp(v, min, max) {
      return Math.max(min, Math.min(max, v));
    }

    function applyTheme(theme) {
      if (document.body.getAttribute('data-theme') !== theme) {
        document.body.setAttribute('data-theme', theme);
      }
      sketchfabCar.setThemeBackground(theme);
      if (threeCar) threeCar.setThemeLighting(theme);
    }

    function updateEngineUI(progress) {
      const pct = Math.round(progress * 100);
      if (enginePctEl) enginePctEl.textContent = `${pct}%`;
      if (engineProgressFill) engineProgressFill.style.width = `${pct}%`;
      engineParts.forEach((el) => {
        const threshold = parseFloat(el.dataset.threshold || '0.2');
        el.classList.toggle('active', progress >= threshold);
      });
    }

    function updateScrollChoreography() {
      if (isDriverPOV) return;

      const scrollY = window.scrollY;
      const vh = window.innerHeight;
      const isMobile = window.innerWidth <= 960;

      const storyTop = storySection.offsetTop;
      const engineTop = engineSection ? engineSection.offsetTop : Infinity;
      const engineEnd = engineSection ? engineTop + engineSection.offsetHeight - vh * 0.45 : Infinity;
      const garageTop = garageSection.offsetTop;

      const enteringGarage = scrollY + vh * 0.55 >= garageTop;
      const inEngineZone = !enteringGarage && engineSection && scrollY + vh * 0.45 >= engineTop && scrollY < engineEnd + vh * 0.25;

      // Gerencia entrada e saída da Garagem 360°
      if (enteringGarage !== isGarageMode) {
        isGarageMode = enteringGarage;
        webglStage.classList.toggle('interactive', isGarageMode);
        sketchfabCar.setGarageMode(isGarageMode);
        if (threeCar) threeCar.setGarageMode(isGarageMode);

        if (isGarageMode) {
          inEngineActive = false;
          if (engineVideo) engineVideo.classList.remove('active');
          applyTheme(manualGarageBg || 'night');
          if (activeEngine === 'sketchfab') {
            sketchfabCar.setPresetView('hero');
          } else if (threeCar) {
            threeCar.setPresetView('hero');
          }
        }
      }

      const inHero = scrollY < vh * 0.38;
      if (cockpitHotspot) {
        cockpitHotspot.classList.toggle('hidden-spot', !inHero);
      }

      const inStory = scrollY + vh * 0.5 >= storyTop && !inEngineZone && !isGarageMode;
      hud.classList.toggle('visible', inStory);

      if (isGarageMode) {
        hudAngle.textContent = '360° LIVRE';
        return;
      }

      // SEÇÃO DO MOTOR V6 HÍBRIDO: Vídeo 1080p original controlado pelo scroll (desce = desconstroi, sobe = volta ao normal)
      if (inEngineZone) {
        const wasInEngine = inEngineActive;
        inEngineActive = true;
        applyTheme('night');
        if (engineVideo) {
          engineVideo.classList.add('active');
        }

        const span = Math.max(1, engineSection.offsetHeight - vh);
        const rawProgress = clamp((scrollY - engineTop) / span, 0, 1);

        if (engineVideo && Number.isFinite(engineVideo.duration) && engineVideo.duration > 0) {
          targetVideoTime = rawProgress * Math.max(0.05, engineVideo.duration - 0.03);
          if (!wasInEngine) smoothedVideoTime = targetVideoTime;
        }

        updateEngineUI(rawProgress);
        hudAngle.textContent = `MOTOR ${Math.round(rawProgress * 100)}%`;
        return;
      }

      // Fora da zona do motor: oculta vídeo 1080p e retorna ao carro 3D
      inEngineActive = false;
      targetVideoTime = 0;
      if (engineVideo) {
        engineVideo.classList.remove('active');
      }
      updateEngineUI(0);

      // SEÇÕES HERO + HISTÓRIA 3D
      const centers = [
        vh * 0.4,
        ...chapters.map((ch) => ch.offsetTop + ch.offsetHeight * 0.42)
      ];

      let segIndex = 0;
      let segT = 0;

      if (scrollY <= centers[0]) {
        segIndex = 0;
        segT = 0;
      } else if (scrollY >= centers[centers.length - 1]) {
        segIndex = centers.length - 2;
        segT = 1;
      } else {
        for (let i = 0; i < centers.length - 1; i++) {
          if (scrollY >= centers[i] && scrollY <= centers[i + 1]) {
            segIndex = i;
            segT = (scrollY - centers[i]) / Math.max(1, centers[i + 1] - centers[i]);
            break;
          }
        }
      }

      const k0 = keyframes[segIndex];
      const k1 = keyframes[segIndex + 1] || k0;
      const smoothT = segT * segT * (3 - 2 * segT);

      const yawOffset = lerp(k0.yawOffset, k1.yawOffset, smoothT);
      const pitch = lerp(k0.pitch, k1.pitch, smoothT);
      const distFactor = lerp(k0.distFactor, k1.distFactor, smoothT);
      const panRight = isMobile ? 0 : lerp(k0.desktopPan, k1.desktopPan, smoothT);

      if (activeEngine === 'sketchfab') {
        sketchfabCar.setCameraTarget({ yawOffset, pitch, distFactor, panRight });
      } else if (threeCar) {
        threeCar.setCameraTarget({
          yaw: lerp(k0.threeYaw, k1.threeYaw, smoothT),
          pitch,
          dist: lerp(k0.threeDist, k1.threeDist, smoothT),
          offsetX: -panRight,
          offsetY: lerp(k0.threeOffsetY, k1.threeOffsetY, smoothT)
        });
      }

      const deg = Math.round(((Math.abs(yawOffset) * 180) / Math.PI) % 360);
      hudAngle.textContent = String(deg).padStart(3, '0') + '°';

      const storyProgress = clamp(
        (scrollY - centers[1]) / Math.max(1, centers[centers.length - 1] - centers[1]),
        0,
        1
      );
      hudFill.style.height = `${(storyProgress * 100).toFixed(1)}%`;

      const activeKeyframeIndex = smoothT > 0.5 ? segIndex + 1 : segIndex;
      const activeChapterIdx = activeKeyframeIndex - 1;

      chapters.forEach((ch, idx) => {
        ch.classList.toggle('active', idx === activeChapterIdx);
      });

      hudDots.forEach((dot, idx) => {
        dot.classList.toggle('active', idx === activeChapterIdx);
      });

      const currentKf = keyframes[activeKeyframeIndex];
      if (currentKf) {
        applyTheme(currentKf.theme);
        hudViewLabel.textContent = currentKf.label;
      }
    }

    let ticking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          requestAnimationFrame(() => {
            updateScrollChoreography();
            ticking = false;
          });
          ticking = true;
        }
      },
      { passive: true }
    );

    window.addEventListener('resize', updateScrollChoreography);
    updateScrollChoreography();

    hudDots.forEach((dot) => {
      dot.addEventListener('click', () => {
        const idx = Number(dot.dataset.chapter);
        if (chapters[idx]) {
          chapters[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    });

    const bgBtns = Array.from(document.querySelectorAll('.bg-btn'));
    bgBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        bgBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        manualGarageBg = btn.dataset.bg;
        applyTheme(manualGarageBg);
      });
    });

    const angleBtns = Array.from(document.querySelectorAll('.angle-btn'));
    angleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        angleBtns.forEach((b) => b.classList.remove('active'));
        if (btn.dataset.preset !== 'hero') {
          btn.classList.add('active');
        }
        if (activeEngine === 'sketchfab') {
          sketchfabCar.setPresetView(btn.dataset.preset);
        } else if (threeCar) {
          threeCar.setPresetView(btn.dataset.preset);
        }
      });
    });

    // Loop contínuo para scrub suave do vídeo 1080p bidirecional (desce/sobe)
    function scrubVideoLoop() {
      if (inEngineActive && engineVideo && engineVideo.readyState >= 2) {
        smoothedVideoTime += (targetVideoTime - smoothedVideoTime) * 0.22;
        if (!engineVideo.seeking && Math.abs(engineVideo.currentTime - smoothedVideoTime) > 0.012) {
          engineVideo.currentTime = smoothedVideoTime;
        }
      }
      requestAnimationFrame(scrubVideoLoop);
    }
    requestAnimationFrame(scrubVideoLoop);

    const speedEl = document.querySelector('.tel-number[data-count]');
    if (speedEl) {
      const targetVal = parseFloat(speedEl.dataset.count);
      const start = performance.now();
      const duration = 1400;

      function animateCounter(now) {
        const p = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        speedEl.textContent = (targetVal * eased).toFixed(1);
        if (p < 1) requestAnimationFrame(animateCounter);
      }
      requestAnimationFrame(animateCounter);
    }
  });
})();
