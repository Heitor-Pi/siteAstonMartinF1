/* ==========================================================================
   ASTON MARTIN AMR23 — CONTROLADOR SKETCHFAB VIEWER API (v1.12.1) + POV PILOTO
   ========================================================================== */

(function (global) {
  'use strict';

  const SKETCHFAB_MODEL_UID = 'f6ba825a43b146a9b669934a4e1fd529';

  const THEME_BACKGROUNDS = {
    night: [0.02, 0.047, 0.039],
    emerald: [0.0, 0.275, 0.239],
    editorial: [0.063, 0.129, 0.114],
    studio: [0.867, 0.890, 0.878],
    'studio-silver': [0.812, 0.839, 0.824]
  };

  class SketchfabCarController {
    constructor(iframe, options = {}) {
      this.iframe = iframe;
      this.onReady = options.onReady || function () {};
      this.onError = options.onError || function () {};
      this.onCockpitDoubleClick = options.onCockpitDoubleClick || function () {};

      this.api = null;
      this.isReady = false;
      this.isActive = true;
      this.isGarageMode = false;
      this.isDriverPOV = false;

      // Valores de referência obtidos dinamicamente do modelo real no viewerready
      this.baseTarget = [0, 0, 0];
      this.baseDist = 5.5;
      this.baseYaw = -0.62;
      this.basePitch = 0.22;
      this.baseFov = 45;

      // Calibração do cockpit & direção frontal do carro no espaço Sketchfab
      this.povForwardAngle = 0;
      this.povAngleStep = 0;
      this.povHeightOffset = 0; // ajuste fino vertical para altura do capacete/T-Cam
      this.povCockpitPos = null;
      this.povHeadTarget = { yaw: 0, pitch: 0 };
      this.povHeadCurrent = { yaw: 0, pitch: 0 };

      this.lastClickTime = 0;

      this.targetCam = { yawOffset: 0, pitch: 0.22, distFactor: 1.0, panRight: 0 };
      this.currentCam = { yawOffset: 0, pitch: 0.22, distFactor: 1.0, panRight: 0 };
      this.lastSentCam = { yawOffset: null, pitch: null, distFactor: null, panRight: null };
      this.lastTheme = null;

      this._initViewer();
      this._animate();
    }

    _initViewer() {
      if (typeof global.Sketchfab !== 'function') {
        this.onError(new Error('Sketchfab Viewer API não carregou.'));
        return;
      }

      const client = new global.Sketchfab('1.12.1', this.iframe);
      client.init(SKETCHFAB_MODEL_UID, {
        autostart: 1,
        preload: 1,
        camera: 0,
        transparent: 1,
        ui_controls: 0,
        ui_infos: 0,
        ui_stop: 0,
        ui_watermark: 0,
        ui_hint: 0,
        ui_help: 0,
        ui_settings: 0,
        ui_vr: 0,
        ui_fullscreen: 0,
        ui_annotations: 0,
        scrollwheel: 0,
        dnt: 1,
        success: (api) => {
          this.api = api;
          api.start();
          api.addEventListener('viewerready', () => {
            this._onViewerReady();
          });
        },
        error: () => {
          this.onError(new Error('Erro ao inicializar o modelo no Sketchfab.'));
        }
      });
    }

    _detectOrientationFromScene() {
      if (!this.api || typeof this.api.getNodeMap !== 'function') return;

      this.api.getNodeMap((err, nodes) => {
        if (err || !nodes) return;

        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;
        let minZ = Infinity, maxZ = -Infinity;
        let frontNodePos = null;
        let rearNodePos = null;
        let cockpitNodePos = null;

        Object.values(nodes).forEach((node) => {
          if (!node || !Array.isArray(node.worldMatrix) || node.worldMatrix.length < 15) return;
          const x = node.worldMatrix[12];
          const y = node.worldMatrix[13];
          const z = node.worldMatrix[14];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;

          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;

          const name = (node.name || '').toLowerCase();
          if (/helmet|driver|cockpit|steering|wheel_st|head/.test(name)) {
            cockpitNodePos = [x, y, z];
          } else if (/front_wing|frontwing|nose/.test(name)) {
            frontNodePos = [x, y, z];
          } else if (/rear_wing|rearwing|diffuser|exhaust/.test(name)) {
            rearNodePos = [x, y, z];
          }
        });

        // 1. Se achou nós explícitos de frente e traseira, usa o vetor exato!
        if (frontNodePos && rearNodePos) {
          const fx = frontNodePos[0] - rearNodePos[0];
          const fy = frontNodePos[1] - rearNodePos[1];
          if (Math.hypot(fx, fy) > 0.01) {
            this.povForwardAngle = Math.atan2(fy, fx);
          }
        } else if (Number.isFinite(minX) && Number.isFinite(minY)) {
          // 2. Caso contrário, detecta o eixo mais longo (carro F1 é ~2.8x mais comprido que largo!)
          const spanX = maxX - minX;
          const spanY = maxY - minY;
          const heroDirX = Math.cos(this.baseYaw);
          const heroDirY = Math.sin(this.baseYaw);

          if (spanX > spanY * 1.15) {
            this.povForwardAngle = heroDirX >= 0 ? 0 : Math.PI;
          } else if (spanY > spanX * 1.15) {
            this.povForwardAngle = heroDirY >= 0 ? Math.PI / 2 : -Math.PI / 2;
          }
        }

        if (cockpitNodePos) {
          this.povCockpitPos = cockpitNodePos;
        }
      });
    }

    _onViewerReady() {
      this.api.getCameraLookAt((err, camera) => {
        if (!err && camera && Array.isArray(camera.position) && Array.isArray(camera.target)) {
          const [tx, ty, tz] = camera.target;
          const [px, py, pz] = camera.position;
          const dx = px - tx;
          const dy = py - ty;
          const dz = pz - tz;
          const horizDist = Math.hypot(dx, dy) || 0.001;

          this.baseTarget = [tx, ty, tz];
          this.baseDist = Math.hypot(dx, dy, dz) || 5.5;
          this.baseYaw = Math.atan2(dy, dx);
          this.basePitch = Math.atan2(dz, horizDist);

          // Estimativa inicial (refinada logo abaixo por _detectOrientationFromScene)
          this.povForwardAngle = Math.round(this.baseYaw / (Math.PI / 2)) * (Math.PI / 2);

          this.targetCam.pitch = this.basePitch;
          this.currentCam.pitch = this.basePitch;
        }

        this._detectOrientationFromScene();

        this.api.addEventListener(
          'click',
          (info) => {
            if (!info || info.instanceID === undefined) return;
            const now = Date.now();
            if (now - this.lastClickTime < 460) {
              this.lastClickTime = 0;
              this.onCockpitDoubleClick(info.position3D || null);
            } else {
              this.lastClickTime = now;
            }
          },
          { pick: 'fast' }
        );

        this.isReady = true;
        this.setThemeBackground(this.lastTheme || 'night');
        this.onReady();
      });
    }

    setActive(active) {
      this.isActive = active;
      if (active && this.isReady && !this.isGarageMode && !this.isDriverPOV) {
        this.lastSentCam.yawOffset = null;
      }
    }

    setGarageMode(enabled) {
      this.isGarageMode = enabled;
      if (!enabled && !this.isDriverPOV) {
        this.lastSentCam.yawOffset = null;
      }
    }

    setCameraTarget(target) {
      if (this.isGarageMode || this.isDriverPOV || !this.isActive) return;
      if (typeof target.yawOffset === 'number') this.targetCam.yawOffset = target.yawOffset;
      if (typeof target.pitch === 'number') this.targetCam.pitch = target.pitch;
      if (typeof target.distFactor === 'number') this.targetCam.distFactor = target.distFactor;
      if (typeof target.panRight === 'number') this.targetCam.panRight = target.panRight;
    }

    setThemeBackground(theme) {
      this.lastTheme = theme;
      if (!this.isReady || !this.api) return;
      const color = THEME_BACKGROUNDS[theme] || THEME_BACKGROUNDS.night;
      this.api.setBackground({ color });
    }

    // ========================================================================
    // MODO VISÃO DO PILOTO (COCKPIT POV AJUSTADO)
    // ========================================================================
    enterDriverPOV(hitPos) {
      if (!this.isReady || !this.api) return;
      this.isDriverPOV = true;
      this.povHeadTarget = { yaw: 0, pitch: 0 };
      this.povHeadCurrent = { yaw: 0, pitch: 0 };
      this.povHeightOffset = 0;

      if (Array.isArray(hitPos)) {
        this.povCockpitPos = hitPos;
      }

      if (typeof this.api.setFov === 'function') {
        this.api.setFov(68);
      }
      this._applyPOVCamera(0.9);
    }

    exitDriverPOV() {
      this.isDriverPOV = false;
      if (this.isReady && this.api && typeof this.api.setFov === 'function') {
        this.api.setFov(this.baseFov);
      }
      this.lastSentCam.yawOffset = null;
    }

    rotatePOVBase() {
      this.povAngleStep = (this.povAngleStep + 1) % 4;
      if (this.isDriverPOV) {
        this._applyPOVCamera(0.45);
      }
    }

    adjustPOVHeight(delta) {
      this.povHeightOffset = Math.max(-0.08, Math.min(0.14, this.povHeightOffset + delta));
      if (this.isDriverPOV) {
        this._applyPOVCamera(0.25);
      }
    }

    setPOVHeadLook(yawDelta, pitchDelta) {
      this.povHeadTarget.yaw = Math.max(-0.42, Math.min(0.42, yawDelta));
      this.povHeadTarget.pitch = Math.max(-0.18, Math.min(0.18, pitchDelta));
    }

    _applyPOVCamera(duration) {
      if (!this.isReady || !this.api) return;
      const fwdAngle = this.povForwardAngle + this.povAngleStep * (Math.PI / 2);
      const fwdX = Math.cos(fwdAngle);
      const fwdY = Math.sin(fwdAngle);

      const d = this.baseDist;
      const anchor = this.povCockpitPos || this.baseTarget;

      // Posiciona os olhos logo acima do topo do capacete / linha do T-Cam, um pouco à frente do encosto
      // para nunca ficar preso dentro da malha do capacete e enxergar perfeitamente o Halo, bico e rodas!
      const eyeZ = (this.povCockpitPos ? anchor[2] + d * 0.032 : this.baseTarget[2] + d * 0.092) +
                   this.povHeightOffset * d;

      const eye = [
        this.baseTarget[0] + fwdX * d * 0.025,
        this.baseTarget[1] + fwdY * d * 0.025,
        eyeZ
      ];

      const lookAngle = fwdAngle + this.povHeadCurrent.yaw;
      const lookFwdX = Math.cos(lookAngle);
      const lookFwdY = Math.sin(lookAngle);

      // Olha para frente e levemente para baixo (-0.08 * d) para enquadrar o bico e a asa dianteira
      const target = [
        eye[0] + lookFwdX * d * 0.85,
        eye[1] + lookFwdY * d * 0.85,
        eye[2] - d * 0.075 + this.povHeadCurrent.pitch * d * 0.35
      ];

      this.api.setCameraLookAt(eye, target, duration);
    }

    _computeEyeAndTarget(yawOffset, pitch, distFactor, panRight) {
      const yaw = this.baseYaw + yawOffset;
      const dist = this.baseDist * distFactor;
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      const rightX = -Math.sin(yaw);
      const rightY = Math.cos(yaw);
      const panDist = panRight * this.baseDist * 0.22;

      const target = [
        this.baseTarget[0] + rightX * panDist,
        this.baseTarget[1] + rightY * panDist,
        this.baseTarget[2]
      ];

      const eye = [
        target[0] + Math.cos(yaw) * cosP * dist,
        target[1] + Math.sin(yaw) * cosP * dist,
        target[2] + sinP * dist
      ];

      return { eye, target };
    }

    setPresetView(presetName) {
      if (!this.isReady || !this.api || this.isDriverPOV) return;
      const presets = {
        hero:  { yawOffset: 0,                 pitch: this.basePitch, distFactor: 1.0,  panRight: 0 },
        front: { yawOffset: 0.55,              pitch: 0.16,           distFactor: 0.96, panRight: 0 },
        side:  { yawOffset: Math.PI * 0.55,    pitch: 0.10,           distFactor: 1.06, panRight: 0 },
        rear:  { yawOffset: Math.PI * 1.12,    pitch: 0.18,           distFactor: 0.92, panRight: 0 },
        top:   { yawOffset: Math.PI * 2.0,     pitch: 1.38,           distFactor: 1.15, panRight: 0 }
      };

      const p = presets[presetName];
      if (!p) return;

      const { eye, target } = this._computeEyeAndTarget(
        p.yawOffset,
        p.pitch,
        p.distFactor,
        p.panRight
      );
      this.api.setCameraLookAt(eye, target, 1.0);
    }

    _animate() {
      requestAnimationFrame(() => this._animate());

      if (!this.isReady || !this.isActive || !this.api) return;

      if (this.isDriverPOV) {
        const dy = this.povHeadTarget.yaw - this.povHeadCurrent.yaw;
        const dp = this.povHeadTarget.pitch - this.povHeadCurrent.pitch;
        if (Math.abs(dy) > 0.001 || Math.abs(dp) > 0.001) {
          this.povHeadCurrent.yaw += dy * 0.12;
          this.povHeadCurrent.pitch += dp * 0.12;
          this._applyPOVCamera(0);
        }
        return;
      }

      if (this.isGarageMode) return;

      const lerpFactor = 0.10;
      this.currentCam.yawOffset += (this.targetCam.yawOffset - this.currentCam.yawOffset) * lerpFactor;
      this.currentCam.pitch += (this.targetCam.pitch - this.currentCam.pitch) * lerpFactor;
      this.currentCam.distFactor += (this.targetCam.distFactor - this.currentCam.distFactor) * lerpFactor;
      this.currentCam.panRight += (this.targetCam.panRight - this.currentCam.panRight) * lerpFactor;

      const changed =
        this.lastSentCam.yawOffset === null ||
        Math.abs(this.currentCam.yawOffset - this.lastSentCam.yawOffset) > 0.0005 ||
        Math.abs(this.currentCam.pitch - this.lastSentCam.pitch) > 0.0005 ||
        Math.abs(this.currentCam.distFactor - this.lastSentCam.distFactor) > 0.0005 ||
        Math.abs(this.currentCam.panRight - this.lastSentCam.panRight) > 0.0005;

      if (!changed) return;

      this.lastSentCam.yawOffset = this.currentCam.yawOffset;
      this.lastSentCam.pitch = this.currentCam.pitch;
      this.lastSentCam.distFactor = this.currentCam.distFactor;
      this.lastSentCam.panRight = this.currentCam.panRight;

      const { eye, target } = this._computeEyeAndTarget(
        this.currentCam.yawOffset,
        this.currentCam.pitch,
        this.currentCam.distFactor,
        this.currentCam.panRight
      );

      this.api.setCameraLookAt(eye, target, 0);
    }
  }

  global.SketchfabCarController = SketchfabCarController;
})(window);
