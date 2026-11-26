/* ==========================================================================
   ASTON MARTIN F1 — COCKPIT REALISTA + HUD F1 (THREE.JS WEBGL)
   Enquadramento e HUD idênticos à referência F1 Cockpit POV, com carro
   esculpido em superfícies contínuas suaves, verniz clearcoat e reflexos PBR.
   ========================================================================== */

(function (global) {
  'use strict';

  class DriverPOVScene {
    constructor(canvas) {
      this.canvas = canvas;
      this.active = false;
      this.initialized = false;
      this.rafId = null;

      this.speed = 290;
      this.gear = 7;
      this.steerTarget = 0;
      this.steer = 0;
      this.drs = true;
      this.time = 0;
      this.keys = { up: false, down: false, left: false, right: false };

      this.carRig = null;
      this.steeringAssembly = null;
      this.frontWheelPivots = [];
      this.frontWheelSpins = [];
      this.rpmLedMeshes = [];
      this.trackChunks = [];
      this.chunkLength = 240;

      this.lcdCanvas = null;
      this.lcdCtx = null;
      this.lcdTex = null;
      this.lastLcdKey = '';

      this._bindControls();
    }

    _bindControls() {
      window.addEventListener('resize', () => {
        if (!this.initialized) return;
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
      });

      window.addEventListener('mousemove', (e) => {
        if (!this.active) return;
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        this.steerTarget = Math.max(-1, Math.min(1, nx));
      });

      window.addEventListener('keydown', (e) => {
        if (!this.active) return;
        if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') this.keys.up = true;
        if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') this.keys.down = true;
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.keys.left = true;
        if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.keys.right = true;
        if (e.code === 'Space') {
          e.preventDefault();
          this.drs = !this.drs;
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') this.keys.up = false;
        if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') this.keys.down = false;
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.keys.left = false;
        if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.keys.right = false;
      });
    }

    _initThree() {
      if (this.initialized || typeof THREE === 'undefined') return;

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.20;
      this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x88bfe8);
      this.scene.fog = new THREE.Fog(0xaed6f2, 95, 280);

      this.camera = new THREE.PerspectiveCamera(
        64,
        window.innerWidth / window.innerHeight,
        0.04,
        360
      );

      this._createTextures();
      this.scene.environment = this._createDaylightEnvMap();

      const hemi = new THREE.HemisphereLight(0xe4f4ff, 0x2a3730, 0.92);
      this.scene.add(hemi);

      this.sunLight = new THREE.DirectionalLight(0xfff7e8, 2.5);
      this.sunLight.position.set(16, 26, 20);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 1;
      this.sunLight.shadow.camera.far = 70;
      const d = 12;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0004;
      this.scene.add(this.sunLight);

      const cockpitFill = new THREE.DirectionalLight(0xcfe8ff, 0.78);
      cockpitFill.position.set(-4, 5, -6);
      this.scene.add(cockpitFill);

      this.carRig = new THREE.Group();
      this.scene.add(this.carRig);

      this._buildSkyDome();
      this._buildRealisticCarCockpit();
      this._buildSteeringAndDriver();
      this._buildTrackEnvironment();

      this.initialized = true;
    }

    _makeTex(w, h, drawFn, repeatX = 1, repeatY = 1, isLinear = false) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      drawFn(ctx, w, h);
      const tex = new THREE.CanvasTexture(c);
      if (!isLinear) tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 8;
      if (repeatX !== 1 || repeatY !== 1) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
      }
      return tex;
    }

    _createDaylightEnvMap() {
      const envTex = this._makeTex(512, 256, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0.0, '#ffffff');
        g.addColorStop(0.24, '#8cc2ec');
        g.addColorStop(0.48, '#e3f1fc');
        g.addColorStop(0.53, '#38403e');
        g.addColorStop(1.0, '#141917');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        const sun = ctx.createRadialGradient(w * 0.72, h * 0.22, 4, w * 0.72, h * 0.22, 55);
        sun.addColorStop(0, 'rgba(255,252,235,1)');
        sun.addColorStop(1, 'rgba(255,252,235,0)');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, w, h);
      });
      envTex.mapping = THREE.EquirectangularReflectionMapping;

      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        pmrem.compileEquirectangularShader();
        const rt = pmrem.fromEquirectangular(envTex);
        envTex.dispose();
        pmrem.dispose();
        return rt.texture;
      } catch (e) {
        return envTex;
      }
    }

    _createTextures() {
      this.texCarbon = this._makeTex(64, 64, (ctx, w, h) => {
        ctx.fillStyle = '#151918';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 8) {
          for (let x = 0; x < w; x += 8) {
            const diag = ((x + y) / 8) % 2 === 0;
            ctx.fillStyle = diag ? '#252c29' : '#101413';
            ctx.fillRect(x, y, 7, 3);
            ctx.fillStyle = diag ? '#1b211f' : '#2b3330';
            ctx.fillRect(x + 1, y + 4, 6, 3);
          }
        }
      }, 14, 14);

      this.texCarbonBump = this._makeTex(64, 64, (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 8) {
          for (let x = 0; x < w; x += 8) {
            const diag = ((x + y) / 8) % 2 === 0;
            ctx.fillStyle = diag ? '#c8c8c8' : '#505050';
            ctx.fillRect(x, y, 7, 3);
            ctx.fillStyle = diag ? '#686868' : '#d8d8d8';
            ctx.fillRect(x + 1, y + 4, 6, 3);
          }
        }
      }, 14, 14, true);

      this.texNoseHood = this._makeTex(512, 512, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#004238');
        g.addColorStop(0.5, '#006859');
        g.addColorStop(1, '#004238');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#cedc00';
        ctx.fillRect(32, 0, 7, h);
        ctx.fillRect(w - 39, 0, 7, h);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = '700 42px Arial, sans-serif';
        ctx.fillText('aramco', w * 0.5, h * 0.36);
        ctx.font = '700 32px Arial, sans-serif';
        ctx.fillText('cognizant', w * 0.5, h * 0.62);
      });

      // Textura das luvas pretas Alpinestars com detalhes brancos
      this.texGlove = this._makeTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#151817';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2000; i++) {
          const v = 16 + Math.floor(Math.random() * 14);
          ctx.fillStyle = `rgb(${v},${v + 2},${v + 2})`;
          ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        ctx.strokeStyle = '#eef2f1';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(45, 30);
        ctx.quadraticCurveTo(120, 110, 65, 220);
        ctx.moveTo(195, 45);
        ctx.quadraticCurveTo(145, 130, 175, 230);
        ctx.stroke();

        ctx.strokeStyle = '#cedc00';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(24, 190);
        ctx.lineTo(232, 190);
        ctx.stroke();
      });

      // Pneu Pirelli Soft com faixa vermelha pintada diretamente na borracha
      this.texTireRubber = this._makeTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#181a1a';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 3500; i++) {
          const v = 20 + Math.floor(Math.random() * 16);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        ctx.fillStyle = '#e52424';
        ctx.fillRect(0, 18, w, 26);
        ctx.fillRect(0, h - 44, w, 26);
      });

      this.texAsphalt = this._makeTex(512, 512, (ctx, w, h) => {
        ctx.fillStyle = '#2d3234';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 7000; i++) {
          const v = 35 + Math.floor(Math.random() * 30);
          ctx.fillStyle = `rgb(${v},${v + 2},${v + 3})`;
          ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        const groove = ctx.createLinearGradient(0, 0, w, 0);
        groove.addColorStop(0, 'rgba(0,0,0,0)');
        groove.addColorStop(0.28, 'rgba(18,20,21,0.36)');
        groove.addColorStop(0.5, 'rgba(14,16,17,0.48)');
        groove.addColorStop(0.72, 'rgba(18,20,21,0.36)');
        groove.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = groove;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ebefee';
        ctx.fillRect(14, 0, 10, h);
        ctx.fillRect(w - 24, 0, 10, h);
      }, 1, 24);

      this.texKerb = this._makeTex(128, 256, (ctx, w, h) => {
        ctx.fillStyle = '#cf2222';
        ctx.fillRect(0, 0, w, h / 2);
        ctx.fillStyle = '#f4f6f5';
        ctx.fillRect(0, h / 2, w, h / 2);
      }, 1, 44);

      this.texGrass = this._makeTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#334d34';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 3000; i++) {
          ctx.fillStyle = Math.random() > 0.5 ? '#2b432c' : '#3d5a3d';
          ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
        }
      }, 16, 24);

      this.texCatchFence = this._makeTex(64, 64, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(175, 185, 190, 0.72)';
        ctx.lineWidth = 2;
        for (let x = 0; x <= w; x += 16) {
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
        }
        for (let y = 0; y <= h; y += 16) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
      }, 28, 3);

      this.texGrandstand = this._makeTex(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#353c40';
        ctx.fillRect(0, 0, w, h);
        for (let row = 0; row < 14; row++) {
          const y = row * 18;
          ctx.fillStyle = row % 2 === 0 ? '#495257' : '#2a3033';
          ctx.fillRect(0, y, w, 12);
          for (let col = 0; col < 64; col++) {
            const colors = ['#00594f', '#cedc00', '#e6eceb', '#d92b2b', '#4fa3d1'];
            ctx.fillStyle = colors[(row * 7 + col * 3) % colors.length];
            ctx.fillRect(col * 8 + 2, y + 3, 5, 7);
          }
        }
      }, 4, 1);

      this.texBridgeBanner = this._makeTex(1024, 256, (ctx, w, h) => {
        ctx.fillStyle = '#00473d';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#cedc00';
        ctx.fillRect(0, 0, w, 14);
        ctx.fillRect(0, h - 14, w, 14);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 72px Arial, sans-serif';
        ctx.fillText('aramco   •   ASTON MARTIN', w * 0.5, h * 0.52);
      });

      this.lcdCanvas = document.createElement('canvas');
      this.lcdCanvas.width = 512;
      this.lcdCanvas.height = 256;
      this.lcdCtx = this.lcdCanvas.getContext('2d');
      this.lcdTex = new THREE.CanvasTexture(this.lcdCanvas);
      this.lcdTex.encoding = THREE.sRGBEncoding;
    }

    _updateWheelLCD() {
      const sp = Math.round(this.speed);
      const key = `${this.gear}_${sp}_${this.drs}`;
      if (key === this.lastLcdKey) return;
      this.lastLcdKey = key;

      const ctx = this.lcdCtx;
      const w = 512;
      const h = 256;

      ctx.fillStyle = '#070b0a';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(14, 48, w - 28, h - 94);

      const rpmRatio = Math.max(0.25, Math.min(1, (this.speed - 110) / 245));
      ctx.fillStyle = '#182220';
      ctx.fillRect(16, 16, w - 32, 22);
      const barGrad = ctx.createLinearGradient(16, 0, w - 16, 0);
      barGrad.addColorStop(0, '#00e676');
      barGrad.addColorStop(0.65, '#cedc00');
      barGrad.addColorStop(1, '#ff2a2a');
      ctx.fillStyle = barGrad;
      ctx.fillRect(16, 16, (w - 32) * rpmRatio, 22);

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 128px Arial, sans-serif';
      ctx.fillText(String(this.gear), w * 0.5, h * 0.53);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#00e676';
      ctx.font = '700 44px monospace';
      ctx.fillText(String(sp), 26, 108);
      ctx.font = '700 17px monospace';
      ctx.fillStyle = '#92b2aa';
      ctx.fillText('KM/H', 26, 140);
      ctx.fillStyle = '#cedc00';
      ctx.fillText('-0.248', 26, 182);

      ctx.textAlign = 'right';
      ctx.fillStyle = this.drs ? '#cedc00' : '#ff6b6b';
      ctx.font = '700 28px monospace';
      ctx.fillText(this.drs ? 'DRS ON' : 'DRS OFF', w - 26, 102);
      ctx.fillStyle = '#00d8ff';
      ctx.font = '700 22px monospace';
      ctx.fillText('ERS 94%', w - 26, 142);
      ctx.fillStyle = '#f2c94c';
      ctx.font = '700 18px monospace';
      ctx.fillText('BB 56.5', w - 26, 182);

      ctx.fillStyle = '#00e676';
      ctx.fillRect(16, h - 32, 300, 12);
      ctx.fillStyle = '#ffb300';
      ctx.fillRect(326, h - 32, 170, 12);

      this.lcdTex.needsUpdate = true;
    }

    _buildSkyDome() {
      const skyTex = this._makeTex(512, 256, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#2a6bb3');
        g.addColorStop(0.45, '#7cb8e8');
        g.addColorStop(0.65, '#d5ecfa');
        g.addColorStop(1, '#d5ecfa');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        for (let i = 0; i < 12; i++) {
          ctx.beginPath();
          ctx.ellipse((i * 49) % w, 75 + (i % 3) * 18, 45, 9, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      const sky = new THREE.Mesh(
        new THREE.SphereGeometry(280, 24, 16),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
      );
      this.scene.add(sky);
    }

    _buildProfileLoft(rings, material) {
      const positions = [];
      const uvs = [];
      const indices = [];
      const nRings = rings.length;
      const nPts = rings[0].pts.length;

      for (let i = 0; i < nRings; i++) {
        const ring = rings[i];
        const v = i / (nRings - 1);
        for (let j = 0; j < nPts; j++) {
          const u = j / (nPts - 1);
          const p = ring.pts[j];
          positions.push(p[0], p[1], ring.z);
          uvs.push(u, v);
        }
      }

      for (let i = 0; i < nRings - 1; i++) {
        for (let j = 0; j < nPts - 1; j++) {
          const a = i * nPts + j;
          const b = (i + 1) * nPts + j;
          const c = (i + 1) * nPts + (j + 1);
          const d = i * nPts + (j + 1);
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
    // 1. CARRO REALISTA (COCKPIT ORGÂNICO, HALO SUAVE EM Y, ESPELHOS CHANFRADOS)
    // ========================================================================
    _buildRealisticCarCockpit() {
      const matCarbon = new THREE.MeshPhysicalMaterial({
        map: this.texCarbon,
        bumpMap: this.texCarbonBump,
        bumpScale: 0.004,
        color: 0xffffff,
        metalness: 0.25,
        roughness: 0.30,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
        side: THREE.DoubleSide
      });

      const matGreenGloss = new THREE.MeshPhysicalMaterial({
        color: 0x005d50,
        metalness: 0.65,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        side: THREE.DoubleSide
      });

      const matNoseLivery = new THREE.MeshPhysicalMaterial({
        map: this.texNoseHood,
        metalness: 0.58,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04
      });

      const matHaloCoat = new THREE.MeshPhysicalMaterial({
        color: 0x0b1614,
        map: this.texCarbon,
        bumpMap: this.texCarbonBump,
        bumpScale: 0.002,
        metalness: 0.38,
        roughness: 0.20,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06
      });

      // A. MONOCOQUE DE PAREDE ESPESSA ARREDONDADA (SEM QUINAS OU BLOCOS!)
      const makeUWallRing = (z, xIn, xOut, yFloor, yLip) => {
        const pts = [];
        const steps = 32;
        for (let j = 0; j <= steps; j++) {
          const t = j / steps;
          let x, y;
          if (t < 0.18) {
            const a = (t / 0.18) * Math.PI;
            x = -((xIn + xOut) * 0.5) + Math.cos(a) * ((xOut - xIn) * 0.5);
            y = yLip + Math.sin(a) * 0.032;
          } else if (t < 0.34) {
            const k = (t - 0.18) / 0.16;
            x = -xIn + k * 0.03;
            y = yLip - k * (yLip - yFloor);
          } else if (t < 0.66) {
            const k = (t - 0.34) / 0.32;
            const ang = Math.PI * (1 - k);
            x = Math.cos(ang) * (xIn - 0.03);
            y = yFloor - Math.sin(ang) * 0.05;
          } else if (t < 0.82) {
            const k = (t - 0.66) / 0.16;
            x = (xIn - 0.03) + k * 0.03;
            y = yFloor + k * (yLip - yFloor);
          } else {
            const a = ((t - 0.82) / 0.18) * Math.PI;
            x = ((xIn + xOut) * 0.5) - Math.cos(a) * ((xOut - xIn) * 0.5);
            y = yLip + Math.sin(a) * 0.032;
          }
          pts.push([x, y]);
        }
        return { z, pts };
      };

      // Interior totalmente preto absoluto (sem reflexo/luz visível lá dentro)
      const matCockpitVoid = new THREE.MeshBasicMaterial({
        color: 0x020202,
        side: THREE.DoubleSide
      });

      const tubRings = [
        makeUWallRing(-0.12, 0.25, 0.34, 0.18, 0.57),
        makeUWallRing( 0.18, 0.26, 0.35, 0.18, 0.55),
        makeUWallRing( 0.45, 0.24, 0.34, 0.20, 0.54),
        makeUWallRing( 0.72, 0.20, 0.30, 0.23, 0.55),
        makeUWallRing( 0.96, 0.14, 0.24, 0.29, 0.56)
      ];
      const innerTubMesh = this._buildProfileLoft(tubRings, matCockpitVoid);
      innerTubMesh.castShadow = false;
      innerTubMesh.receiveShadow = false;
      this.carRig.add(innerTubMesh);

      // Antepara dianteira fechando o fundo do cockpit em preto total
      const bulkhead = new THREE.Mesh(new THREE.CircleGeometry(0.28, 24), matCockpitVoid);
      bulkhead.position.set(0, 0.38, 0.88);
      this.carRig.add(bulkhead);

      // Ombros externos arredondados (pintura verde externa emoldurando o cockpit preto)
      const makeOuterShoulder = (side) => {
        const rings = [
          { z: -0.12, w: 0.37, hTop: 0.585, hBot: 0.22 },
          { z:  0.22, w: 0.39, hTop: 0.565, hBot: 0.22 },
          { z:  0.55, w: 0.37, hTop: 0.555, hBot: 0.23 },
          { z:  0.88, w: 0.31, hTop: 0.565, hBot: 0.26 },
          { z:  1.25, w: 0.22, hTop: 0.485, hBot: 0.28 }
        ].map((r) => {
          const pts = [];
          for (let j = 0; j <= 16; j++) {
            const a = (j / 16) * Math.PI;
            const x = side * (r.w - 0.08 + Math.sin(a) * 0.11);
            const y = r.hTop - (1 - Math.cos(a)) * 0.5 * (r.hTop - r.hBot);
            pts.push([x, y]);
          }
          return { z: r.z, pts };
        });
        return this._buildProfileLoft(rings, matGreenGloss);
      };
      this.carRig.add(makeOuterShoulder(-1), makeOuterShoulder(1));

      // B. CAPÔ DIANTEIRO LARGO ESCULPIDO
      const noseRings = [
        { z: 0.88, rx: 0.25, cy: 0.485, ry: 0.095 },
        { z: 1.25, rx: 0.21, cy: 0.44,  ry: 0.085 },
        { z: 1.75, rx: 0.16, cy: 0.36,  ry: 0.065 },
        { z: 2.35, rx: 0.10, cy: 0.24,  ry: 0.045 },
        { z: 2.72, rx: 0.05, cy: 0.16,  ry: 0.025 }
      ].map((r) => {
        const pts = [];
        for (let j = 0; j <= 20; j++) {
          const u = j / 20;
          const ang = Math.PI * (1 - u);
          pts.push([Math.cos(ang) * r.rx, r.cy + Math.sin(ang) * r.ry]);
        }
        return { z: r.z, pts };
      });
      this.carRig.add(this._buildProfileLoft(noseRings, matNoseLivery));

      const pitot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0025, 0.0035, 0.11, 8),
        new THREE.MeshStandardMaterial({ color: 0xc8d2cf, metalness: 0.9, roughness: 0.2 })
      );
      pitot.position.set(0, 0.57, 1.05);
      this.carRig.add(pitot);

      // C. HALO AERODINÂMICO CONTÍNUO COM JUNÇÃO EM Y SUAVE
      const haloRings = [];
      const haloSteps = 32;
      for (let i = 0; i <= haloSteps; i++) {
        const t = i / haloSteps;
        const angle = -Math.PI * 0.44 + t * Math.PI * 0.88;
        const cx = Math.sin(angle) * 0.45;
        const cz = Math.cos(angle) * 0.72 + 0.16;
        const cy = 0.885 - Math.pow(Math.abs(cx) / 0.45, 1.6) * 0.095;

        const nx = Math.sin(angle);
        const nz = Math.cos(angle);
        const centerBulge = Math.exp(-Math.pow(t - 0.5, 2) * 45);
        const secThickZ = 0.052 + centerBulge * 0.018;
        const secThickY = 0.028 + centerBulge * 0.012;

        const pts = [];
        for (let j = 0; j <= 16; j++) {
          const phi = (j / 16) * Math.PI * 2;
          const rOut = Math.cos(phi) * secThickZ;
          const rUp = Math.sin(phi) * secThickY;
          pts.push([cx + nx * rOut, cy + rUp, cz + nz * rOut]);
        }
        haloRings.push(pts);
      }

      {
        const pos = [];
        const uv = [];
        const idx = [];
        const nR = haloRings.length;
        const nP = haloRings[0].length;
        for (let i = 0; i < nR; i++) {
          for (let j = 0; j < nP; j++) {
            const p = haloRings[i][j];
            pos.push(p[0], p[1], p[2]);
            uv.push(i / (nR - 1), j / (nP - 1));
          }
        }
        for (let i = 0; i < nR - 1; i++) {
          for (let j = 0; j < nP - 1; j++) {
            const a = i * nP + j;
            const b = (i + 1) * nP + j;
            const c = (i + 1) * nP + (j + 1);
            const d = i * nP + (j + 1);
            idx.push(a, b, d);
            idx.push(b, c, d);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        const haloMesh = new THREE.Mesh(g, matHaloCoat);
        haloMesh.castShadow = true;
        this.carRig.add(haloMesh);
      }

      const pillarRings = [];
      for (let i = 0; i <= 18; i++) {
        const k = i / 18;
        const y = 0.885 - k * 0.34;
        const z = 0.87 + Math.sin(k * Math.PI * 0.5) * 0.03;
        const flare = Math.exp(-k * 7.5);
        const rx = 0.015 + flare * 0.145;
        const rz = 0.036 + flare * 0.025;
        const pts = [];
        for (let j = 0; j <= 16; j++) {
          const phi = (j / 16) * Math.PI * 2;
          pts.push([Math.cos(phi) * rx, y, z + Math.sin(phi) * rz]);
        }
        pillarRings.push(pts);
      }
      {
        const pos = [];
        const uv = [];
        const idx = [];
        const nR = pillarRings.length;
        const nP = pillarRings[0].length;
        for (let i = 0; i < nR; i++) {
          for (let j = 0; j < nP; j++) {
            const p = pillarRings[i][j];
            pos.push(p[0], p[1], p[2]);
            uv.push(j / (nP - 1), i / (nR - 1));
          }
        }
        for (let i = 0; i < nR - 1; i++) {
          for (let j = 0; j < nP - 1; j++) {
            const a = i * nP + j;
            const b = (i + 1) * nP + j;
            const c = (i + 1) * nP + (j + 1);
            const d = i * nP + (j + 1);
            idx.push(a, b, d);
            idx.push(b, c, d);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        const pillarMesh = new THREE.Mesh(g, matHaloCoat);
        pillarMesh.castShadow = true;
        this.carRig.add(pillarMesh);
      }

      // D. RETROVISOR ANTIGO COM CASCA CHANFRADA REALISTA E LENTE ESPELHADA CLÁSSICA
      const mirrorShellShape = new THREE.Shape();
      mirrorShellShape.moveTo(-0.075, -0.024);
      mirrorShellShape.lineTo(0.065, -0.026);
      mirrorShellShape.quadraticCurveTo(0.090, -0.026, 0.090, 0.0);
      mirrorShellShape.quadraticCurveTo(0.090, 0.028, 0.060, 0.030);
      mirrorShellShape.lineTo(-0.068, 0.028);
      mirrorShellShape.quadraticCurveTo(-0.090, 0.026, -0.090, 0.0);
      mirrorShellShape.quadraticCurveTo(-0.090, -0.022, -0.075, -0.024);

      const mirrorShellGeo = new THREE.ExtrudeGeometry(mirrorShellShape, {
        depth: 0.055,
        bevelEnabled: true,
        bevelThickness: 0.014,
        bevelSize: 0.010,
        bevelSegments: 4
      });
      mirrorShellGeo.translate(0, 0, -0.027);

      const matMirrorGlass = new THREE.MeshStandardMaterial({
        color: 0xaad6f0,
        metalness: 0.94,
        roughness: 0.06
      });

      [-1, 1].forEach((side) => {
        const stalkCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.30, 0.55, 0.72),
          new THREE.Vector3(side * 0.42, 0.575, 0.78),
          new THREE.Vector3(side * 0.52, 0.585, 0.80)
        ]);
        const stalk = new THREE.Mesh(new THREE.TubeGeometry(stalkCurve, 12, 0.011, 8, false), matCarbon);
        stalk.scale.set(1, 0.6, 1.4);
        this.carRig.add(stalk);

        const mirrorPod = new THREE.Mesh(mirrorShellGeo, matCarbon);
        mirrorPod.position.set(side * 0.525, 0.592, 0.80);
        mirrorPod.rotation.y = side * -0.08;
        mirrorPod.castShadow = true;
        this.carRig.add(mirrorPod);

        const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.052), matMirrorGlass);
        glass.position.set(side * 0.525, 0.592, 0.761);
        glass.rotation.y = Math.PI + side * -0.08;
        this.carRig.add(glass);
      });

      // E. PNEUS DIANTEIROS PIRELLI SOFT REALISTAS
      const matTireRubber = new THREE.MeshStandardMaterial({
        map: this.texTireRubber,
        roughness: 0.74,
        metalness: 0.06
      });

      [-1, 1].forEach((side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.82, 0.36, 1.62);

        const tireGeo = new THREE.LatheGeometry([
          new THREE.Vector2(0.21, -0.175),
          new THREE.Vector2(0.32, -0.172),
          new THREE.Vector2(0.362, -0.125),
          new THREE.Vector2(0.368,  0.0),
          new THREE.Vector2(0.362,  0.125),
          new THREE.Vector2(0.32,  0.172),
          new THREE.Vector2(0.21,  0.175)
        ], 48);
        tireGeo.rotateZ(Math.PI / 2);

        const tire = new THREE.Mesh(tireGeo, matTireRubber);
        tire.castShadow = true;
        pivot.add(tire);

        const browCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-side * 0.195, 0.05, 0.31),
          new THREE.Vector3(-side * 0.205, 0.33, 0.16),
          new THREE.Vector3(-side * 0.205, 0.37, -0.14)
        ]);
        const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 18, 0.022, 10, false), matCarbon);
        brow.scale.set(0.55, 1, 1.2);
        pivot.add(brow);

        this.carRig.add(pivot);
        this.frontWheelPivots.push(pivot);
        this.frontWheelSpins.push(tire);
      });
    }

    // ========================================================================
    // 2. VOLANTE F1 PERFEITO + LUVAS PRETAS ANATÔMICAS ALPINESTARS
    // ========================================================================
    _buildSteeringAndDriver() {
      const matCarbon = new THREE.MeshPhysicalMaterial({
        map: this.texCarbon,
        bumpMap: this.texCarbonBump,
        bumpScale: 0.003,
        color: 0xffffff,
        metalness: 0.28,
        roughness: 0.28,
        clearcoat: 0.88
      });

      const matGloveTex = new THREE.MeshStandardMaterial({
        map: this.texGlove,
        roughness: 0.80,
        metalness: 0.05
      });

      const matAlcantara = new THREE.MeshStandardMaterial({
        color: 0x161918,
        roughness: 0.90
      });

      const matAluminum = new THREE.MeshStandardMaterial({
        color: 0xc5cecb,
        metalness: 0.9,
        roughness: 0.22
      });

      this.steeringAssembly = new THREE.Group();
      this.steeringAssembly.position.set(0, 0.475, 0.43);
      this.steeringAssembly.rotation.x = -0.22;

      const matVoid = new THREE.MeshBasicMaterial({ color: 0x020202 });
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.32, 16), matVoid);
      column.rotation.x = Math.PI / 2;
      column.position.z = 0.17;
      const quickRelease = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.035, 18), matVoid);
      quickRelease.rotation.x = Math.PI / 2;
      quickRelease.position.z = 0.03;
      this.steeringAssembly.add(column, quickRelease);

      const wheelShape = new THREE.Shape();
      wheelShape.moveTo(-0.085, 0.080);
      wheelShape.lineTo(0.085, 0.080);
      wheelShape.quadraticCurveTo(0.115, 0.080, 0.125, 0.055);
      wheelShape.lineTo(0.140, 0.042);
      wheelShape.quadraticCurveTo(0.152, 0.015, 0.150, -0.025);
      wheelShape.quadraticCurveTo(0.145, -0.072, 0.112, -0.078);
      wheelShape.lineTo(0.078, -0.078);
      wheelShape.quadraticCurveTo(0.068, -0.065, 0.058, -0.065);
      wheelShape.lineTo(-0.058, -0.065);
      wheelShape.quadraticCurveTo(-0.068, -0.065, -0.078, -0.078);
      wheelShape.lineTo(-0.112, -0.078);
      wheelShape.quadraticCurveTo(-0.145, -0.072, -0.150, -0.025);
      wheelShape.quadraticCurveTo(-0.152, 0.015, -0.140, 0.042);
      wheelShape.lineTo(-0.125, 0.055);
      wheelShape.quadraticCurveTo(-0.115, 0.080, -0.085, 0.080);

      const wheelGeo = new THREE.ExtrudeGeometry(wheelShape, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 3
      });
      wheelGeo.translate(0, 0, -0.009);

      const wheelBody = new THREE.Mesh(wheelGeo, matCarbon);
      wheelBody.castShadow = true;
      wheelBody.receiveShadow = true;
      this.steeringAssembly.add(wheelBody);

      const bezel = new THREE.Mesh(
        new THREE.BoxGeometry(0.124, 0.064, 0.006),
        new THREE.MeshPhysicalMaterial({ color: 0x0b0e0d, metalness: 0.5, roughness: 0.12, clearcoat: 1 })
      );
      bezel.position.set(0, 0.022, -0.012);
      this.steeringAssembly.add(bezel);

      this._updateWheelLCD();
      const lcdMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.114, 0.056),
        new THREE.MeshBasicMaterial({ map: this.lcdTex })
      );
      lcdMesh.position.set(0, 0.022, -0.0155);
      lcdMesh.rotation.y = Math.PI;
      this.steeringAssembly.add(lcdMesh);

      const ledHousing = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.014, 0.006), matAlcantara);
      ledHousing.position.set(0, 0.065, -0.012);
      this.steeringAssembly.add(ledHousing);

      this.rpmLedMeshes = [];
      for (let i = 0; i < 15; i++) {
        const col = i < 5 ? 0x00e676 : i < 10 ? 0xff2a2a : 0x00b4ff;
        const led = new THREE.Mesh(
          new THREE.SphereGeometry(0.003, 8, 8),
          new THREE.MeshBasicMaterial({ color: col })
        );
        led.position.set(-0.066 + i * 0.0094, 0.065, -0.0155);
        this.steeringAssembly.add(led);
        this.rpmLedMeshes.push({ mesh: led, baseColor: col });
      }

      const dials = [
        [-0.044, -0.024, 0xd92b2b],
        [-0.015, -0.024, 0xeaeff0],
        [ 0.015, -0.024, 0x00a8e8],
        [ 0.044, -0.024, 0xf2c94c],
        [-0.024, -0.050, 0x9b51e0],
        [ 0.024, -0.050, 0x27ae60]
      ];
      dials.forEach(([dx, dy, dc]) => {
        const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.012, 0.006, 16), matAluminum);
        baseRing.rotation.x = Math.PI / 2;
        baseRing.position.set(dx, dy, -0.014);
        const knob = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0085, 0.0095, 0.012, 14),
          new THREE.MeshStandardMaterial({ color: dc, roughness: 0.3, metalness: 0.25 })
        );
        knob.rotation.x = Math.PI / 2;
        knob.position.set(dx, dy, -0.018);
        this.steeringAssembly.add(baseRing, knob);
      });

      const sideButtons = [
        [-0.088, 0.036, 0x00e676], [-0.092, 0.012, 0xffb300], [-0.088, -0.014, 0x00b4ff], [-0.082, -0.042, 0xeaeff0],
        [ 0.088, 0.036, 0xff2a2a], [ 0.092, 0.012, 0xcedc00], [ 0.088, -0.014, 0xffffff], [ 0.082, -0.042, 0xff8c00]
      ];
      sideButtons.forEach(([bx, by, bc]) => {
        const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.005, 12), matAluminum);
        guard.rotation.x = Math.PI / 2;
        guard.position.set(bx, by, -0.013);
        const btn = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0055, 0.0055, 0.009, 12),
          new THREE.MeshStandardMaterial({ color: bc, roughness: 0.25 })
        );
        btn.rotation.x = Math.PI / 2;
        btn.position.set(bx, by, -0.016);
        this.steeringAssembly.add(guard, btn);
      });

      [-1, 1].forEach((side) => {
        const thumbRoller = new THREE.Mesh(
          new THREE.CylinderGeometry(0.011, 0.011, 0.016, 16),
          new THREE.MeshStandardMaterial({ color: side < 0 ? 0xff453a : 0x00d8ff, metalness: 0.4, roughness: 0.3 })
        );
        thumbRoller.rotation.z = Math.PI / 2;
        thumbRoller.position.set(side * 0.114, 0.048, -0.011);
        this.steeringAssembly.add(thumbRoller);

        const gripCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.130, 0.042, 0.0),
          new THREE.Vector3(side * 0.139, -0.005, 0.002),
          new THREE.Vector3(side * 0.128, -0.056, 0.0)
        ]);
        this.steeringAssembly.add(new THREE.Mesh(new THREE.TubeGeometry(gripCurve, 14, 0.019, 12, false), matAlcantara));

        const shiftPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.026, 0.005), matCarbon);
        shiftPaddle.position.set(side * 0.095, 0.016, 0.026);
        this.steeringAssembly.add(shiftPaddle);

        const armSections = [
          { cx: side * 0.185, cy: -0.155, cz: -0.32, rx: 0.046, ry: 0.042 },
          { cx: side * 0.165, cy: -0.105, cz: -0.18, rx: 0.038, ry: 0.036 },
          { cx: side * 0.146, cy: -0.055, cz: -0.07, rx: 0.030, ry: 0.028 },
          { cx: side * 0.140, cy: -0.020, cz: -0.025, rx: 0.028, ry: 0.034 },
          { cx: side * 0.126, cy: -0.004, cz: -0.018, rx: 0.024, ry: 0.036 },
          { cx: side * 0.112, cy: -0.006, cz: -0.005, rx: 0.012, ry: 0.030 }
        ];

        const pos = [];
        const uv = [];
        const idx = [];
        const nS = armSections.length;
        const nP = 18;
        for (let i = 0; i < nS; i++) {
          const s = armSections[i];
          const v = i / (nS - 1);
          for (let j = 0; j < nP; j++) {
            const u = j / (nP - 1);
            const phi = u * Math.PI * 2;
            pos.push(
              s.cx + Math.cos(phi) * s.rx,
              s.cy + Math.sin(phi) * s.ry,
              s.cz + Math.sin(phi) * 0.006
            );
            uv.push(u, v);
          }
        }
        for (let i = 0; i < nS - 1; i++) {
          for (let j = 0; j < nP - 1; j++) {
            const a = i * nP + j;
            const b = (i + 1) * nP + j;
            const c = (i + 1) * nP + (j + 1);
            const d = i * nP + (j + 1);
            idx.push(a, b, d);
            idx.push(b, c, d);
          }
        }
        const armGeo = new THREE.BufferGeometry();
        armGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        armGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        armGeo.setIndex(idx);
        armGeo.computeVertexNormals();
        const armMesh = new THREE.Mesh(armGeo, matGloveTex);
        armMesh.castShadow = true;
        armMesh.receiveShadow = true;
        this.steeringAssembly.add(armMesh);

        const thumbCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.132, 0.012, -0.018),
          new THREE.Vector3(side * 0.122, 0.032, -0.022),
          new THREE.Vector3(side * 0.114, 0.046, -0.016)
        ]);
        this.steeringAssembly.add(new THREE.Mesh(new THREE.TubeGeometry(thumbCurve, 10, 0.0095, 8, false), matGloveTex));
      });

      this.carRig.add(this.steeringAssembly);
    }

    // ========================================================================
    // 3. PISTA REALISTA (ZEBRAS VERMELHAS, ALAMBRADO, ARQUIBANCADAS & TORRES)
    // ========================================================================
    _buildTrackEnvironment() {
      const matAsphalt = new THREE.MeshStandardMaterial({ map: this.texAsphalt, roughness: 0.85 });
      const matKerb = new THREE.MeshStandardMaterial({ map: this.texKerb, roughness: 0.72 });
      const matGrass = new THREE.MeshStandardMaterial({ map: this.texGrass, roughness: 0.95 });
      const matConcrete = new THREE.MeshStandardMaterial({ color: 0xc2c8c7, roughness: 0.8 });
      const matBarrier = new THREE.MeshStandardMaterial({ color: 0x9aa3a6, metalness: 0.65, roughness: 0.35 });
      const matFence = new THREE.MeshBasicMaterial({ map: this.texCatchFence, transparent: true, side: THREE.DoubleSide });
      const matGrandstand = new THREE.MeshStandardMaterial({ map: this.texGrandstand, roughness: 0.75 });
      const matRoof = new THREE.MeshStandardMaterial({ color: 0xebf0f2, roughness: 0.45 });
      const matDarkMetal = new THREE.MeshStandardMaterial({ color: 0x1b2120, metalness: 0.5, roughness: 0.5 });
      const matBridgeBanner = new THREE.MeshStandardMaterial({ map: this.texBridgeBanner, roughness: 0.45 });
      const matTrunk = new THREE.MeshStandardMaterial({ color: 0x5c4a3a, roughness: 0.9 });
      const matLeaf = new THREE.MeshStandardMaterial({ color: 0x2d5e35, roughness: 0.85 });

      const buildChunk = (zStart) => {
        const chunk = new THREE.Group();
        chunk.position.z = zStart;
        const len = this.chunkLength;

        const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, len), matGrass);
        grass.rotation.x = -Math.PI / 2;
        grass.position.set(0, -0.02, len / 2);
        grass.receiveShadow = true;
        chunk.add(grass);

        const road = new THREE.Mesh(new THREE.PlaneGeometry(15, len), matAsphalt);
        road.rotation.x = -Math.PI / 2;
        road.position.set(0, 0.0, len / 2);
        road.receiveShadow = true;
        chunk.add(road);

        [-1, 1].forEach((side) => {
          const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, len), matKerb);
          kerb.position.set(side * 7.85, 0.02, len / 2);
          kerb.receiveShadow = true;
          chunk.add(kerb);

          const runoffStrip = new THREE.Mesh(
            new THREE.PlaneGeometry(1.8, len),
            new THREE.MeshStandardMaterial({ color: 0x0088b8, roughness: 0.85 })
          );
          runoffStrip.rotation.x = -Math.PI / 2;
          runoffStrip.position.set(side * 9.2, 0.005, len / 2);
          chunk.add(runoffStrip);

          const wall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, len), matConcrete);
          wall.position.set(side * 11.2, 0.47, len / 2);
          wall.castShadow = true;
          wall.receiveShadow = true;
          chunk.add(wall);

          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.35, len), matBarrier);
          rail.position.set(side * 10.95, 0.65, len / 2);
          chunk.add(rail);

          const fence = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.2), matFence);
          fence.rotation.y = Math.PI / 2;
          fence.position.set(side * 11.2, 2.05, len / 2);
          chunk.add(fence);

          for (let p = 10; p < len; p += 16) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.2, 0.10), matDarkMetal);
            post.position.set(side * 11.2, 1.6, p);
            chunk.add(post);
          }

          for (let lt = 22; lt < len; lt += 55) {
            const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 14, 8), matConcrete);
            tower.position.set(side * 14.2, 7.0, lt);
            const floodHead = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 0.4), matDarkMetal);
            floodHead.position.set(side * 13.6, 13.8, lt);
            chunk.add(tower, floodHead);
          }

          for (let tr = 15; tr < len; tr += 18) {
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 5.2, 6), matTrunk);
            trunk.position.set(side * 28, 2.6, tr);
            const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1, 0), matLeaf);
            crown.scale.set(1.3, 0.65, 1.3);
            crown.position.set(side * 28, 5.4, tr);
            chunk.add(trunk, crown);
          }
        });

        const stand = new THREE.Mesh(new THREE.BoxGeometry(11, 6.2, 68), matGrandstand);
        stand.position.set(-22, 3.1, 76);
        stand.castShadow = true;
        const standRoof = new THREE.Mesh(new THREE.BoxGeometry(13, 0.35, 70), matRoof);
        standRoof.position.set(-20.5, 8.1, 76);
        standRoof.rotation.z = -0.16;
        chunk.add(stand, standRoof);

        const marinaBase = new THREE.Mesh(new THREE.BoxGeometry(12, 8.0, 84), new THREE.MeshStandardMaterial({ color: 0xe6ecee, roughness: 0.5 }));
        marinaBase.position.set(22.5, 4.0, 128);
        marinaBase.castShadow = true;
        const marinaDeck = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 84), new THREE.MeshStandardMaterial({ color: 0x00594f, roughness: 0.4 }));
        marinaDeck.position.set(16.4, 5.0, 128);
        const marinaGlass = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.8, 78), new THREE.MeshStandardMaterial({ color: 0x6298b8, metalness: 0.85, roughness: 0.12 }));
        marinaGlass.position.set(16.4, 2.9, 128);
        chunk.add(marinaBase, marinaDeck, marinaGlass);

        const bridgeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8.2, 1.4), matDarkMetal);
        bridgeLeft.position.set(-11.4, 4.1, 165);
        const bridgeRight = bridgeLeft.clone();
        bridgeRight.position.x = 11.4;
        const bridgeSpan = new THREE.Mesh(new THREE.BoxGeometry(23.6, 2.4, 1.2), matBridgeBanner);
        bridgeSpan.position.set(0, 7.2, 165);
        bridgeSpan.castShadow = true;
        chunk.add(bridgeLeft, bridgeRight, bridgeSpan);

        this.scene.add(chunk);
        return chunk;
      };

      this.trackChunks = [buildChunk(0), buildChunk(this.chunkLength)];
    }

    start() {
      if (this.active) return;
      this._initThree();
      this.active = true;
      this.speed = 235;
      this.steer = 0;
      this.steerTarget = 0;
      this._loop();
    }

    stop() {
      this.active = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _updateGameHUD(rpmNorm) {
      const rpmEl = document.getElementById('hud-pov-rpm');
      const gearEl = document.getElementById('hud-pov-gear');
      const speedEl = document.getElementById('hud-pov-speed');
      const lapEl = document.getElementById('hud-lap-current');
      const drsFill = document.getElementById('hud-drs-fill');
      const leds = document.querySelectorAll('#hud-pov-leds span');
      const mapPath = document.getElementById('minimap-path');
      const mapDot = document.getElementById('minimap-player-dot');

      const rpmVal = Math.round(7200 + rpmNorm * 5400);
      if (rpmEl) rpmEl.textContent = String(rpmVal);
      if (gearEl) gearEl.textContent = String(this.gear);
      if (speedEl) speedEl.textContent = String(Math.round(this.speed));
      if (drsFill) drsFill.style.width = this.drs ? '100%' : '20%';

      if (leds.length) {
        const lit = Math.round(rpmNorm * leds.length);
        leds.forEach((led, idx) => {
          led.classList.toggle('on', idx < lit);
          led.classList.toggle('hi', idx >= 7);
        });
      }

      if (lapEl) {
        const sec = 20 + (this.time % 59);
        const whole = Math.floor(sec);
        const ms = Math.floor((sec - whole) * 1000);
        lapEl.textContent = `1:${String(whole).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
      }

      if (mapPath && mapDot && typeof mapPath.getTotalLength === 'function') {
        const total = mapPath.getTotalLength();
        const prog = ((this.time * 0.04) % 1) * total;
        const pt = mapPath.getPointAtLength(prog);
        mapDot.setAttribute('cx', pt.x.toFixed(1));
        mapDot.setAttribute('cy', pt.y.toFixed(1));
      }
    }

    _loop() {
      if (!this.active || !this.initialized) return;
      this.rafId = requestAnimationFrame(() => this._loop());

      const dt = 0.016;
      this.time += dt;

      if (this.keys.left) this.steerTarget = -0.85;
      else if (this.keys.right) this.steerTarget = 0.85;
      this.steer += (this.steerTarget - this.steer) * 0.12;

      if (this.keys.up) {
        this.speed = Math.min(358, this.speed + 58 * dt);
      } else if (this.keys.down) {
        this.speed = Math.max(90, this.speed - 145 * dt);
      } else {
        const cruiseTarget = 334 + Math.sin(this.time * 0.7) * 18 - Math.abs(this.steer) * 30;
        this.speed += (cruiseTarget - this.speed) * 0.04;
      }

      if (this.speed < 120) this.gear = 3;
      else if (this.speed < 165) this.gear = 4;
      else if (this.speed < 215) this.gear = 5;
      else if (this.speed < 265) this.gear = 6;
      else if (this.speed < 312) this.gear = 7;
      else this.gear = 8;

      const metersPerSec = this.speed / 3.6;
      this.trackChunks.forEach((chunk) => {
        chunk.position.z -= metersPerSec * dt;
        if (chunk.position.z < -this.chunkLength) {
          chunk.position.z += this.chunkLength * 2;
        }
      });

      const targetCarX = -this.steer * 4.2;
      this.carRig.position.x += (targetCarX - this.carRig.position.x) * 0.08;
      this.carRig.rotation.y = -this.steer * 0.06;
      this.carRig.rotation.z = this.steer * 0.018;

      if (this.steeringAssembly) {
        this.steeringAssembly.rotation.z = this.steer * 0.65;
      }
      this.frontWheelPivots.forEach((pivot) => {
        pivot.rotation.y = -this.steer * 0.24;
      });
      this.frontWheelSpins.forEach((tire) => {
        tire.rotation.x += metersPerSec * dt * 2.6;
      });

      const rpmNorm = Math.max(0.3, Math.min(1, (this.speed - 110) / 245));
      const litCount = Math.round(rpmNorm * this.rpmLedMeshes.length);
      this.rpmLedMeshes.forEach((item, idx) => {
        item.mesh.material.color.setHex(idx < litCount ? item.baseColor : 0x1a201f);
      });
      this._updateWheelLCD();

      const vibY = Math.sin(this.time * 42) * (this.speed / 350) * 0.0020;
      const vibX = Math.cos(this.time * 31) * (this.speed / 350) * 0.0009;
      this.camera.position.set(
        this.carRig.position.x + vibX,
        0.705 + vibY,
        0.135
      );
      this.camera.lookAt(
        this.carRig.position.x - this.steer * 1.4,
        0.525,
        12.0
      );

      this._updateGameHUD(rpmNorm);
      this.renderer.render(this.scene, this.camera);
    }
  }

  global.DriverPOVScene = DriverPOVScene;
})(window);
