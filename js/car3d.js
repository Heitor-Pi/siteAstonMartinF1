/* ==========================================================================
   ASTON MARTIN ARAMCO F1 — MOTOR 3D FIEL À AMR24/AMR25 + LOADER .GLB
   ========================================================================== */

(function (global) {
  'use strict';

  if (typeof THREE === 'undefined') {
    console.error('Three.js não foi carregado.');
    return;
  }

  class AstonMartinCar3D {
    constructor(canvas, onModelChange, onCockpitDoubleClick) {
      this.canvas = canvas;
      this.onModelChange = onModelChange || function () {};
      this.onCockpitDoubleClick = onCockpitDoubleClick || function () {};

      this.modelContainer = new THREE.Group();
      this.proceduralGroup = new THREE.Group();
      this.customGlbGroup = null;

      this.wheels = [];
      this.tireSidewalls = [];
      this.drsFlap = null;
      this.rainLightMesh = null;
      this.heroLaserStrip = null;

      this.drsOpen = false;
      this.drsAngle = 0;
      this.tireCompound = 'medium'; // Padrão amarelo P ZERO como nas fotos de referência!

      this.isGarageMode = false;
      this.isDriverPOV = false;
      this.isAccelerating = false;
      this.povAngleStep = 0;
      this.povHeightOffset = 0;
      this.povHeadTarget = { yaw: 0, pitch: 0 };
      this.povHeadCurrent = { yaw: 0, pitch: 0 };
      this.helmetMesh = null;
      this.visorMesh = null;

      // Controle de desconstrução (Exploded View do Motor V6 Híbrido)
      this.targetExplode = 0;
      this.currentExplode = 0;
      this.explodeParts = {
        upperShell: new THREE.Group(),
        frontWing: new THREE.Group(),
        rearWing: new THREE.Group(),
        powerUnit: new THREE.Group(),
        wheelEntries: [],
        batteryGlowMats: [],
        engineGlowMats: []
      };

      this.isDragging = false;
      this.prevPointer = { x: 0, y: 0 };
      this.raycaster = new THREE.Raycaster();

      this.targetCam = { yaw: -0.62, pitch: 0.20, dist: 5.7, offsetX: 0, offsetY: 0.38 };
      this.currentCam = { yaw: -0.62, pitch: 0.20, dist: 5.7, offsetX: 0, offsetY: 0.38 };

      this.clock = new THREE.Clock();

      this._initRenderer();
      this._initSceneAndLights();
      this._buildAuthenticAMR25();
      this._initLoaders();
      this._bindEvents();
      this._animate();
    }

    _initRenderer() {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.28;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
    }

    _createStudioEnvMap() {
      const envCanvas = document.createElement('canvas');
      envCanvas.width = 512;
      envCanvas.height = 256;
      const ctx = envCanvas.getContext('2d');

      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.24, '#cbe6de');
      grad.addColorStop(0.49, '#082923');
      grad.addColorStop(0.55, '#04120f');
      grad.addColorStop(1, '#010504');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);

      // Faixas de luz de estúdio (como nas fotos de garagem da Aston Martin)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(30, 18, 170, 22);
      ctx.fillRect(270, 22, 190, 20);
      ctx.fillStyle = 'rgba(130, 235, 210, 0.45)';
      ctx.fillRect(100, 74, 300, 12);

      const tex = new THREE.CanvasTexture(envCanvas);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.encoding = THREE.sRGBEncoding;

      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        pmrem.compileEquirectangularShader();
        const envRT = pmrem.fromEquirectangular(tex);
        tex.dispose();
        pmrem.dispose();
        return envRT.texture;
      } catch (e) {
        return tex;
      }
    }

    _initSceneAndLights() {
      this.scene = new THREE.Scene();
      this.scene.environment = this._createStudioEnvMap();

      this.camera = new THREE.PerspectiveCamera(
        37,
        window.innerWidth / window.innerHeight,
        0.1,
        100
      );

      const ambient = new THREE.HemisphereLight(0xe6faf4, 0x061310, 0.9);
      this.scene.add(ambient);

      this.keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
      this.keyLight.position.set(5.5, 9, 6);
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 25;
      const d = 4.4;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0004;
      this.scene.add(this.keyLight);

      const rimLight = new THREE.DirectionalLight(0x88ffe3, 1.35);
      rimLight.position.set(-6, 3.8, -5);
      this.scene.add(rimLight);

      const fillLight = new THREE.DirectionalLight(0xd8f8ef, 0.8);
      fillLight.position.set(0, 2.5, -7);
      this.scene.add(fillLight);

      const shadowGeo = new THREE.PlaneGeometry(18, 18);
      const shadowMat = new THREE.ShadowMaterial({ opacity: 0.5 });
      const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.receiveShadow = true;
      this.scene.add(shadowPlane);

      // Feixes luminosos no piso da garagem (referência da foto 1 e 4)
      const stripGeo = new THREE.PlaneGeometry(0.05, 9.5);
      const stripMat = new THREE.MeshBasicMaterial({
        color: 0xcedc00,
        transparent: true,
        opacity: 0.42
      });
      this.heroLaserStrip = new THREE.Group();
      const leftStrip = new THREE.Mesh(stripGeo, stripMat);
      leftStrip.rotation.x = -Math.PI / 2;
      leftStrip.position.set(-1.18, 0.004, 0);
      const rightStrip = leftStrip.clone();
      rightStrip.position.x = 1.18;
      this.heroLaserStrip.add(leftStrip, rightStrip);
      this.scene.add(this.heroLaserStrip);

      this.scene.add(this.modelContainer);
      this.modelContainer.add(this.proceduralGroup);
    }

    // ========================================================================
    // TEXTURAS PROCEDURAIS BASEADAS NAS 5 FOTOS OFICIAIS (AMR24 / AMR25)
    // ========================================================================
    _makeCanvasTex(w, h, drawFn) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      drawFn(ctx, w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 8;
      return tex;
    }

    _createCarbonTexture() {
      return this._makeCanvasTex(64, 64, (ctx, w, h) => {
        ctx.fillStyle = '#121514';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 8) {
          for (let x = 0; x < w; x += 8) {
            ctx.fillStyle = (x + y) % 16 === 0 ? '#1d2220' : '#0e1110';
            ctx.fillRect(x, y, 4, 4);
            ctx.fillRect(x + 4, y + 4, 4, 4);
          }
        }
      });
    }

    _createNoseTopTexture() {
      return this._makeCanvasTex(512, 1024, (ctx, w, h) => {
        // Verde metálico Aston Martin
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, '#003e36');
        grad.addColorStop(0.5, '#006a5c');
        grad.addColorStop(1, '#003e36');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Frisos laterais verde-lima no bico
        ctx.fillStyle = '#cedc00';
        ctx.fillRect(28, 80, 10, h - 180);
        ctx.fillRect(w - 38, 80, 10, h - 180);

        // Patrocinadores ao longo do bico (fiel à foto 2 de topo!)
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const drawLabel = (text, y, font, color = '#ffffff') => {
          ctx.fillStyle = color;
          ctx.font = font;
          ctx.fillText(text, w / 2, y);
        };

        drawLabel('cognizant', 175, '700 32px Arial, sans-serif');
        drawLabel('MAADEN', 260, '700 24px Arial, sans-serif', '#d7ece6');
        drawLabel('NexGen', 475, '700 28px Arial, sans-serif');
        drawLabel('xerox', 560, '700 30px Arial, sans-serif');
        drawLabel('NetApp', 645, '700 26px Arial, sans-serif');

        // Faixa Pirelli
        ctx.fillStyle = '#ffd000';
        ctx.fillRect(w / 2 - 58, 708, 116, 26);
        drawLabel('PIRELLI', 722, '900 18px Arial, sans-serif', '#111111');

        // Logo V Valvoline (vermelho/azul)
        ctx.fillStyle = '#e52521';
        ctx.beginPath();
        ctx.moveTo(w / 2 - 42, 765);
        ctx.lineTo(w / 2, 835);
        ctx.lineTo(w / 2 - 14, 835);
        ctx.lineTo(w / 2 - 54, 765);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#009fe3';
        ctx.beginPath();
        ctx.moveTo(w / 2 + 42, 765);
        ctx.lineTo(w / 2, 835);
        ctx.lineTo(w / 2 + 14, 835);
        ctx.lineTo(w / 2 + 54, 765);
        ctx.closePath();
        ctx.fill();

        // Asas Aston Martin na ponta do bico
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(w / 2 - 60, 895);
        ctx.lineTo(w / 2 + 60, 895);
        ctx.lineTo(w / 2 + 45, 915);
        ctx.lineTo(w / 2 - 45, 915);
        ctx.closePath();
        ctx.fill();
      });
    }

    _createSidepodTexture(mirrored) {
      return this._makeCanvasTex(1024, 512, (ctx, w, h) => {
        // Parte superior verde Aston Martin + parte inferior carbono exposto
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#00685a');
        grad.addColorStop(0.55, '#004c41');
        grad.addColorStop(0.72, '#131817');
        grad.addColorStop(1, '#0c0f0e');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Linha verde-lima acompanhando o undercut (como na foto 1 e 4)
        ctx.strokeStyle = '#cedc00';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(40, 290);
        ctx.quadraticCurveTo(w * 0.45, 340, w - 40, 275);
        ctx.stroke();

        // Textos: aramco, BOSS, SentinelOne
        ctx.save();
        if (mirrored) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = '800 88px Arial, sans-serif';
        ctx.fillText('aramco', w * 0.52, 265);

        ctx.font = '800 44px Arial, sans-serif';
        ctx.fillText('BOSS', w * 0.28, 175);

        ctx.font = '600 22px Arial, sans-serif';
        ctx.fillText('SentinelOne', w * 0.68, 165);
        ctx.restore();
      });
    }

    _createEngineCoverTexture() {
      return this._makeCanvasTex(1024, 512, (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#006d5e');
        grad.addColorStop(0.6, '#004d42');
        grad.addColorStop(1, '#101514');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Brânquias de refrigeração (como na foto 4!)
        ctx.fillStyle = '#071210';
        for (let i = 0; i < 12; i++) {
          ctx.fillRect(360 + i * 24, 240, 10, 62);
        }

        // Friso superior verde-lima
        ctx.fillStyle = '#cedc00';
        ctx.fillRect(140, 32, 740, 10);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = '700 42px Arial, sans-serif';
        ctx.fillText('ASTON MARTIN', w * 0.52, 165);

        ctx.font = '700 32px Arial, sans-serif';
        ctx.fillText('Valvoline', w * 0.56, 370);
      });
    }

    _createRearWingFlapTexture() {
      return this._makeCanvasTex(512, 256, (ctx, w, h) => {
        // Degradê icônico verde-esmeralda -> azul ciano da asa traseira Aramco (fotos 1, 2, 4, 5!)
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, '#00b894');
        grad.addColorStop(0.5, '#00b4d8');
        grad.addColorStop(1, '#0077b6');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 94px Arial, sans-serif';
        ctx.fillText('aramco', w / 2, h / 2 + 4);
      });
    }

    _createEndplateTexture(text) {
      return this._makeCanvasTex(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#141817';
        ctx.fillRect(0, 0, w, h);

        // Friso verde-lima na borda
        ctx.fillStyle = '#cedc00';
        ctx.fillRect(0, 0, w, 12);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 62px Arial, sans-serif';
        ctx.fillText(text, w / 2, h / 2);
      });
    }

    _createTireSidewallTexture(compoundColor) {
      return this._makeCanvasTex(512, 512, (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;

        ctx.fillStyle = '#151717';
        ctx.fillRect(0, 0, w, h);

        // Anéis curvos Pirelli P ZERO (como nas fotos 1, 3, 4, 5)
        ctx.strokeStyle = compoundColor;
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(cx, cy, 206, -0.85, 0.85);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, 206, Math.PI - 0.85, Math.PI + 0.85);
        ctx.stroke();

        // Texto PIRELLI / P ZERO
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = compoundColor;
        ctx.textAlign = 'center';
        ctx.font = '900 32px Arial, sans-serif';
        ctx.fillText('PIRELLI', 0, -196);
        ctx.fillText('P ZERO', 0, 218);
        ctx.restore();
      });
    }

    // ========================================================================
    // GERADOR DE SUPERFÍCIE LOFTADA ORGÂNICA (SEM BLOCOS QUADRADOS!)
    // ========================================================================
    _buildLoftedMesh(sections, radialSegs, material) {
      const positions = [];
      const uvs = [];
      const indices = [];

      const ringCount = sections.length;
      const vertsPerRing = radialSegs + 1;

      for (let i = 0; i < ringCount; i++) {
        const s = sections[i];
        const v = i / (ringCount - 1);

        for (let j = 0; j <= radialSegs; j++) {
          const u = j / radialSegs;
          const theta = u * Math.PI * 2;
          let cosT = Math.cos(theta);
          let sinT = Math.sin(theta);

          // Achatamento do fundo e perfil aerodinâmico superior
          if (sinT < 0 && s.flatBottom) {
            sinT *= 0.35;
          }
          if (sinT > 0 && s.topCrown) {
            cosT *= 1.0 - 0.12 * sinT;
          }

          const x = s.cx + cosT * s.rx;
          const y = s.cy + sinT * s.ry;
          const z = s.z;

          positions.push(x, y, z);
          uvs.push(u, v);
        }
      }

      for (let i = 0; i < ringCount - 1; i++) {
        for (let j = 0; j < radialSegs; j++) {
          const a = i * vertsPerRing + j;
          const b = (i + 1) * vertsPerRing + j;
          const c = (i + 1) * vertsPerRing + (j + 1);
          const d = i * vertsPerRing + (j + 1);

          indices.push(a, b, d);
          indices.push(b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    // ========================================================================
    // CONSTRUÇÃO DA ASTON MARTIN AMR24 / AMR25
    // ========================================================================
    _buildAuthenticAMR25() {
      const carbonTex = this._createCarbonTexture();
      carbonTex.wrapS = THREE.RepeatWrapping;
      carbonTex.wrapT = THREE.RepeatWrapping;
      carbonTex.repeat.set(6, 6);

      const matGreen = new THREE.MeshPhysicalMaterial({
        color: 0x005b4e,
        metalness: 0.62,
        roughness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1
      });

      const matGreenDark = new THREE.MeshPhysicalMaterial({
        color: 0x00372f,
        metalness: 0.5,
        roughness: 0.28,
        clearcoat: 0.85
      });

      const matCarbon = new THREE.MeshStandardMaterial({
        map: carbonTex,
        color: 0xffffff,
        metalness: 0.28,
        roughness: 0.45
      });

      const matLime = new THREE.MeshStandardMaterial({
        color: 0xcedc00,
        emissive: 0x2c3300,
        emissiveIntensity: 0.25,
        metalness: 0.2,
        roughness: 0.3
      });

      const matNoseLivery = new THREE.MeshPhysicalMaterial({
        map: this._createNoseTopTexture(),
        metalness: 0.48,
        roughness: 0.22,
        clearcoat: 1.0
      });

      const { upperShell, frontWing, rearWing, powerUnit } = this.explodeParts;
      this.proceduralGroup.add(upperShell, frontWing, rearWing, powerUnit);

      // 1. MONOCOQUE E BICO LONGO ESCULPIDO (LOFTED -> sobe na desconstrução)
      const chassisSections = [
        { z: -0.35, cx: 0, cy: 0.38, rx: 0.28, ry: 0.26, flatBottom: true, topCrown: true },
        { z:  0.15, cx: 0, cy: 0.39, rx: 0.27, ry: 0.25, flatBottom: true, topCrown: true },
        { z:  0.65, cx: 0, cy: 0.38, rx: 0.23, ry: 0.21, flatBottom: true, topCrown: true },
        { z:  1.20, cx: 0, cy: 0.33, rx: 0.18, ry: 0.15, flatBottom: true, topCrown: true },
        { z:  1.75, cx: 0, cy: 0.27, rx: 0.14, ry: 0.10, flatBottom: true, topCrown: true },
        { z:  2.25, cx: 0, cy: 0.20, rx: 0.11, ry: 0.065, flatBottom: true, topCrown: true },
        { z:  2.66, cx: 0, cy: 0.135, rx: 0.065, ry: 0.032, flatBottom: true, topCrown: true },
        { z:  2.74, cx: 0, cy: 0.125, rx: 0.015, ry: 0.012, flatBottom: true }
      ];
      const noseHull = this._buildLoftedMesh(chassisSections, 24, matGreen);
      upperShell.add(noseHull);

      // Faixa superior texturizada do bico com todos os patrocinadores da foto 2
      const noseStripGeo = new THREE.PlaneGeometry(0.24, 2.02, 4, 20);
      noseStripGeo.rotateX(-Math.PI / 2);
      const posAttr = noseStripGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const zLocal = posAttr.getZ(i); // -1.01 .. +1.01
        const worldZ = 1.66 + zLocal;
        const t = (worldZ - 0.65) / (2.66 - 0.65);
        const yCurve = 0.59 - t * 0.415 - Math.sin(t * Math.PI) * 0.018;
        const xScale = 1.0 - t * 0.52;
        posAttr.setX(i, posAttr.getX(i) * xScale);
        posAttr.setY(i, yCurve);
      }
      noseStripGeo.computeVertexNormals();
      const noseLiveryMesh = new THREE.Mesh(noseStripGeo, matNoseLivery);
      noseLiveryMesh.position.z = 1.66;
      upperShell.add(noseLiveryMesh);

      // 2. SIDEPODS ESCULPIDOS COM UNDERCUT & DOWNWASH (LOFTED -> sobem na desconstrução)
      [-1, 1].forEach((side) => {
        const sidepodMat = new THREE.MeshPhysicalMaterial({
          map: this._createSidepodTexture(side < 0),
          metalness: 0.45,
          roughness: 0.24,
          clearcoat: 0.95
        });

        const podSections = [
          { z:  0.54, cx: side * 0.50, cy: 0.36, rx: 0.24, ry: 0.14, flatBottom: true },
          { z:  0.30, cx: side * 0.54, cy: 0.37, rx: 0.27, ry: 0.17, flatBottom: true },
          { z: -0.15, cx: side * 0.52, cy: 0.35, rx: 0.26, ry: 0.17, flatBottom: true },
          { z: -0.70, cx: side * 0.44, cy: 0.30, rx: 0.22, ry: 0.15, flatBottom: true },
          { z: -1.25, cx: side * 0.30, cy: 0.25, rx: 0.15, ry: 0.12, flatBottom: true },
          { z: -1.70, cx: side * 0.16, cy: 0.23, rx: 0.06, ry: 0.07, flatBottom: true }
        ];
        const podMesh = this._buildLoftedMesh(podSections, 22, sidepodMat);
        upperShell.add(podMesh);

        // Entrada de ar escura (radiador) com lábio superior avançado ("overbite")
        const intake = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.06), matCarbon);
        intake.position.set(side * 0.51, 0.34, 0.53);
        upperShell.add(intake);

        // Espelho retrovisor aerodinâmico com suporte duplo
        const mirrorStay = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.05), matCarbon);
        mirrorStay.position.set(side * 0.49, 0.57, 0.50);
        const mirrorPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.08), matGreen);
        mirrorPod.position.set(side * 0.62, 0.59, 0.50);
        upperShell.add(mirrorStay, mirrorPod);
      });

      // 3. COBERTURA DO MOTOR, AIRBOX & SHARK FIN (LOFTED -> sobe revelando o V6)
      const matEngine = new THREE.MeshPhysicalMaterial({
        map: this._createEngineCoverTexture(),
        metalness: 0.5,
        roughness: 0.24,
        clearcoat: 0.95
      });

      const engineSections = [
        { z:  0.02, cx: 0, cy: 0.58, rx: 0.24, ry: 0.24, topCrown: true },
        { z: -0.35, cx: 0, cy: 0.57, rx: 0.25, ry: 0.25, topCrown: true },
        { z: -0.85, cx: 0, cy: 0.48, rx: 0.21, ry: 0.22, topCrown: true },
        { z: -1.40, cx: 0, cy: 0.38, rx: 0.14, ry: 0.16, topCrown: true },
        { z: -1.90, cx: 0, cy: 0.31, rx: 0.07, ry: 0.09, topCrown: true }
      ];
      const engineHull = this._buildLoftedMesh(engineSections, 22, matEngine);
      upperShell.add(engineHull);

      // Abertura do airbox (roll hoop) + T-Cam no topo
      const airboxRim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.16), matGreenDark);
      airboxRim.position.set(0, 0.72, -0.02);
      const airboxHole = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.17, 0.06), matCarbon);
      airboxHole.position.set(0, 0.72, 0.05);
      const tCamPost = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.10, 0.06), matCarbon);
      tCamPost.position.set(0, 0.89, -0.06);
      const tCamBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.05), matLime);
      tCamBar.position.set(0, 0.94, -0.06);
      upperShell.add(airboxRim, airboxHole, tCamPost, tCamBar);

      // Barbatana dorsal (Shark Fin)
      const finShape = new THREE.Shape();
      finShape.moveTo(0, 0);
      finShape.lineTo(1.45, 0);
      finShape.lineTo(1.45, 0.30);
      finShape.lineTo(0.25, 0.14);
      finShape.closePath();
      const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.016, bevelEnabled: false });
      finGeo.rotateY(Math.PI / 2);
      const sharkFin = new THREE.Mesh(finGeo, matGreenDark);
      sharkFin.position.set(-0.008, 0.56, -1.75);
      upperShell.add(sharkFin);

      // 4. ASSOALHO VENTURI + BORDAS ESCULPIDAS + DIFUSOR
      const floorShape = new THREE.Shape();
      floorShape.moveTo(0, 1.15);
      floorShape.lineTo(0.45, 0.98);
      floorShape.lineTo(0.84, 0.65);
      floorShape.lineTo(0.84, -1.25);
      floorShape.lineTo(0.58, -2.18);
      floorShape.lineTo(0, -2.26);
      floorShape.lineTo(-0.58, -2.18);
      floorShape.lineTo(-0.84, -1.25);
      floorShape.lineTo(-0.84, 0.65);
      floorShape.lineTo(-0.45, 0.98);
      floorShape.closePath();

      const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
        depth: 0.028,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2
      });
      floorGeo.rotateX(Math.PI / 2);
      const floorMesh = new THREE.Mesh(floorGeo, matCarbon);
      floorMesh.position.y = 0.08;
      floorMesh.castShadow = true;
      floorMesh.receiveShadow = true;
      this.proceduralGroup.add(floorMesh);

      // Filetes de borda de assoalho + texto cognizant na frente do assoalho
      [-1, 1].forEach((side) => {
        const edgeLime = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 1.95), matLime);
        edgeLime.position.set(side * 0.835, 0.082, -0.30);
        this.proceduralGroup.add(edgeLime);
      });

      // Difusor traseiro multi-aletas
      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.42), matCarbon);
      diffuser.position.set(0, 0.18, -2.22);
      diffuser.rotation.x = -0.28;
      this.proceduralGroup.add(diffuser);
      [-0.38, -0.19, 0.19, 0.38].forEach((xPos) => {
        const strake = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.18, 0.42), matCarbon);
        strake.position.set(xPos, 0.16, -2.24);
        this.proceduralGroup.add(strake);
      });

      // 5. COCKPIT, HALO & CAPACETE DO PILOTO (sobe junto com a carenagem superior)
      const cockpitHole = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.72), matCarbon);
      cockpitHole.position.set(0, 0.56, 0.22);
      upperShell.add(cockpitHole);

      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.142, 22, 18),
        new THREE.MeshPhysicalMaterial({
          color: 0x0b4b8c,
          metalness: 0.65,
          roughness: 0.14,
          clearcoat: 1.0
        })
      );
      helmet.position.set(0, 0.61, 0.12);
      this.helmetMesh = helmet;
      upperShell.add(helmet);

      const visor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.145, 0.06, 20, 1, true, -Math.PI / 3, (2 * Math.PI) / 3),
        new THREE.MeshPhysicalMaterial({ color: 0x050808, metalness: 0.92, roughness: 0.08, clearcoat: 1 })
      );
      visor.position.set(0, 0.62, 0.13);
      this.visorMesh = visor;
      upperShell.add(visor);

      // Halo em curva
      [
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.57, 0.68),
          new THREE.Vector3(-0.22, 0.66, 0.36),
          new THREE.Vector3(-0.24, 0.62, -0.02)
        ]),
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.57, 0.68),
          new THREE.Vector3(0.22, 0.66, 0.36),
          new THREE.Vector3(0.24, 0.62, -0.02)
        ]),
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.45, 0.68),
          new THREE.Vector3(0, 0.58, 0.67)
        ])
      ].forEach((curve) => {
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.025, 8, false), matCarbon);
        tube.castShadow = true;
        upperShell.add(tube);
      });

      // 6. ASA DIANTEIRA VARRIDA (SWEPT BACK -> desliza para frente na desconstrução)
      const fwGroup = frontWing;
      fwGroup.position.set(0, 0.09, 2.48);

      const fwTex = this._makeCanvasTex(1024, 256, (ctx, w, h) => {
        ctx.fillStyle = '#141817';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#005b4e';
        ctx.fillRect(0, 0, w, 46);
        ctx.fillStyle = '#cedc00';
        ctx.fillRect(0, 46, w, 8);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = '800 54px Arial, sans-serif';
        ctx.fillText('aramco', w * 0.24, 145);
        ctx.fillText('aramco', w * 0.76, 145);
        ctx.font = '700 34px Arial, sans-serif';
        ctx.fillText('cognizant', w * 0.22, 222);
        ctx.fillText('cognizant', w * 0.78, 222);
      });
      const matFw = new THREE.MeshPhysicalMaterial({
        map: fwTex,
        metalness: 0.3,
        roughness: 0.3,
        clearcoat: 0.75
      });

      // Perfil da asa varrida para trás (conforme visto de cima na foto 2!)
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0.26);
      wingShape.quadraticCurveTo(0.45, 0.14, 0.96, -0.02);
      wingShape.lineTo(0.96, -0.44);
      wingShape.quadraticCurveTo(0.45, -0.26, 0, -0.14);
      wingShape.quadraticCurveTo(-0.45, -0.26, -0.96, -0.44);
      wingShape.lineTo(-0.96, -0.02);
      wingShape.quadraticCurveTo(-0.45, 0.14, 0, 0.26);

      const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.02,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.005,
        bevelSegments: 2
      });
      wingGeo.rotateX(Math.PI / 2);

      // Mapeia UVs planares na asa dianteira para o texto aramco/cognizant aparecer limpo
      const fwPos = wingGeo.attributes.position;
      const fwUv = wingGeo.attributes.uv;
      for (let i = 0; i < fwPos.count; i++) {
        const u = (fwPos.getX(i) + 0.96) / 1.92;
        const v = (fwPos.getZ(i) + 0.44) / 0.70;
        fwUv.setXY(i, u, 1 - v);
      }

      const mainWing = new THREE.Mesh(wingGeo, matFw);
      mainWing.rotation.x = 0.08;
      mainWing.castShadow = true;
      fwGroup.add(mainWing);

      // Endplates dianteiros curvos com AVA TRADE
      const fwEndplateMat = new THREE.MeshPhysicalMaterial({
        map: this._createEndplateTexture('AVA TRADE'),
        metalness: 0.25,
        roughness: 0.35,
        clearcoat: 0.65
      });
      [-1, 1].forEach((side) => {
        const epShape = new THREE.Shape();
        epShape.moveTo(0, 0);
        epShape.lineTo(0.48, 0);
        epShape.lineTo(0.36, 0.28);
        epShape.quadraticCurveTo(0.12, 0.24, 0, 0.06);
        epShape.closePath();

        const epGeo = new THREE.ExtrudeGeometry(epShape, { depth: 0.024, bevelEnabled: false });
        epGeo.rotateY(Math.PI / 2);
        const ep = new THREE.Mesh(epGeo, fwEndplateMat);
        ep.position.set(side * 0.955, -0.01, 0.04);
        ep.rotation.z = side * -0.10;
        ep.castShadow = true;
        fwGroup.add(ep);
      });

      // (fwGroup já adicionado via this.explodeParts.frontWing)

      // Endplates traseiros com coinbase / Valvoline (foto 5) -> move com rearWing
      const rwGroup = rearWing;
      rwGroup.position.set(0, 0.85, -2.28);

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.46, 0.24), matCarbon);
      pylon.position.set(0, -0.22, 0.06);
      rwGroup.add(pylon);

      const beamWing = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.18), matCarbon);
      beamWing.position.set(0, -0.40, 0.02);
      beamWing.rotation.x = 0.22;
      rwGroup.add(beamWing);

      const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.028, 0.25), matCarbon);
      rwMain.position.set(0, -0.02, 0.04);
      rwMain.rotation.x = 0.24;
      rwMain.castShadow = true;
      rwGroup.add(rwMain);

      // Flap móvel do DRS com o degradê verde-ciano e logo aramco (fotos 1, 2, 4, 5)
      const matDrsFlap = new THREE.MeshPhysicalMaterial({
        map: this._createRearWingFlapTexture(),
        metalness: 0.35,
        roughness: 0.24,
        clearcoat: 0.9
      });
      this.drsFlap = new THREE.Group();
      this.drsFlap.position.set(0, 0.10, -0.10);
      const drsBlade = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.024, 0.21), matDrsFlap);
      drsBlade.position.set(0, 0, 0.05);
      drsBlade.rotation.x = 0.58;
      this.drsFlap.add(drsBlade);
      rwGroup.add(this.drsFlap);

      // Endplates traseiros com coinbase / Valvoline (foto 5)
      const rwEpLeftMat = new THREE.MeshPhysicalMaterial({
        map: this._createEndplateTexture('coinbase'),
        metalness: 0.25,
        roughness: 0.35
      });
      const rwEpRightMat = new THREE.MeshPhysicalMaterial({
        map: this._createEndplateTexture('Valvoline'),
        metalness: 0.25,
        roughness: 0.35
      });

      [-1, 1].forEach((side) => {
        const rep = new THREE.Mesh(
          new THREE.BoxGeometry(0.026, 0.52, 0.38),
          side > 0 ? rwEpLeftMat : rwEpRightMat
        );
        rep.position.set(side * 0.53, -0.16, -0.02);
        rep.castShadow = true;
        rwGroup.add(rep);
      });

      // (rwGroup já adicionado via this.explodeParts.rearWing)

      // Luz traseira LED pulsante + escapamento central
      const crashBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.34), matCarbon);
      crashBox.position.set(0, 0.31, -2.35);
      this.proceduralGroup.add(crashBox);

      this.rainLightMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.11, 0.03),
        new THREE.MeshStandardMaterial({
          color: 0xff1e1e,
          emissive: 0xff0000,
          emissiveIntensity: 2.2,
          roughness: 0.2
        })
      );
      this.rainLightMesh.position.set(0, 0.31, -2.52);
      this.proceduralGroup.add(this.rainLightMesh);

      const exhaust = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.22, 16),
        new THREE.MeshStandardMaterial({ color: 0x4b5250, metalness: 0.9, roughness: 0.25 })
      );
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(0, 0.42, -2.26);
      this.proceduralGroup.add(exhaust);

      // 8. PNEUS PIRELLI P ZERO CURVOS (LATHE) + DISCOS DE FREIO EXPOSTOS + SUSPENSÃO
      this._buildTireLatheAssembly(0.84, 0.36, 1.72, 0.34, matCarbon, matGreen, matLime);
      this._buildTireLatheAssembly(-0.84, 0.36, 1.72, 0.34, matCarbon, matGreen, matLime);
      this._buildTireLatheAssembly(0.84, 0.36, -1.62, 0.42, matCarbon, matGreen, matLime);
      this._buildTireLatheAssembly(-0.84, 0.36, -1.62, 0.42, matCarbon, matGreen, matLime);

      // 9. UNIDADE DE POTÊNCIA V6 TURBO HÍBRIDA INTERNA (revelada ao scrollar)
      this._buildPowerUnit(powerUnit, matCarbon, matGreenDark);
    }

    _buildPowerUnit(powerUnit, matCarbon, matGreenDark) {
      const matAlum = new THREE.MeshStandardMaterial({
        color: 0xbac4c1,
        metalness: 0.88,
        roughness: 0.24
      });

      const matDarkMetal = new THREE.MeshStandardMaterial({
        color: 0x3b4240,
        metalness: 0.82,
        roughness: 0.32
      });

      const matTitaniumExhaust = new THREE.MeshStandardMaterial({
        color: 0xc99c62,
        metalness: 0.90,
        roughness: 0.22
      });

      const matEngineGlow = new THREE.MeshStandardMaterial({
        color: 0x2a2d2c,
        emissive: 0xff6a00,
        emissiveIntensity: 0.15,
        metalness: 0.7,
        roughness: 0.3
      });
      this.explodeParts.engineGlowMats.push(matEngineGlow);

      const matBatteryCore = new THREE.MeshStandardMaterial({
        color: 0x0c2438,
        emissive: 0x008cff,
        emissiveIntensity: 0.35,
        metalness: 0.5,
        roughness: 0.3
      });

      const matBatteryWire = new THREE.MeshBasicMaterial({
        color: 0x22c8ff,
        wireframe: true,
        transparent: true,
        opacity: 0.45
      });
      this.explodeParts.batteryGlowMats.push(matBatteryCore, matBatteryWire);

      // 1. BATERIA HÍBRIDA ERS & MGU-K HOLOGRÁFICA AZUL (parte frontal do chassi, como no vídeo!)
      const batteryBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.20, 0.68), matBatteryCore);
      batteryBox.position.set(0, 0.24, 0.52);
      const batteryCage = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.22, 0.70), matBatteryWire);
      batteryCage.position.copy(batteryBox.position);
      powerUnit.add(batteryBox, batteryCage);

      // Módulo frontal MGU-K + cabos de alta tensão azuis
      const mguk = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.26, 16), matBatteryCore);
      mguk.rotation.x = Math.PI / 2;
      mguk.position.set(0.11, 0.22, 0.12);
      const mgukWire = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.27, 12), matBatteryWire);
      mgukWire.rotation.x = Math.PI / 2;
      mgukWire.position.copy(mguk.position);
      powerUnit.add(mguk, mgukWire);

      // 2. BLOCO V6 1.6L A 90° (bancadas esquerda e direita + tampas de válvula aletadas)
      const crankCase = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.72), matDarkMetal);
      crankCase.position.set(0, 0.25, -0.45);
      powerUnit.add(crankCase);

      [-1, 1].forEach((side) => {
        const bank = new THREE.Group();
        bank.position.set(side * 0.11, 0.35, -0.45);
        bank.rotation.z = side * -0.72; // V a ~90°

        const headBlock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.68), matEngineGlow);
        bank.add(headBlock);

        const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.045, 0.66), matAlum);
        valveCover.position.y = 0.105;
        bank.add(valveCover);

        // 3 bobinas/cilindros por bancada (6 cilindros no total!)
        for (let c = -1; c <= 1; c++) {
          const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 12), matDarkMetal);
          coil.position.set(0, 0.135, c * 0.20);
          bank.add(coil);
        }
        powerUnit.add(bank);

        // 3. COLETORES DE ESCAPE EM TITÂNIO DOURADO (3 tubos curvos por lado até o turbo!)
        for (let c = -1; c <= 1; c++) {
          const zPort = -0.45 + c * 0.19;
          const pipeCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(side * 0.19, 0.34, zPort),
            new THREE.Vector3(side * 0.32, 0.26, zPort - 0.14),
            new THREE.Vector3(side * 0.26, 0.22, -0.92),
            new THREE.Vector3(side * 0.08, 0.34, -1.04)
          ]);
          const pipe = new THREE.Mesh(
            new THREE.TubeGeometry(pipeCurve, 14, 0.024, 8, false),
            matTitaniumExhaust
          );
          powerUnit.add(pipe);
        }

        // 4. RADIADORES LATERAIS DE ALUMÍNIO dentro dos sidepods
        const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.56), matAlum);
        radiator.position.set(side * 0.44, 0.26, -0.22);
        radiator.rotation.y = side * -0.22;
        powerUnit.add(radiator);
      });

      // Plenum de admissão central + Airbox verde sobre o V6 (como no frame 00:03 do vídeo!)
      const plenum = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.11, 0.58), matCarbon);
      plenum.position.set(0, 0.48, -0.44);
      const engineAirbox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.28), matGreenDark);
      engineAirbox.position.set(0, 0.56, -0.28);
      powerUnit.add(plenum, engineAirbox);

      // 5. TURBOCHARGER & MGU-H NA TRASEIRA DO MOTOR
      const turbine = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.045, 14, 24), matAlum);
      turbine.rotation.y = Math.PI / 2;
      turbine.position.set(0, 0.42, -1.04);
      const turboCore = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 16), matEngineGlow);
      turboCore.rotation.x = Math.PI / 2;
      turboCore.position.set(0, 0.42, -1.02);
      const mguh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.28, 16), matBatteryCore);
      mguh.rotation.x = Math.PI / 2;
      mguh.position.set(0, 0.34, -0.82);
      powerUnit.add(turbine, turboCore, mguh);

      // Caixa de câmbio em carbono atrás do turbo
      const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.72), matCarbon);
      gearbox.position.set(0, 0.26, -1.52);
      powerUnit.add(gearbox);
    }

    _buildTireLatheAssembly(x, y, z, width, matCarbon, matGreen, matLime) {
      const side = Math.sign(x);
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(x, y, z);

      const hw = width / 2;
      const rOuter = 0.358;
      const rInner = 0.225;

      // Perfil curvo realista de pneu F1 via LatheGeometry (eixo Y vira eixo X)
      const pts = [
        new THREE.Vector2(rInner, -hw),
        new THREE.Vector2(rOuter - 0.03, -hw - 0.012),
        new THREE.Vector2(rOuter, -hw + 0.045),
        new THREE.Vector2(rOuter, hw - 0.045),
        new THREE.Vector2(rOuter - 0.03, hw + 0.012),
        new THREE.Vector2(rInner, hw)
      ];
      const tireGeo = new THREE.LatheGeometry(pts, 36);
      tireGeo.rotateZ(Math.PI / 2);

      const tireMat = new THREE.MeshStandardMaterial({
        color: 0x161818,
        metalness: 0.08,
        roughness: 0.78
      });
      const tireMesh = new THREE.Mesh(tireGeo, tireMat);
      tireMesh.castShadow = true;
      wheelGroup.add(tireMesh);

      // Parede lateral com escrita P ZERO / PIRELLI (textura dinâmica)
      const sidewallMat = new THREE.MeshStandardMaterial({
        map: this._createTireSidewallTexture('#ffd000'),
        roughness: 0.7,
        metalness: 0.05
      });
      const sidewallGeo = new THREE.RingGeometry(0.22, 0.335, 36);
      const swOuter = new THREE.Mesh(sidewallGeo, sidewallMat);
      swOuter.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      swOuter.position.x = side * (hw + 0.013);
      wheelGroup.add(swOuter);
      this.tireSidewalls.push(swOuter);

      // Calota aerodinâmica moderna com detalhe verde-lima
      const cover = new THREE.Mesh(
        new THREE.CylinderGeometry(0.225, 0.225, width + 0.012, 24),
        new THREE.MeshPhysicalMaterial({
          color: 0x101413,
          metalness: 0.45,
          roughness: 0.32,
          clearcoat: 0.65
        })
      );
      cover.rotation.z = Math.PI / 2;
      wheelGroup.add(cover);

      const nut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, width + 0.025, 14),
        matLime
      );
      nut.rotation.z = Math.PI / 2;
      wheelGroup.add(nut);

      this.proceduralGroup.add(wheelGroup);
      this.wheels.push(wheelGroup);
      this.explodeParts.wheelEntries.push({ group: wheelGroup, baseX: x, side });

      // Disco de freio em carbono + pinça metálica no cubo (revelado quando a roda abre!)
      const brakeDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.185, 0.185, 0.045, 24),
        new THREE.MeshStandardMaterial({ color: 0x2c302f, metalness: 0.45, roughness: 0.55 })
      );
      brakeDisc.rotation.z = Math.PI / 2;
      brakeDisc.position.set(x - side * (hw * 0.45), y, z);
      const caliper = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.14, 0.09),
        new THREE.MeshStandardMaterial({ color: 0x9aa3a0, metalness: 0.85, roughness: 0.25 })
      );
      caliper.position.set(x - side * (hw * 0.45), y + 0.07, z - 0.12);
      this.proceduralGroup.add(brakeDisc, caliper);

      // Braços de suspensão duplos (wishbones + pushrod)
      const hubX = x - side * (hw * 0.85);
      const chassisX = side * 0.16;
      [
        [y + 0.09, z + 0.16],
        [y + 0.09, z - 0.16],
        [y - 0.10, z + 0.14],
        [y - 0.10, z - 0.14],
        [y + 0.14, z - 0.04]
      ].forEach(([cy, cz]) => {
        const curve = new THREE.LineCurve3(
          new THREE.Vector3(chassisX, cy, cz),
          new THREE.Vector3(hubX, y, z)
        );
        const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 2, 0.013, 6, false), matCarbon);
        this.proceduralGroup.add(arm);
      });

      // Wheel brow curvo sobre os pneus dianteiros (bem evidente nas fotos 1, 3, 4 e 5!)
      if (z > 0) {
        const browCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(x - side * 0.20, y + 0.05, z + 0.34),
          new THREE.Vector3(x - side * 0.21, y + 0.34, z + 0.18),
          new THREE.Vector3(x - side * 0.21, y + 0.38, z - 0.12)
        ]);
        const browTube = new THREE.Mesh(
          new THREE.TubeGeometry(browCurve, 16, 0.028, 8, false),
          matCarbon
        );
        const browTrim = new THREE.Mesh(
          new THREE.TubeGeometry(browCurve, 16, 0.010, 6, false),
          matLime
        );
        browTrim.position.y = 0.024;
        this.proceduralGroup.add(browTube, browTrim);
      }
    }

    // ========================================================================
    // LOADER DE MODELO .GLB / .GLTF OFICIAL (Sketchfab / FetchCFD / CAD)
    // ========================================================================
    _initLoaders() {
      this.gltfLoader = null;
      if (typeof THREE.GLTFLoader === 'function') {
        this.gltfLoader = new THREE.GLTFLoader();
        if (typeof THREE.DRACOLoader === 'function') {
          const draco = new THREE.DRACOLoader();
          draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/libs/draco/');
          this.gltfLoader.setDRACOLoader(draco);
        }
      }
    }

    _applyLoadedGLTF(gltf, labelName) {
      const root = gltf.scene || gltf.scenes[0];
      if (!root) return;

      // Calcula bounding box para normalizar posição e escala exatamente como a AMR25
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const targetLen = 5.35;
      const scale = targetLen / maxDim;

      root.scale.setScalar(scale);
      root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      // Orienta a frente para +Z caso o modelo venha em eixo X
      if (size.x > size.z * 1.2) {
        root.rotation.y = -Math.PI / 2;
      }

      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      if (this.customGlbGroup) {
        this.modelContainer.remove(this.customGlbGroup);
      }
      this.customGlbGroup = root;
      this.proceduralGroup.visible = false;
      this.modelContainer.add(this.customGlbGroup);
      this.onModelChange(labelName);
    }

    loadGLTFUrl(url, labelName) {
      if (!this.gltfLoader) return Promise.reject(new Error('GLTFLoader indisponível'));
      return new Promise((resolve, reject) => {
        this.gltfLoader.load(
          url,
          (gltf) => {
            this._applyLoadedGLTF(gltf, labelName || url);
            resolve(gltf);
          },
          undefined,
          (err) => reject(err)
        );
      });
    }

    loadGLTFFile(file) {
      if (!this.gltfLoader || !file) return Promise.reject(new Error('Arquivo inválido'));
      const objectUrl = URL.createObjectURL(file);
      return this.loadGLTFUrl(objectUrl, file.name).finally(() => {
        URL.revokeObjectURL(objectUrl);
      });
    }

    // ========================================================================
    // API DE CONTROLE
    // ========================================================================
    setCameraTarget(target) {
      if (this.isGarageMode || this.isDriverPOV) return;
      Object.assign(this.targetCam, target);
    }

    enterDriverPOV() {
      this.isDriverPOV = true;
      this.povHeightOffset = 0;
      this.povHeadTarget = { yaw: 0, pitch: 0 };
      this.povHeadCurrent = { yaw: 0, pitch: 0 };
      if (this.helmetMesh) this.helmetMesh.visible = false;
      if (this.visorMesh) this.visorMesh.visible = false;
      this.camera.fov = 66;
      this.camera.updateProjectionMatrix();
    }

    exitDriverPOV() {
      this.isDriverPOV = false;
      if (this.helmetMesh) this.helmetMesh.visible = true;
      if (this.visorMesh) this.visorMesh.visible = true;
      this.camera.fov = 37;
      this.camera.updateProjectionMatrix();
    }

    rotatePOVBase() {
      this.povAngleStep = (this.povAngleStep + 1) % 4;
    }

    adjustPOVHeight(delta) {
      this.povHeightOffset = Math.max(-0.15, Math.min(0.35, this.povHeightOffset + delta));
    }

    setPOVHeadLook(yawDelta, pitchDelta) {
      this.povHeadTarget.yaw = Math.max(-0.45, Math.min(0.45, yawDelta));
      this.povHeadTarget.pitch = Math.max(-0.18, Math.min(0.18, pitchDelta));
    }

    setAccelerating(enabled) {
      this.isAccelerating = enabled;
    }

    setExplodeProgress(progress) {
      this.targetExplode = Math.max(0, Math.min(1, progress));
    }

    setGarageMode(enabled) {
      this.isGarageMode = enabled;
      if (enabled) {
        this.targetCam.offsetX = 0;
        this.targetCam.offsetY = 0.38;
      }
    }

    setPresetView(presetName) {
      const presets = {
        hero:  { yaw: -0.62, pitch: 0.22, dist: 5.5, offsetX: 0, offsetY: 0.38 },
        front: { yaw: 0.0,   pitch: 0.16, dist: 5.2, offsetX: 0, offsetY: 0.38 },
        side:  { yaw: -Math.PI / 2, pitch: 0.10, dist: 5.9, offsetX: 0, offsetY: 0.38 },
        rear:  { yaw: -Math.PI, pitch: 0.18, dist: 4.8, offsetX: 0, offsetY: 0.38 },
        top:   { yaw: -Math.PI * 2.5, pitch: 1.38, dist: 6.2, offsetX: 0, offsetY: 0.08 }
      };
      if (presets[presetName]) {
        Object.assign(this.targetCam, presets[presetName]);
      }
    }

    toggleDRS() {
      this.drsOpen = !this.drsOpen;
      return this.drsOpen;
    }

    setTireCompound(compound) {
      const colors = {
        soft: '#ff2a2a',
        medium: '#ffd000',
        hard: '#f4f4f4'
      };
      const col = colors[compound] || colors.medium;
      const newTex = this._createTireSidewallTexture(col);
      this.tireSidewalls.forEach((mesh) => {
        if (mesh.material.map) mesh.material.map.dispose();
        mesh.material.map = newTex;
        mesh.material.needsUpdate = true;
      });
      this.tireCompound = compound;
    }

    setThemeLighting(theme) {
      const isStudio = theme === 'studio' || theme === 'studio-silver';
      if (this.heroLaserStrip) {
        this.heroLaserStrip.visible = theme === 'night' || theme === 'emerald';
      }
      this.keyLight.intensity = isStudio ? 2.6 : 2.3;
      this.renderer.toneMappingExposure = isStudio ? 1.38 : 1.28;
    }

    _bindEvents() {
      window.addEventListener('resize', () => {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
      });

      const onDown = (clientX, clientY) => {
        if (!this.isGarageMode) return;
        this.isDragging = true;
        this.prevPointer = { x: clientX, y: clientY };
      };

      const onMove = (clientX, clientY) => {
        if (!this.isGarageMode || !this.isDragging) return;
        const dx = clientX - this.prevPointer.x;
        const dy = clientY - this.prevPointer.y;
        this.prevPointer = { x: clientX, y: clientY };

        this.targetCam.yaw -= dx * 0.008;
        this.targetCam.pitch = Math.max(0.06, Math.min(1.42, this.targetCam.pitch + dy * 0.006));
      };

      const onUp = () => {
        this.isDragging = false;
      };

      this.canvas.addEventListener('mousedown', (e) => onDown(e.clientX, e.clientY));
      window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
      window.addEventListener('mouseup', onUp);

      this.canvas.addEventListener('touchstart', (e) => {
        if (e.touches[0]) onDown(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      window.addEventListener('touchmove', (e) => {
        if (e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      window.addEventListener('touchend', onUp);

      this.canvas.addEventListener('wheel', (e) => {
        if (!this.isGarageMode || this.isDriverPOV) return;
        this.targetCam.dist = Math.max(3.6, Math.min(8.5, this.targetCam.dist + e.deltaY * 0.003));
      }, { passive: true });

      this.canvas.addEventListener('dblclick', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const mouse = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        this.raycaster.setFromCamera(mouse, this.camera);
        const hits = this.raycaster.intersectObject(this.modelContainer, true);
        if (hits.length > 0) {
          this.onCockpitDoubleClick();
        }
      });
    }

    _animate() {
      requestAnimationFrame(() => this._animate());

      const t = this.clock.getElapsedTime();

      if (this.isDriverPOV) {
        this.povHeadCurrent.yaw += (this.povHeadTarget.yaw - this.povHeadCurrent.yaw) * 0.12;
        this.povHeadCurrent.pitch += (this.povHeadTarget.pitch - this.povHeadCurrent.pitch) * 0.12;

        const baseAngle = this.povAngleStep * (Math.PI / 2);
        const lookYaw = baseAngle + this.povHeadCurrent.yaw;
        const eyeX = Math.sin(baseAngle) * 0.24;
        const eyeZ = Math.cos(baseAngle) * 0.24;
        const eyeY = 0.74 + this.povHeightOffset;

        this.camera.position.set(eyeX, eyeY, eyeZ);
        this.camera.lookAt(
          eyeX + Math.sin(lookYaw) * 4.5,
          eyeY - 0.34 + this.povHeadCurrent.pitch * 1.4,
          eyeZ + Math.cos(lookYaw) * 4.5
        );
      } else {
        const lerpFactor = 0.085;

        this.currentCam.yaw += (this.targetCam.yaw - this.currentCam.yaw) * lerpFactor;
        this.currentCam.pitch += (this.targetCam.pitch - this.currentCam.pitch) * lerpFactor;
        this.currentCam.dist += (this.targetCam.dist - this.currentCam.dist) * lerpFactor;
        this.currentCam.offsetX += (this.targetCam.offsetX - this.currentCam.offsetX) * lerpFactor;
        this.currentCam.offsetY += (this.targetCam.offsetY - this.currentCam.offsetY) * lerpFactor;

        const { yaw, pitch, dist, offsetX, offsetY } = this.currentCam;

        const cosPitch = Math.cos(pitch);
        const camX = Math.sin(yaw) * cosPitch * dist;
        const camY = Math.sin(pitch) * dist + 0.35;
        const camZ = Math.cos(yaw) * cosPitch * dist;

        this.camera.position.set(camX + offsetX, camY, camZ);
        this.camera.lookAt(offsetX, offsetY, 0);
      }

      if (this.proceduralGroup.visible) {
        // Suaviza animação de desconstrução / remontagem do motor conforme o scroll
        this.currentExplode += (this.targetExplode - this.currentExplode) * 0.11;
        const e = this.currentExplode;
        const { upperShell, frontWing, rearWing, wheelEntries, batteryGlowMats, engineGlowMats } = this.explodeParts;

        if (upperShell) {
          upperShell.position.y = e * 0.78;
          upperShell.position.z = -e * 0.12;
          upperShell.rotation.x = -e * 0.075;
        }
        if (frontWing) {
          frontWing.position.z = 2.48 + e * 0.30;
          frontWing.position.y = 0.09 - e * 0.04;
        }
        if (rearWing) {
          rearWing.position.y = 0.85 + e * 0.42;
          rearWing.position.z = -2.28 - e * 0.26;
        }
        wheelEntries.forEach((entry) => {
          entry.group.position.x = entry.baseX + entry.side * e * 0.65;
        });

        const pulseWave = 0.5 + 0.5 * Math.sin(t * 4.5);
        batteryGlowMats.forEach((m) => {
          if ('emissiveIntensity' in m) m.emissiveIntensity = 0.2 + e * (1.25 + pulseWave * 0.45);
          if ('opacity' in m) m.opacity = 0.1 + e * 0.75;
        });
        engineGlowMats.forEach((m) => {
          m.emissiveIntensity = 0.1 + e * (0.95 + pulseWave * 0.25);
        });

        const wheelSpeed = e > 0.02 ? 0 : (this.isAccelerating || this.isDriverPOV ? 0.24 : 0.015);
        this.wheels.forEach((w) => {
          w.rotation.x += wheelSpeed;
        });

        if (this.drsFlap) {
          const targetDrs = this.drsOpen ? -0.52 : 0;
          this.drsAngle += (targetDrs - this.drsAngle) * 0.14;
          this.drsFlap.rotation.x = this.drsAngle;
        }

        if (this.rainLightMesh) {
          const pulse = Math.sin(t * 9.0) > 0 ? 2.8 : 0.25;
          this.rainLightMesh.material.emissiveIntensity = pulse;
        }
      }

      this.renderer.render(this.scene, this.camera);
    }
  }

  global.AstonMartinCar3D = AstonMartinCar3D;
})(window);
