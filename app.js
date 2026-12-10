(function () {
  'use strict';

  const MODELS = window.PROJECTOR_DATA;
  const MATRIX_ROWS = window.MATRIX_ROWS;

  // Global state
  const state = {
    selectedId: MODELS[0].id,
    ambient: 8,         // 0..100
    distance: 2.6,      // 1.2..4.0 meters
    calibrated: true,   // true = real calibrated lumens, false = rated
    ceiling: false,     // gimbal tilt up
    lumenMode: 'both',  // 'both' | 'real'
    noiseId: 'wanbo-x5s',
    soundOn: false,
    compareA: 'all',
    compareB: 'wanbo-x5s',
    diffOnly: false,
    dossierId: MODELS[0].id,
    wizard: {
      room: 'dark',
      budget: '20k',
      ceiling: 'yes',
      os: 'full',
      gaming: 'no',
      priority: 'balanced'
    }
  };

  function getModel(id) {
    return MODELS.find((m) => m.id === id) || MODELS[0];
  }

  // =========================================================================
  // 1. FIRST VIEWPORT: MODEL RAIL + LIVE PROJECTION CANVAS
  // =========================================================================
  const modelRailEl = document.getElementById('modelRail');
  const canvas = document.getElementById('projectionCanvas');
  const ctx = canvas.getContext('2d');

  const ambientSlider = document.getElementById('ambientSlider');
  const distanceSlider = document.getElementById('distanceSlider');
  const ambientLabel = document.getElementById('ambientLabel');
  const distanceLabel = document.getElementById('distanceLabel');
  const calibratedToggle = document.getElementById('calibratedToggle');
  const ceilingToggle = document.getElementById('ceilingToggle');

  const hudDiagonal = document.getElementById('hudDiagonal');
  const hudCm = document.getElementById('hudCm');
  const hudNits = document.getElementById('hudNits');
  const hudThrow = document.getElementById('hudThrow');
  const hudStatus = document.getElementById('hudStatus');

  const consoleName = document.getElementById('consoleName');
  const consoleRole = document.getElementById('consoleRole');
  const consolePrice = document.getElementById('consolePrice');
  const consoleSpecs = document.getElementById('consoleSpecs');

  // Smooth animated canvas values
  const anim = {
    lumens: MODELS[0].realLumens,
    contrast: MODELS[0].contrastNumeric,
    throwRatio: MODELS[0].throwRatio,
    ambient: state.ambient,
    distance: state.distance,
    tilt: 0,
    phase: 0
  };

  function shortPrice(p) {
    const first = p.priceLabel.split('–')[0].trim();
    return first.endsWith('TL') ? first : `${first} TL`;
  }

  function buildModelRail() {
    modelRailEl.innerHTML = MODELS.map((m) => {
      const active = m.id === state.selectedId ? 'is-active' : '';
      return `
        <button type="button" class="model-tab ${active}" role="tab" aria-selected="${m.id === state.selectedId}" data-model-id="${m.id}">
          <div class="model-tab-top">
            <span class="model-tab-name">${m.shortName}</span>
            <span class="model-tab-price">${shortPrice(m)}</span>
          </div>
          <div class="model-tab-meta">
            <span class="mono">${m.ratedLumens} ${m.ratedLumensUnit}</span>
            <span>${m.hasGimbal ? 'Gimbal ' + m.gimbalMaxDeg + '°' : m.isSealed ? 'Kapalı Optik' : 'Tripod'}</span>
          </div>
        </button>
      `;
    }).join('');

    modelRailEl.querySelectorAll('.model-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedId = btn.dataset.modelId;
        const m = getModel(state.selectedId);
        if (!m.hasGimbal && state.ceiling) {
          state.ceiling = false;
        }
        updateBenchUI();
      });
    });
  }

  function computeProjectionMetrics(m) {
    // 16:9 geometry: width = distance / throwRatio
    const widthM = state.distance / m.throwRatio;
    const heightM = widthM * (9 / 16);
    const diagM = Math.sqrt(widthM * widthM + heightM * heightM);
    const diagIn = Math.round(diagM * 39.3701);
    const areaM2 = widthM * heightM;
    const activeLumens = state.calibrated ? m.realLumens : m.ratedLumens;
    // Screen luminance in nits (approx gain 1.0 matte white wall: lumens / (pi * area))
    const nits = Math.max(4, Math.round(activeLumens / (Math.PI * areaM2)));
    const ambientNits = Math.pow(state.ambient / 100, 1.55) * 95;
    const effectiveContrast = (nits + ambientNits) / Math.max(0.15, (nits / (m.contrastNumeric / 12)) + ambientNits);
    const overMax = diagIn > m.screenMax;

    return {
      widthCm: Math.round(widthM * 100),
      heightCm: Math.round(heightM * 100),
      diagIn,
      activeLumens,
      nits,
      effectiveContrast,
      overMax
    };
  }

  function updateBenchUI() {
    const m = getModel(state.selectedId);

    // Update rail active state
    modelRailEl.querySelectorAll('.model-tab').forEach((btn) => {
      const isAct = btn.dataset.modelId === state.selectedId;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });

    // Console header
    consoleName.textContent = m.name;
    consoleRole.textContent = m.role;
    consolePrice.textContent = m.priceLabel;

    // Sliders
    let ambText = 'Zifiri Karanlık';
    if (state.ambient > 15 && state.ambient <= 45) ambText = 'Loş Oda / Abajur';
    else if (state.ambient > 45 && state.ambient <= 75) ambText = 'Yarı Aydınlık';
    else if (state.ambient > 75) ambText = 'Gündüz Perde Açık';
    ambientLabel.textContent = `${ambText} (${state.ambient}%)`;
    distanceLabel.textContent = `${state.distance.toFixed(1)} m`;

    // Toggles
    calibratedToggle.classList.toggle('is-on', state.calibrated);
    calibratedToggle.setAttribute('aria-pressed', String(state.calibrated));
    calibratedToggle.querySelector('span').textContent = state.calibrated ? 'Gerçek Kalibreli' : 'Katalog İddiası';

    ceilingToggle.disabled = !m.hasGimbal;
    ceilingToggle.classList.toggle('is-on', state.ceiling && m.hasGimbal);
    ceilingToggle.setAttribute('aria-pressed', String(state.ceiling && m.hasGimbal));
    ceilingToggle.querySelector('span').textContent = m.hasGimbal
      ? (state.ceiling ? 'Tavan Modu Aktif' : `Tavana Çevir (${m.gimbalMaxDeg}°)`)
      : 'Gimbal Yok (Tripod)';

    // Console 4 quick specs
    consoleSpecs.innerHTML = `
      <div class="mini-spec">
        <span class="mini-spec-k">Sistem &amp; Lisans</span>
        <span class="mini-spec-v">${m.os}</span>
      </div>
      <div class="mini-spec">
        <span class="mini-spec-k">Optik Motor</span>
        <span class="mini-spec-v">${m.opticalEngine}</span>
      </div>
      <div class="mini-spec">
        <span class="mini-spec-k">Fan · Hoparlör</span>
        <span class="mini-spec-v mono">${m.fanDb} dB · ${m.speakerWatts}W</span>
      </div>
      <div class="mini-spec">
        <span class="mini-spec-k">Oyun Gecikmesi</span>
        <span class="mini-spec-v mono">${m.inputLagMs} ms</span>
      </div>
    `;

    // HUD readouts
    const metrics = computeProjectionMetrics(m);
    hudDiagonal.textContent = `${metrics.diagIn} inç`;
    hudCm.textContent = `${metrics.widthCm} × ${metrics.heightCm} cm`;
    hudNits.textContent = `${metrics.nits} nit`;
    hudThrow.textContent = `${m.throwRatio.toFixed(2)}:1`;

    hudStatus.classList.remove('is-good', 'is-warn', 'is-bad');
    if (metrics.overMax) {
      hudStatus.classList.add('is-bad');
      hudStatus.textContent = `Maks. ${m.screenMax}" sınırı aşıldı — mesafeyi kısalt`;
    } else if (metrics.effectiveContrast >= 7.5 && metrics.nits >= 26) {
      hudStatus.classList.add('is-good');
      hudStatus.textContent = 'Sinema kalitesinde canlı görüntü';
    } else if (metrics.effectiveContrast >= 3.2 && metrics.nits >= 16) {
      hudStatus.classList.add('is-warn');
      hudStatus.textContent = 'İzlenir ama renk/siyahlar solmaya başladı';
    } else {
      hudStatus.classList.add('is-bad');
      hudStatus.textContent = 'Ortam ışığı görüntüyü boğuyor — perdeyi kapat';
    }
  }

  ambientSlider.addEventListener('input', (e) => {
    state.ambient = Number(e.target.value);
    updateBenchUI();
  });

  distanceSlider.addEventListener('input', (e) => {
    state.distance = Number(e.target.value);
    updateBenchUI();
  });

  calibratedToggle.addEventListener('click', () => {
    state.calibrated = !state.calibrated;
    updateBenchUI();
  });

  ceilingToggle.addEventListener('click', () => {
    const m = getModel(state.selectedId);
    if (!m.hasGimbal) return;
    state.ceiling = !state.ceiling;
    updateBenchUI();
  });

  // Render live volumetric optical beam + simulated cinema frame on wall
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const nRect = noiseCanvas.getBoundingClientRect();
    if (nRect.width > 0 && nRect.height > 0) {
      noiseCanvas.width = Math.round(nRect.width * dpr);
      noiseCanvas.height = Math.round(nRect.height * dpr);
      nCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawProjectionScene() {
    const m = getModel(state.selectedId);
    const targetLumens = state.calibrated ? m.realLumens : m.ratedLumens;
    const targetTilt = (state.ceiling && m.hasGimbal) ? 1 : 0;

    // Exponential smoothing
    anim.lumens += (targetLumens - anim.lumens) * 0.1;
    anim.contrast += (m.contrastNumeric - anim.contrast) * 0.1;
    anim.throwRatio += (m.throwRatio - anim.throwRatio) * 0.1;
    anim.ambient += (state.ambient - anim.ambient) * 0.14;
    anim.distance += (state.distance - anim.distance) * 0.14;
    anim.tilt += (targetTilt - anim.tilt) * 0.12;
    anim.phase += 0.015;

    const W = canvas.clientWidth || 820;
    const H = canvas.clientHeight || 390;

    // 1. Room background responds physically to ambient light slider
    const ambRatio = anim.ambient / 100;
    const roomR = Math.round(10 + ambRatio * 96);
    const roomG = Math.round(9 + ambRatio * 91);
    const roomB = Math.round(8 + ambRatio * 82);
    ctx.fillStyle = `rgb(${roomR}, ${roomG}, ${roomB})`;
    ctx.fillRect(0, 0, W, H);

    // Subtle room perspective ceiling & floor lines
    ctx.strokeStyle = `rgba(243, 239, 231, ${0.06 + ambRatio * 0.08})`;
    ctx.lineWidth = 1;
    const wallLeft = W * 0.43;
    const floorY = H * 0.84;
    const ceilY = H * 0.12;
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(W, floorY);
    ctx.moveTo(0, ceilY);
    ctx.lineTo(W, ceilY);
    ctx.stroke();

    // Distance ruler ticks along floor (responsive to narrow widths)
    ctx.fillStyle = `rgba(243, 239, 231, ${0.34 + ambRatio * 0.25})`;
    ctx.font = `500 ${W < 460 ? 10 : 11}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`MESAFE: ${anim.distance.toFixed(1)} m`, 14, floorY + 21);
    ctx.textAlign = 'right';
    ctx.fillText(anim.tilt > 0.5 ? 'TAVAN YANSITMA' : 'DUVAR / PERDE', W - 14, floorY + 21);
    ctx.textAlign = 'left';

    // Projector physical position shifts horizontally with distance (closer = further right)
    const distNorm = (anim.distance - 1.2) / (4.0 - 1.2); // 0..1
    const projX = W * (0.29 - distNorm * 0.18);
    const projY = floorY - 34;

    // Screen size grows with distance / throwRatio
    const rawDiag = ((anim.distance / anim.throwRatio) * 1.147) * 39.37;
    const sizeScale = Math.max(0.45, Math.min(1.0, rawDiag / 132));

    let scrX, scrY, scrW, scrH;
    if (anim.tilt < 0.5) {
      // Wall projection on right half
      scrW = W * 0.46 * sizeScale;
      scrH = scrW * (9 / 16);
      scrX = W * 0.94 - scrW;
      scrY = (ceilY + floorY) * 0.48 - scrH * 0.5;
    } else {
      // Ceiling projection plane at top
      scrW = W * 0.50 * sizeScale;
      scrH = Math.min(H * 0.34, scrW * 0.44);
      scrX = Math.min(W - scrW - 22, projX + 40);
      scrY = ceilY + 12;
    }

    // Blend smoothly during gimbal rotation
    const wallW = W * 0.46 * sizeScale;
    const wallH = wallW * (9 / 16);
    const wallX = W * 0.94 - wallW;
    const wallY = (ceilY + floorY) * 0.48 - wallH * 0.5;

    const ceilW = W * 0.46 * sizeScale;
    const ceilH = Math.min(H * 0.36, ceilW * 0.50);
    const ceilX = Math.max(projX - 10, W * 0.36);
    const ceilYPos = ceilY + 14;

    const t = anim.tilt;
    scrX = wallX + (ceilX - wallX) * t;
    scrY = wallY + (ceilYPos - wallY) * t;
    scrW = wallW + (ceilW - wallW) * t;
    scrH = wallH + (ceilH - wallH) * t;

    // Lens exit point
    const lensAngle = -t * 1.12;
    const lensX = projX + Math.cos(lensAngle) * 28;
    const lensY = projY - 12 + Math.sin(lensAngle) * 28;

    // 2. Volumetric Light Cone
    const lumenStrength = Math.min(1.0, anim.lumens / 720);
    const coneAlpha = (0.28 * lumenStrength + 0.06) * (1 - ambRatio * 0.55);
    const beamGrad = ctx.createLinearGradient(lensX, lensY, scrX + scrW * 0.5, scrY + scrH * 0.5);
    beamGrad.addColorStop(0, `rgba(247, 198, 120, ${Math.min(0.65, coneAlpha * 2.1)})`);
    beamGrad.addColorStop(0.55, `rgba(232, 155, 60, ${coneAlpha * 0.72})`);
    beamGrad.addColorStop(1, `rgba(243, 239, 231, ${coneAlpha * 0.2})`);

    // Smoothly connect lens to screen corners without snapping at t=0.5
    const corner1X = scrX;
    const corner1Y = scrY * (1 - t) + (scrY + scrH) * t;
    const corner2X = scrX * (1 - t) + (scrX + scrW) * t;
    const corner2Y = scrY + scrH;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(lensX, lensY - 4);
    ctx.lineTo(corner1X, corner1Y);
    ctx.lineTo(corner2X, corner2Y);
    ctx.lineTo(lensX, lensY + 4);
    ctx.closePath();
    ctx.fillStyle = beamGrad;
    ctx.fill();

    // Subtle floating dust motes inside the beam
    for (let i = 0; i < 14; i++) {
      const f = ((i * 0.073 + anim.phase * 0.08) % 1);
      const px = lensX + (scrX - lensX) * f;
      const spreadY = (scrY + scrH * 0.5 - lensY) * f + Math.sin(anim.phase * 1.7 + i * 2.3) * (14 + f * 38);
      const py = lensY + spreadY;
      ctx.fillStyle = `rgba(255, 224, 170, ${(1 - f) * coneAlpha * 0.9})`;
      ctx.beginPath();
      ctx.arc(px, py, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Projection Screen Frame & Live Procedural Cinema Image
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(scrX, scrY, scrW, scrH, 4);
    ctx.clip();

    // Base wall color underneath screen
    ctx.fillStyle = `rgb(${roomR + 8}, ${roomG + 7}, ${roomB + 6})`;
    ctx.fillRect(scrX, scrY, scrW, scrH);

    // Physical brightness & black-floor washout calculation
    const areaNorm = Math.pow(sizeScale, 1.35);
    const perceivedBright = Math.min(1.08, (anim.lumens / 520) / Math.max(0.55, areaNorm));
    const washout = Math.min(0.88, (ambRatio * 0.92) / Math.max(0.32, perceivedBright));
    const blackFloor = Math.min(0.34, 0.04 + (1 - Math.min(1, anim.contrast / 4200)) * 0.16 + washout * 0.55);

    // Cinema Scene: Nocturnal mountain skyline + golden horizon + dark silhouette cabin
    const skyGrad = ctx.createLinearGradient(scrX, scrY, scrX, scrY + scrH);
    const topL = Math.round(14 + blackFloor * 145);
    const midL = Math.round(34 + perceivedBright * 76);
    skyGrad.addColorStop(0, `rgb(${topL}, ${topL + 6}, ${topL + 18})`);
    skyGrad.addColorStop(0.58, `rgb(${Math.round(midL * 1.15)}, ${Math.round(midL * 0.72)}, ${Math.round(midL * 0.42)})`);
    skyGrad.addColorStop(0.82, `rgb(${Math.min(255, Math.round(145 * perceivedBright + 45))}, ${Math.min(230, Math.round(92 * perceivedBright + 30))}, ${Math.min(190, Math.round(48 * perceivedBright + 22))})`);
    skyGrad.addColorStop(1, `rgb(${topL}, ${topL}, ${topL + 4})`);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(scrX, scrY, scrW, scrH);

    // Sun / Cinema highlight disc
    const sunX = scrX + scrW * (0.64 + Math.sin(anim.phase * 0.35) * 0.02);
    const sunY = scrY + scrH * 0.52;
    const sunR = scrH * 0.17;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, sunR * 2.2);
    sunGrad.addColorStop(0, `rgba(255, 240, 200, ${Math.min(0.95, 0.4 + perceivedBright * 0.55)})`);
    sunGrad.addColorStop(0.45, `rgba(232, 155, 60, ${Math.min(0.55, perceivedBright * 0.45)})`);
    sunGrad.addColorStop(1, 'rgba(232, 155, 60, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Mountain silhouettes to demonstrate dark-scene contrast
    const mtnColor = `rgb(${Math.round(16 + blackFloor * 140)}, ${Math.round(15 + blackFloor * 132)}, ${Math.round(17 + blackFloor * 124)})`;
    ctx.fillStyle = mtnColor;
    ctx.beginPath();
    ctx.moveTo(scrX, scrY + scrH);
    ctx.lineTo(scrX, scrY + scrH * 0.70);
    ctx.lineTo(scrX + scrW * 0.22, scrY + scrH * 0.50);
    ctx.lineTo(scrX + scrW * 0.44, scrY + scrH * 0.68);
    ctx.lineTo(scrX + scrW * 0.72, scrY + scrH * 0.44);
    ctx.lineTo(scrX + scrW, scrY + scrH * 0.64);
    ctx.lineTo(scrX + scrW, scrY + scrH);
    ctx.closePath();
    ctx.fill();

    // Cinema letterbox bars (2.39:1 feel) + crisp subtitle text test
    const barH = scrH * 0.11;
    ctx.fillStyle = `rgba(${Math.round(12 + blackFloor * 150)}, ${Math.round(11 + blackFloor * 145)}, ${Math.round(10 + blackFloor * 135)}, 0.94)`;
    ctx.fillRect(scrX, scrY, scrW, barH);
    ctx.fillRect(scrX, scrY + scrH - barH, scrW, barH);

    // Ambient washout veil over entire screen
    if (washout > 0.04) {
      ctx.fillStyle = `rgba(218, 210, 196, ${washout * 0.68})`;
      ctx.fillRect(scrX, scrY, scrW, scrH);
    }

    // Dimness attenuation for low-lumen projectors even in dark
    if (perceivedBright < 0.72) {
      ctx.fillStyle = `rgba(10, 9, 8, ${(0.72 - perceivedBright) * 0.65})`;
      ctx.fillRect(scrX, scrY, scrW, scrH);
    }

    // Crisp on-screen diagnostic overlay
    const textAlpha = Math.max(0.24, Math.min(0.95, 1 - washout * 0.8));
    ctx.fillStyle = `rgba(248, 244, 236, ${textAlpha})`;
    ctx.font = `600 ${Math.max(10, Math.round(scrW * 0.036))}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `${m.shortName.toUpperCase()} · ${Math.round(anim.lumens)} ${state.calibrated ? 'GERÇEK' : m.ratedLumensUnit}`,
      scrX + 10,
      scrY + barH + 18
    );

    ctx.font = `500 ${Math.max(8, Math.round(scrW * 0.032))}px "Manrope", sans-serif`;
    ctx.textAlign = 'center';
    const subText = scrW < 230 ? '“Kontrast & netlik testi”' : '“Altyazı keskinliği ve karanlık sahne kontrast testi”';
    ctx.fillText(subText, scrX + scrW * 0.5, scrY + scrH - barH - 7);
    ctx.textAlign = 'left';

    ctx.restore();

    // Screen border
    ctx.strokeStyle = rawDiag > m.screenMax
      ? 'rgba(220, 84, 65, 0.85)'
      : `rgba(243, 239, 231, ${0.28 - ambRatio * 0.1})`;
    ctx.lineWidth = rawDiag > m.screenMax ? 2 : 1;
    ctx.strokeRect(scrX, scrY, scrW, scrH);

    // 4. Precision Projector Silhouette + Gimbal Stand
    ctx.save();
    ctx.translate(projX, projY);

    // Base stand or tripod
    ctx.strokeStyle = '#9E9487';
    ctx.lineWidth = 2;
    if (m.hasGimbal) {
      // U-shaped gimbal cradle
      ctx.beginPath();
      ctx.moveTo(-22, 34);
      ctx.lineTo(22, 34);
      ctx.moveTo(0, 34);
      ctx.lineTo(0, 12);
      ctx.moveTo(-16, 12);
      ctx.lineTo(16, 12);
      ctx.moveTo(-16, 12);
      ctx.lineTo(-16, -12);
      ctx.stroke();
    } else {
      // Table foot / tripod legs
      ctx.beginPath();
      ctx.moveTo(-18, 34);
      ctx.lineTo(-6, 8);
      ctx.moveTo(18, 34);
      ctx.lineTo(6, 8);
      ctx.moveTo(-22, 34);
      ctx.lineTo(22, 34);
      ctx.stroke();
    }

    // Rotating body
    ctx.translate(0, -12);
    ctx.rotate(lensAngle);
    ctx.fillStyle = '#24201C';
    ctx.strokeStyle = '#E89B3C';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-26, -14, 52, 28, 6);
    ctx.fill();
    ctx.stroke();

    // Glowing lens front
    ctx.fillStyle = '#F7B75D';
    ctx.beginPath();
    ctx.roundRect(24, -8, 6, 16, 2);
    ctx.fill();

    // Ventilation slots
    ctx.strokeStyle = 'rgba(243, 239, 231, 0.25)';
    ctx.lineWidth = 1.2;
    for (let v = -16; v <= -4; v += 4) {
      ctx.beginPath();
      ctx.moveTo(v, -8);
      ctx.lineTo(v, 8);
      ctx.stroke();
    }
    ctx.restore();

    requestAnimationFrame(drawProjectionScene);
  }

  // =========================================================================
  // 2. LUMEN TRUTH BAR CHART
  // =========================================================================
  const lumenBarsEl = document.getElementById('lumenBars');

  function renderLumenBars() {
    const maxVal = 1150;
    const sorted = [...MODELS].sort((a, b) => b.realLumens - a.realLumens);
    lumenBarsEl.innerHTML = sorted.map((m) => {
      const ratedPct = Math.min(100, (m.ratedLumens / maxVal) * 100);
      const realPct = Math.min(100, (m.realLumens / maxVal) * 100);
      const cls = m.id === 'wanbo-x5s' ? 'is-top' : m.id === 'philips-neopix-150' ? 'is-low' : '';
      const ratedOpacity = state.lumenMode === 'real' ? 0 : 1;
      return `
        <div class="lumen-row">
          <div class="lumen-row-head">
            <span class="lumen-row-name">${m.name}</span>
            <span class="lumen-row-nums">Gerçek ~${m.realLumens} lm · Katalog ${m.ratedLumens} ${m.ratedLumensUnit}</span>
          </div>
          <div class="lumen-track">
            <div class="lumen-bar-rated" style="width:${ratedPct}%; opacity:${ratedOpacity};"></div>
            <div class="lumen-bar-real ${cls}" style="width:${realPct}%;"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  document.querySelectorAll('[data-lumen-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lumenMode = btn.dataset.lumenMode;
      document.querySelectorAll('[data-lumen-mode]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      renderLumenBars();
    });
  });

  // =========================================================================
  // 3A. INPUT LAG LIVE SIMULATOR
  // =========================================================================
  const lagArena = document.getElementById('lagArena');
  const dotReal = document.getElementById('dotReal');
  const dotWanbo = document.getElementById('dotWanbo');
  const dotViewsonic = document.getElementById('dotViewsonic');
  const lagBarsEl = document.getElementById('lagBars');

  const lagHistory = [];
  let pointerPos = { x: 140, y: 84 };
  let isUserDrivingLag = false;

  function updateLagPointer(clientX, clientY) {
    const rect = lagArena.getBoundingClientRect();
    pointerPos.x = Math.max(14, Math.min(rect.width - 14, clientX - rect.left));
    pointerPos.y = Math.max(14, Math.min(rect.height - 32, clientY - rect.top));
    isUserDrivingLag = true;
  }

  lagArena.addEventListener('pointermove', (e) => updateLagPointer(e.clientX, e.clientY));
  lagArena.addEventListener('pointerdown', (e) => updateLagPointer(e.clientX, e.clientY));
  lagArena.addEventListener('pointerleave', () => { isUserDrivingLag = false; });

  function getDelayedPos(now, delayMs) {
    const targetTime = now - delayMs;
    for (let i = lagHistory.length - 1; i >= 0; i--) {
      if (lagHistory[i].t <= targetTime) return lagHistory[i];
    }
    return lagHistory[0] || pointerPos;
  }

  function tickLag(now) {
    if (!isUserDrivingLag) {
      const rect = lagArena.getBoundingClientRect();
      const w = rect.width || 420;
      const h = (rect.height || 186) - 24;
      pointerPos.x = w * 0.5 + Math.cos(now * 0.0028) * (w * 0.34);
      pointerPos.y = h * 0.5 + Math.sin(now * 0.0056) * (h * 0.28);
    }

    lagHistory.push({ t: now, x: pointerPos.x, y: pointerPos.y });
    while (lagHistory.length > 120 && lagHistory[0].t < now - 300) {
      lagHistory.shift();
    }

    const pWanbo = getDelayedPos(now, 42);
    const pView = getDelayedPos(now, 163);

    dotReal.style.left = `${pointerPos.x}px`;
    dotReal.style.top = `${pointerPos.y}px`;
    dotWanbo.style.left = `${pWanbo.x}px`;
    dotWanbo.style.top = `${pWanbo.y}px`;
    dotViewsonic.style.left = `${pView.x}px`;
    dotViewsonic.style.top = `${pView.y}px`;

    requestAnimationFrame(tickLag);
  }

  function renderLagBars() {
    const sorted = [...MODELS].sort((a, b) => a.inputLagMs - b.inputLagMs);
    lagBarsEl.innerHTML = sorted.map((m) => {
      const pct = Math.min(100, (m.inputLagMs / 170) * 100);
      const color = m.inputLagMs > 100 ? '#DC5441' : m.inputLagMs <= 46 ? '#3FAF7A' : '#E89B3C';
      return `
        <div class="lag-bar-row">
          <span>${m.shortName}</span>
          <div class="lag-bar-track">
            <div class="lag-bar-fill" style="width:${pct}%; background:${color};"></div>
          </div>
          <span class="mono" style="text-align:right; color:${color};">${m.inputLagMs} ms</span>
        </div>
      `;
    }).join('');
  }

  // =========================================================================
  // 3B. ACOUSTIC FAN dB WAVEFORM + OPTIONAL WEB AUDIO PINK NOISE
  // =========================================================================
  const noiseCanvas = document.getElementById('noiseCanvas');
  const nCtx = noiseCanvas.getContext('2d');
  const noisePillsEl = document.getElementById('noisePills');
  const noiseVerdictEl = document.getElementById('noiseVerdict');
  const soundToggleBtn = document.getElementById('soundToggle');
  const soundBtnText = document.getElementById('soundBtnText');

  let audioCtx = null;
  let gainNode = null;
  let noisePhase = 0;

  function renderNoisePills() {
    const sorted = [...MODELS].sort((a, b) => a.fanDb - b.fanDb);
    noisePillsEl.innerHTML = sorted.map((m) => {
      const active = m.id === state.noiseId ? 'is-active' : '';
      return `<button type="button" class="noise-pill ${active}" data-noise-id="${m.id}">${m.shortName} · ${m.fanDb} dB</button>`;
    }).join('');

    noisePillsEl.querySelectorAll('.noise-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.noiseId = btn.dataset.noiseId;
        updateNoiseUI();
      });
    });
  }

  function updateNoiseUI() {
    const m = getModel(state.noiseId);
    noisePillsEl.querySelectorAll('.noise-pill').forEach((b) =>
      b.classList.toggle('is-active', b.dataset.noiseId === state.noiseId)
    );

    if (m.fanDb <= 27) {
      noiseVerdictEl.innerHTML = `<strong style="color:#77DDA8;">${m.name} (${m.fanDb} dB):</strong> Fısıltı / kütüphane sessizliğinde. Film sesi düşükken bile fan neredeyse kaybolur.`;
    } else if (m.fanDb <= 30) {
      noiseVerdictEl.innerHTML = `<strong style="color:#F7B75D;">${m.name} (${m.fanDb} dB):</strong> Makul ev sineması seviyesi. Tam sessiz sahnede yakından hafif duyulur, normal sesle örtülür.`;
    } else {
      noiseVerdictEl.innerHTML = `<strong style="color:#F48575;">${m.name} (${m.fanDb} dB):</strong> Listedeki en gürültülü cihaz. Sessiz diyaloglarda ve cihaza yakın oturulduğunda belirgin fan uğultusu hissedilir.`;
    }

    if (gainNode && state.soundOn) {
      // Perceptual relative gain (26 dB -> very subtle, 40 dB -> clearly louder)
      const rel = Math.pow(10, (m.fanDb - 40) / 22) * 0.16;
      gainNode.gain.setTargetAtTime(rel, audioCtx.currentTime, 0.08);
    }
  }

  function toggleFanSound() {
    if (!state.soundOn) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) {
        audioCtx = new AudioContextClass();
        const bufferSize = audioCtx.sampleRate * 2;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.04) * 0.7;
        }
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 620;

        gainNode = audioCtx.createGain();
        gainNode.gain.value = 0.001;

        source.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        source.start();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      state.soundOn = true;
      soundToggleBtn.classList.add('is-playing');
      soundToggleBtn.setAttribute('aria-pressed', 'true');
      soundBtnText.textContent = 'Sesi Durdur';
      updateNoiseUI();
    } else {
      state.soundOn = false;
      if (gainNode && audioCtx) {
        gainNode.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.06);
      }
      soundToggleBtn.classList.remove('is-playing');
      soundToggleBtn.setAttribute('aria-pressed', 'false');
      soundBtnText.textContent = 'Göreceli Sesi Dinle';
    }
  }

  soundToggleBtn.addEventListener('click', toggleFanSound);

  function drawNoiseWave() {
    const m = getModel(state.noiseId);
    const W = noiseCanvas.clientWidth || 520;
    const H = noiseCanvas.clientHeight || 112;
    nCtx.clearRect(0, 0, W, H);

    // Center reference line
    nCtx.strokeStyle = 'rgba(243, 239, 231, 0.1)';
    nCtx.lineWidth = 1;
    nCtx.beginPath();
    nCtx.moveTo(0, H / 2);
    nCtx.lineTo(W, H / 2);
    nCtx.stroke();

    const amp = Math.pow((m.fanDb - 20) / 20, 1.65) * (H * 0.42);
    const strokeCol = m.fanDb >= 38 ? '#DC5441' : m.fanDb <= 27 ? '#3FAF7A' : '#E89B3C';

    noisePhase += 0.08 + (m.fanDb - 24) * 0.006;

    nCtx.strokeStyle = strokeCol;
    nCtx.lineWidth = 2;
    nCtx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const env = Math.sin((x / W) * Math.PI);
      const y =
        H / 2 +
        (Math.sin(x * 0.045 + noisePhase) * 0.55 +
          Math.sin(x * 0.11 - noisePhase * 1.4) * 0.3 +
          Math.sin(x * 0.23 + noisePhase * 2.1) * 0.15) *
          amp *
          env;
      if (x === 0) nCtx.moveTo(x, y);
      else nCtx.lineTo(x, y);
    }
    nCtx.stroke();

    // Readout label
    nCtx.fillStyle = strokeCol;
    nCtx.font = '700 22px "JetBrains Mono", monospace';
    nCtx.fillText(`${m.fanDb} dB`, 12, 28);

    requestAnimationFrame(drawNoiseWave);
  }

  // =========================================================================
  // 4. FULL COMPARISON MATRIX + 2-MODEL HEAD-TO-HEAD FOCUS
  // =========================================================================
  const compareASel = document.getElementById('compareA');
  const compareBSel = document.getElementById('compareB');
  const vsChip = document.getElementById('vsChip');
  const diffToggle = document.getElementById('diffToggle');
  const specHead = document.getElementById('specTableHead');
  const specBody = document.getElementById('specTableBody');

  function initMatrixSelectors() {
    MODELS.forEach((m) => {
      compareASel.insertAdjacentHTML('beforeend', `<option value="${m.id}">${m.name}</option>`);
      compareBSel.insertAdjacentHTML('beforeend', `<option value="${m.id}">${m.name}</option>`);
    });
    compareBSel.value = state.compareB;

    compareASel.addEventListener('change', () => {
      state.compareA = compareASel.value;
      const pairMode = state.compareA !== 'all';
      vsChip.style.display = pairMode ? 'inline' : 'none';
      compareBSel.style.display = pairMode ? 'inline-block' : 'none';
      if (pairMode && state.compareB === state.compareA) {
        const alt = MODELS.find((m) => m.id !== state.compareA);
        state.compareB = alt.id;
        compareBSel.value = alt.id;
      }
      renderMatrix();
    });

    compareBSel.addEventListener('change', () => {
      state.compareB = compareBSel.value;
      renderMatrix();
    });

    diffToggle.addEventListener('click', () => {
      state.diffOnly = !state.diffOnly;
      diffToggle.classList.toggle('is-on', state.diffOnly);
      diffToggle.setAttribute('aria-pressed', String(state.diffOnly));
      renderMatrix();
    });
  }

  function renderMatrix() {
    const pairMode = state.compareA !== 'all';

    specHead.innerHTML = `
      <tr>
        <th>Teknik Özellik</th>
        ${MODELS.map((m) => {
          const isFocused = pairMode && (m.id === state.compareA || m.id === state.compareB);
          const cls = pairMode ? (isFocused ? 'col-focus' : 'col-dim') : '';
          return `<th class="${cls}">${m.shortName}<br><span class="mono" style="font-size:0.74rem; color:#E89B3C; font-weight:500;">${m.priceLabel}</span></th>`;
        }).join('')}
      </tr>
    `;

    const activeModels = pairMode
      ? MODELS.filter((m) => m.id === state.compareA || m.id === state.compareB)
      : MODELS;

    const criticalKeys = new Set([
      'priceLabel', 'realLumensRange', 'contrast', 'opticalEngine',
      'os', 'netflix', 'fanLabel', 'inputLagLabel', 'hdmi', 'bluetooth', 'stand'
    ]);

    specBody.innerHTML = MATRIX_ROWS.map((row) => {
      let bestVal = null;
      let worstVal = null;
      if (row.numeric) {
        const vals = activeModels.map((m) => m[row.numeric]);
        bestVal = row.best === 'high' ? Math.max(...vals) : Math.min(...vals);
        worstVal = row.best === 'high' ? Math.min(...vals) : Math.max(...vals);
      }

      const rowDim = state.diffOnly && !criticalKeys.has(row.key) ? 'style="opacity:0.32;"' : '';

      return `
        <tr ${rowDim}>
          <td>${row.label}</td>
          ${MODELS.map((m) => {
            const val = row.format ? row.format(m) : m[row.key];
            const isFocused = pairMode && (m.id === state.compareA || m.id === state.compareB);
            const colCls = pairMode ? (isFocused ? 'col-focus' : 'col-dim') : '';
            let toneCls = '';

            if (!pairMode || isFocused) {
              if (row.numeric) {
                if (m[row.numeric] === bestVal && bestVal !== worstVal) toneCls = 'cell-best';
                else if (m[row.numeric] === worstVal && (row.numeric === 'inputLagMs' || row.numeric === 'fanDb' || row.numeric === 'realLumens')) {
                  toneCls = 'cell-warn';
                }
              } else if (row.bool) {
                if (m[row.bool] && (state.diffOnly || row.bool === 'hasGimbal' || row.bool === 'isSealed')) toneCls = 'cell-best';
                if (!m[row.bool] && (row.bool === 'hasBluetooth' || row.bool === 'hasArc')) toneCls = 'cell-warn';
              }
            }

            return `<td class="${colCls} ${row.mono ? 'mono' : ''} ${toneCls}">${val}</td>`;
          }).join('')}
        </tr>
      `;
    }).join('');
  }

  // =========================================================================
  // 5. USER REVIEW DOSSIERS (TR + GLOBAL)
  // =========================================================================
  const dossierTabsEl = document.getElementById('dossierTabs');
  const dossierSheetEl = document.getElementById('dossierSheet');

  function renderDossierTabs() {
    dossierTabsEl.innerHTML = MODELS.map((m) => {
      const active = m.id === state.dossierId ? 'is-active' : '';
      return `<button type="button" class="dossier-tab ${active}" role="tab" aria-selected="${m.id === state.dossierId}" data-dossier-id="${m.id}">${m.name}</button>`;
    }).join('');

    dossierTabsEl.querySelectorAll('.dossier-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.dossierId = btn.dataset.dossierId;
        renderDossier();
      });
    });
  }

  function renderDossier() {
    const m = getModel(state.dossierId);
    dossierTabsEl.querySelectorAll('.dossier-tab').forEach((b) => {
      const act = b.dataset.dossierId === state.dossierId;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', String(act));
    });

    dossierSheetEl.innerHTML = `
      <div class="dossier-top">
        <div>
          <h3 class="dossier-name">${m.name}</h3>
          <p class="dossier-summary">${m.verdictSummary}</p>
        </div>
        <div class="dossier-scorebox">
          <div class="score-metric">
            <span class="score-metric-k">TR Puan</span>
            <span class="score-metric-v">${m.trScore}</span>
          </div>
          <div class="score-metric">
            <span class="score-metric-k">Piyasa Fiyatı</span>
            <span class="score-metric-v">${m.priceLabel}</span>
          </div>
          <div class="score-metric">
            <span class="score-metric-k">Gerçek Işık</span>
            <span class="score-metric-v">~${m.realLumens} lm</span>
          </div>
        </div>
      </div>

      <div class="dossier-columns">
        <div class="dossier-col">
          <h4>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#2D8A5E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
            Öne Çıkan Güçlü Yönler
          </h4>
          <ul class="dossier-list is-pro">
            ${m.pros.map((p) => `<li>${p}</li>`).join('')}
          </ul>
        </div>

        <div class="dossier-col">
          <h4>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#C23F2E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            Gerçek Eksiler ve Riskler
          </h4>
          <ul class="dossier-list is-con">
            ${m.cons.map((c) => `<li>${c}</li>`).join('')}
          </ul>
        </div>
      </div>

      <div class="reviews-split">
        <div class="review-block">
          <span class="review-source">YURTİÇİ · ${m.reviewsTR.source}</span>
          <ul class="dossier-list is-neutral">
            ${m.reviewsTR.highlights.map((h) => `<li>${h}</li>`).join('')}
          </ul>
        </div>
        <div class="review-block">
          <span class="review-source">YURTDIŞI · ${m.reviewsGlobal.source}</span>
          <ul class="dossier-list is-neutral">
            ${m.reviewsGlobal.highlights.map((h) => `<li>${h}</li>`).join('')}
          </ul>
        </div>
      </div>

      <div class="buying-tip">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F7B75D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0; margin-top:2px;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
        <div><strong>Satın Alma Notu:</strong> ${m.buyingTip}</div>
      </div>
    `;
  }

  // =========================================================================
  // 6. INTERACTIVE DECISION WIZARD
  // =========================================================================
  const wizardForm = document.getElementById('wizardForm');
  const wizardResultEl = document.getElementById('wizardResult');

  function scoreModel(m, w) {
    let score = 50;
    const reasons = [];
    let tradeoff = '';

    // 1. Room darkness
    if (w.room === 'bright') {
      if (m.realLumens >= 500) { score += 26; reasons.push('listedeki en yüksek gerçek ışık çıkışıyla loş/aydınlık odaya en dirençli model'); }
      else if (m.realLumens >= 400) { score += 12; }
      else if (m.realLumens <= 220) { score -= 42; }
      else { score -= 14; }
    } else if (w.room === 'dim') {
      if (m.realLumens >= 500) { score += 20; reasons.push('yüksek parlaklığıyla hafif ortam ışığını rahat tolere ediyor'); }
      else if (m.realLumens >= 400) { score += 14; }
      else if (m.realLumens <= 220) { score -= 35; }
      else { score -= 4; }
    } else {
      // Pitch dark
      score += 8;
      if (m.contrastNumeric >= 3000) score += 8;
    }

    // 2. Budget
    if (w.budget === '10k') {
      if (m.priceTypical <= 11000) { score += 38; reasons.push('10.000 TL bütçe sınırının içine giren tek model'); }
      else { score -= 35; }
    } else if (w.budget === '17k') {
      if (m.priceTypical <= 17500) { score += 16; }
      else if (m.priceMin <= 15500) { score += 4; }
      else { score -= 18; }
    } else {
      if (m.id === 'philips-neopix-150') score -= 24;
      else score += 8;
    }

    // 3. Ceiling projection
    if (w.ceiling === 'yes') {
      if (m.hasGimbal) { score += 22; reasons.push(`dahili ${m.gimbalMaxDeg}° döner ayağıyla tavana çevirmek saniyeler sürüyor`); }
      else { score -= 12; }
    }

    // 4. Smart OS
    if (w.os === 'full') {
      if (m.osType === 'googletv') { score += 20; reasons.push('resmi Google TV + Widevine L1 Netflix ve tam uygulama özgürlüğü sunuyor'); }
      else if (m.osType === 'vidaa') { score -= 16; }
      else { score -= 30; }
    } else if (w.os === 'basic') {
      if (m.osType === 'googletv' || m.osType === 'vidaa') { score += 12; }
      else { score -= 24; }
    } else {
      // External stick/laptop already owned
      if (m.id === 'wanbo-x5s') { score += 14; reasons.push('harici cihazın olduğu için VIDAA kısıtına takılmadan en yüksek parlaklığı alıyorsun'); }
      if (m.id === 'philips-neopix-150') score += 8;
    }

    // 5. Gaming
    if (w.gaming === 'yes') {
      if (!m.gamingViable) { score -= 48; }
      else if (m.inputLagMs <= 45) { score += 14; reasons.push('Oyun/PC modu ile gündelik konsol oyunlarında makul gecikme veriyor'); }
      else { score += 6; }
    }

    // 6. Priority
    if (w.priority === 'sealed') {
      if (m.isSealed) { score += 20; reasons.push('tam kapalı toz korumalı optik motoruyla uzun ömür güveni veriyor'); }
      else { score -= 14; }
    } else if (w.priority === 'quiet') {
      if (m.fanDb <= 26 && m.realLumens >= 500) { score += 22; reasons.push('~26 dB fısıltı sessizliğini 1100 ANSI parlaklıkla birleştiriyor'); }
      else if (m.fanDb <= 29) { score += 10; }
      else if (m.fanDb >= 38) { score -= 22; }
    } else {
      if (m.id === 'vali-1-pro') { score += 14; reasons.push('MEMC, 32 GB depolama, 12W ses ve eARC ile en komple paket'); }
      if (m.id === 'wanbo-x5s') score += 10;
    }

    // Specific honest trade-off per model
    if (m.id === 'vali-1-pro') tradeoff = 'Dikkat edilecek tek nokta: tam hermetik kapalı optik değil; kurumsal satıcıdan alıp ilk gün toz/ölü piksel kontrolü yap.';
    else if (m.id === 'wanbo-x5s') tradeoff = 'Dikkat edilecek tek nokta: VIDAA OS’te Google Play/APK yok; ileride Stremio veya yerli uygulamalar istersen harici TV Stick gerekir.';
    else if (m.id === 'xiaomi-l1-pro') tradeoff = 'Dikkat edilecek tek nokta: 400 ISO lümen sadece karanlık odada parlar ve ~20K fiyatında kampanya kovalamak mantıklı.';
    else if (m.id === 'viewsonic-lx60hd') tradeoff = 'Dikkat edilecek tek nokta: ~40 dB fan sesi, HDMI ARC yokluğu ve 163 ms input lag nedeniyle kesinlikle sadece film/dizi odaklı.';
    else tradeoff = 'Dikkat edilecek tek nokta: 250 lümen zifiri karanlık ve maks 80 inç ister; Netflix için harici TV Stick veya kablo + kablolu hoparlör şart.';

    return {
      model: m,
      score: Math.max(8, Math.min(99, Math.round(score))),
      reasons,
      tradeoff
    };
  }

  function renderWizardResult() {
    const ranked = MODELS.map((m) => scoreModel(m, state.wizard)).sort((a, b) => b.score - a.score);
    const best = ranked[0];
    const second = ranked[1];

    const reasonSentence = best.reasons.length > 0
      ? `Seçimlerine göre <strong>${best.model.name}</strong> öne çıkıyor çünkü ${best.reasons.slice(0, 3).join(', ')}.`
      : best.model.verdictSummary;

    wizardResultEl.innerHTML = `
      <div class="winner-header">
        <div>
          <h3 class="winner-name">${best.model.name}</h3>
          <span class="mono" style="font-size:0.8rem; color:var(--amber);">${best.model.priceLabel} · ${best.model.role}</span>
        </div>
        <span class="winner-match">%${best.score} uyum</span>
      </div>

      <p class="winner-reason">${reasonSentence}</p>

      <div class="winner-tradeoff">
        <strong style="color:var(--amber-bright);">Tek taviz:</strong> ${best.tradeoff}
      </div>

      <div style="font-size:0.84rem; color:var(--ink-muted);">
        <strong style="color:var(--ink-light);">Güçlü alternatif:</strong> ${second.model.name} (%${second.score} uyum · ${second.model.priceLabel})
      </div>

      <div class="ranking-list">
        ${ranked.map((r, i) => `
          <div class="rank-row ${i === 0 ? 'is-first' : ''}">
            <span>${i + 1}. ${r.model.shortName}</span>
            <div class="rank-bar-bg">
              <div class="rank-bar-fill" style="width:${r.score}%;"></div>
            </div>
            <span class="mono" style="text-align:right;">%${r.score}</span>
          </div>
        `).join('')}
      </div>

      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <button type="button" class="btn-primary" id="inspectWinnerBtn">
          <span>${best.model.shortName}’i Simülatörde Aç</span>
        </button>
        <button type="button" class="btn-ghost" id="dossierWinnerBtn">
          <span>Kullanıcı Dosyasına Git</span>
        </button>
      </div>
    `;

    document.getElementById('inspectWinnerBtn').addEventListener('click', () => {
      state.selectedId = best.model.id;
      updateBenchUI();
      document.getElementById('optik-tezgah').scrollIntoView({ behavior: 'smooth' });
    });

    document.getElementById('dossierWinnerBtn').addEventListener('click', () => {
      state.dossierId = best.model.id;
      renderDossier();
      document.getElementById('yorumlar').scrollIntoView({ behavior: 'smooth' });
    });
  }

  wizardForm.querySelectorAll('.q-group').forEach((group) => {
    const key = group.dataset.q;
    group.querySelectorAll('.q-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.wizard[key] = btn.dataset.val;
        group.querySelectorAll('.q-opt').forEach((b) => b.classList.toggle('is-selected', b === btn));
        renderWizardResult();
      });
    });
  });

  // =========================================================================
  // SCROLL REVEAL & NAV HIGHLIGHT
  // =========================================================================
  function initScrollChoreography() {
    if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('js-ready');
      const revealEls = document.querySelectorAll('.reveal');
      revealEls.forEach((el) => el.classList.add('is-hidden'));

      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.remove('is-hidden');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });

      revealEls.forEach((el) => io.observe(el));
    }

    // Active nav link highlight
    const navLinks = document.querySelectorAll('.nav-links a');
    const sections = Array.from(navLinks).map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    const navObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${entry.target.id}`));
        }
      });
    }, { rootMargin: '-40% 0px -50% 0px' });
    sections.forEach((sec) => navObs.observe(sec));
  }

  // =========================================================================
  // BOOT
  // =========================================================================
  buildModelRail();
  updateBenchUI();
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  requestAnimationFrame(drawProjectionScene);

  renderLumenBars();
  renderLagBars();
  requestAnimationFrame(tickLag);

  renderNoisePills();
  updateNoiseUI();
  requestAnimationFrame(drawNoiseWave);

  initMatrixSelectors();
  renderMatrix();

  renderDossierTabs();
  renderDossier();

  renderWizardResult();
  initScrollChoreography();
})();
