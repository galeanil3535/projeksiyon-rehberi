(function () {
  'use strict';

  const MODELS = window.PROJECTOR_DATA;
  const MATRIX_ROWS = window.MATRIX_ROWS;

  const state = {
    leftId: 'wanbo-x5s',
    rightId: 'philips-neopix-150',
    splitRatio: 0.5,
    lux: 16,             // 0..320 lux
    inches: 100,         // 60..130 inches
    calibrated: true,    // true = film mode, false = bright catalog mode
    monographId: 'vali-1-pro',
    gimbalTilted: false,
    lagId: 'viewsonic-lx60hd',
    noiseId: 'wanbo-x5s',
    audioOn: false,
    matA: 'all',
    matB: 'wanbo-x5s',
    matCritical: false,
    cfg: {
      dist: 2.8,
      room: 'dark',
      budget: '20k',
      ceiling: 'yes',
      os: 'full',
      gaming: 'no',
      priority: 'balanced'
    }
  };

  function byId(id) {
    return MODELS.find((m) => m.id === id) || MODELS[0];
  }

  // =========================================================================
  // 0. ADAPTIVE HEADER THEME + NAV ACTIVE STATE
  // =========================================================================
  const topBar = document.getElementById('topBar');
  const themedSections = Array.from(document.querySelectorAll('section[data-theme], footer[data-theme]'));
  const navLinks = Array.from(document.querySelectorAll('.nav-strip a'));

  function syncTopBarTheme() {
    const probeY = 66;
    let activeTheme = 'light';
    let activeSectionId = '';
    for (const sec of themedSections) {
      const r = sec.getBoundingClientRect();
      if (r.top <= probeY && r.bottom >= probeY) {
        activeTheme = sec.dataset.theme || 'light';
        activeSectionId = sec.id || '';
        break;
      }
    }
    topBar.classList.toggle('in-dark', activeTheme === 'dark');
    navLinks.forEach((a) => {
      a.classList.toggle('active', a.getAttribute('href') === `#${activeSectionId}`);
    });
  }

  window.addEventListener('scroll', syncTopBarTheme, { passive: true });
  window.addEventListener('resize', syncTopBarTheme, { passive: true });

  // =========================================================================
  // 1. HERO ARCHITECTURAL 5-MODEL INDEX LEDGER
  // =========================================================================
  const heroLedger = document.getElementById('heroLedger');

  function renderHeroLedger() {
    heroLedger.innerHTML = MODELS.map((m) => `
      <button type="button" class="ledger-item" data-ledger-id="${m.id}">
        <div class="ledger-top">
          <span class="ledger-code">${m.code}</span>
          <span class="ledger-price">${m.priceShort}</span>
        </div>
        <span class="ledger-name">${m.shortName}</span>
        <div class="ledger-sub">
          <span class="mono">~${m.realLumens} lm gerçek</span>
          <span>${m.fanDb} dB</span>
        </div>
      </button>
    `).join('');

    heroLedger.querySelectorAll('.ledger-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.monographId = btn.dataset.ledgerId;
        state.gimbalTilted = false;
        renderMonograph();
        document.getElementById('monografi').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  // =========================================================================
  // 2. DARKROOM: REAL PIXEL-LEVEL SPLIT-SCREEN CINEMA COMPARATOR
  // =========================================================================
  const splitViewport = document.getElementById('splitViewport');
  const splitCanvas = document.getElementById('splitCanvas');
  const sCtx = splitCanvas.getContext('2d');
  const splitHandle = document.getElementById('splitHandle');
  const cinemaTheatre = document.getElementById('cinemaTheatre');
  const tagLeft = document.getElementById('tagLeft');
  const tagRight = document.getElementById('tagRight');

  const leftSelect = document.getElementById('leftSelect');
  const rightSelect = document.getElementById('rightSelect');
  const leftDistVal = document.getElementById('leftDistVal');
  const rightDistVal = document.getElementById('rightDistVal');
  const leftSub = document.getElementById('leftSub');
  const rightSub = document.getElementById('rightSub');
  const luxSlider = document.getElementById('luxSlider');
  const inchSlider = document.getElementById('inchSlider');
  const luxVal = document.getElementById('luxVal');
  const inchVal = document.getElementById('inchVal');

  const cinemaImg = new Image();
  let cinemaImgLoaded = false;
  cinemaImg.onload = () => {
    cinemaImgLoaded = true;
    drawSplitCinema();
  };
  cinemaImg.src = 'assets/cinema-test-frame.jpg';

  function computeSideOptics(model) {
    const diagM = state.inches * 0.0254;
    const widthM = diagM * (16 / Math.sqrt(16 * 16 + 9 * 9));
    const heightM = widthM * (9 / 16);
    const areaM2 = widthM * heightM;
    const throwDistM = widthM * model.throwRatio;

    const lumens = state.calibrated ? model.realLumens : model.ratedLumens;
    // Screen peak luminance (nits on matte white gain 1.0 wall)
    const peakNits = lumens / (Math.PI * areaM2);
    // Ambient room light reflected off white wall (~0.24 reflectance factor per lux -> nits)
    const ambientNits = state.lux * 0.24;
    // Native panel black floor (1-LCD realistic effective ANSI contrast ~ contrastNumeric / 7.5)
    const nativeCR = Math.max(120, model.contrastNumeric / 7.5);
    const blackNits = peakNits / nativeCR + ambientNits;
    const whiteNits = peakNits + ambientNits;
    const effectiveCR = whiteNits / Math.max(0.05, blackNits);
    const overMax = state.inches > model.screenMax;

    return {
      widthCm: Math.round(widthM * 100),
      heightCm: Math.round(heightM * 100),
      throwDistM,
      lumens,
      peakNits,
      ambientNits,
      effectiveCR,
      overMax
    };
  }

  function renderSimulatedHalf(model, optics, clipX, clipW, W, H) {
    sCtx.save();
    sCtx.beginPath();
    sCtx.rect(clipX, 0, clipW, H);
    sCtx.clip();

    // Base dark screen background
    sCtx.fillStyle = '#050506';
    sCtx.fillRect(0, 0, W, H);

    // Physical luminance gain: 65 nits in dark room feels like crisp reference 1.0 brightness
    const brightnessFactor = Math.max(0.28, Math.min(1.16, Math.pow(optics.peakNits / 58, 0.56)));
    // Contrast compression from ambient light + native contrast ratio
    const crNorm = Math.min(1.15, Math.max(0.32, Math.log10(Math.max(1.2, optics.effectiveCR)) / 2.25));
    const satFactor = Math.max(0.22, Math.min(1.12, crNorm * (state.calibrated ? 1.02 : 0.86)));
    // Uncalibrated catalog bright mode adds slight cool/greenish cast
    const hueShift = state.calibrated ? 0 : -14;

    sCtx.filter = `brightness(${brightnessFactor.toFixed(3)}) contrast(${(0.74 + crNorm * 0.34).toFixed(3)}) saturate(${satFactor.toFixed(3)}) hue-rotate(${hueShift}deg)`;

    if (cinemaImgLoaded) {
      // Cover fit
      const imgAspect = cinemaImg.naturalWidth / cinemaImg.naturalHeight;
      const boxAspect = W / H;
      let dw = W, dh = H, dx = 0, dy = 0;
      if (imgAspect > boxAspect) {
        dh = H;
        dw = H * imgAspect;
        dx = (W - dw) / 2;
      } else {
        dw = W;
        dh = W / imgAspect;
        dy = (H - dh) / 2;
      }
      sCtx.drawImage(cinemaImg, dx, dy, dw, dh);
    } else {
      const grad = sCtx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#101218');
      grad.addColorStop(1, '#4C331A');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, W, H);
    }

    sCtx.filter = 'none';

    // 1. Native 1-LCD black floor lift (Philips 1000:1 lifts darks more than ViewSonic 4200:1)
    const nativeLift = Math.max(0.015, (1 - Math.min(1, model.contrastNumeric / 4500)) * 0.14);
    if (nativeLift > 0.02) {
      sCtx.fillStyle = `rgba(180, 185, 195, ${nativeLift.toFixed(3)})`;
      sCtx.globalCompositeOperation = 'lighten';
      sCtx.fillRect(0, 0, W, H);
      sCtx.globalCompositeOperation = 'source-over';
    }

    // 2. Physical ambient room light washout veil (proportional to ambientNits / (peakNits + ambientNits))
    const washFraction = optics.ambientNits / Math.max(1, optics.peakNits + optics.ambientNits * 1.15);
    if (washFraction > 0.01) {
      // Milky daylight screen washout + lifted gray blacks
      sCtx.fillStyle = `rgba(222, 218, 208, ${Math.min(0.84, washFraction * 0.92).toFixed(3)})`;
      sCtx.fillRect(0, 0, W, H);
    }

    // 3. Subtle optical corner vignetting on 1-LCD lenses
    const vig = sCtx.createRadialGradient(W * 0.5, H * 0.5, W * 0.25, W * 0.5, H * 0.5, W * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${model.id === 'philips-neopix-150' ? '0.26' : '0.14'})`);
    sCtx.fillStyle = vig;
    sCtx.fillRect(0, 0, W, H);

    sCtx.restore();
  }

  function resizeSplitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = splitViewport.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    splitCanvas.width = Math.round(rect.width * dpr);
    splitCanvas.height = Math.round(rect.height * dpr);
    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSplitCinema();
  }

  function drawSplitCinema() {
    const W = splitViewport.clientWidth || 960;
    const H = splitViewport.clientHeight || 540;
    const leftM = byId(state.leftId);
    const rightM = byId(state.rightId);
    const leftOpt = computeSideOptics(leftM);
    const rightOpt = computeSideOptics(rightM);

    const splitX = Math.round(W * state.splitRatio);

    renderSimulatedHalf(leftM, leftOpt, 0, splitX, W, H);
    renderSimulatedHalf(rightM, rightOpt, splitX, W - splitX, W, H);

    // Subtle theatre border lighting responds to lux
    const wallTone = Math.round(2 + (state.lux / 320) * 62);
    cinemaTheatre.style.backgroundColor = `rgb(${wallTone}, ${wallTone}, ${wallTone + 2})`;

    splitHandle.style.left = `${state.splitRatio * 100}%`;

    // Update overlay telemetry tags
    tagLeft.innerHTML = `
      <span class="tag-model">${leftM.name}</span>
      <span class="tag-metrics">${Math.round(leftOpt.lumens)} lm · ${Math.round(leftOpt.peakNits)} nit · ${leftM.contrast}</span>
      ${leftOpt.overMax ? `<span class="tag-warn">! Maks. ${leftM.screenMax}" sınırı aşıldı</span>` : ''}
    `;

    tagRight.innerHTML = `
      <span class="tag-model">${rightM.name}</span>
      <span class="tag-metrics">${Math.round(rightOpt.lumens)} lm · ${Math.round(rightOpt.peakNits)} nit · ${rightM.contrast}</span>
      ${rightOpt.overMax ? `<span class="tag-warn">! Maks. ${rightM.screenMax}" sınırı aşıldı</span>` : ''}
    `;

    // Update deck readouts
    leftDistVal.textContent = `${leftOpt.throwDistM.toFixed(2)} m`;
    rightDistVal.textContent = `${rightOpt.throwDistM.toFixed(2)} m`;
    leftSub.textContent = `${state.inches}" için atım mesafesi (${leftM.throwRatio.toFixed(2)}:1)`;
    rightSub.textContent = `${state.inches}" için atım mesafesi (${rightM.throwRatio.toFixed(2)}:1)`;

    let luxDesc = 'Zifiri karanlık';
    if (state.lux > 8 && state.lux <= 44) luxDesc = 'Loş akşam';
    else if (state.lux > 44 && state.lux <= 140) luxDesc = 'Abajur / sokak ışığı';
    else if (state.lux > 140) luxDesc = 'Gündüz perde açık';
    luxVal.textContent = `${state.lux} lux · ${luxDesc}`;
    inchVal.textContent = `${state.inches}" · ${leftOpt.widthCm} × ${leftOpt.heightCm} cm`;
  }

  function initSplitControls() {
    MODELS.forEach((m) => {
      const opt = `<option value="${m.id}">${m.name} (${m.ratedLumens} ${m.ratedLumensUnit})</option>`;
      leftSelect.insertAdjacentHTML('beforeend', opt);
      rightSelect.insertAdjacentHTML('beforeend', opt);
    });
    leftSelect.value = state.leftId;
    rightSelect.value = state.rightId;

    leftSelect.addEventListener('change', () => {
      state.leftId = leftSelect.value;
      syncPresetHighlight();
      drawSplitCinema();
    });

    rightSelect.addEventListener('change', () => {
      state.rightId = rightSelect.value;
      syncPresetHighlight();
      drawSplitCinema();
    });

    luxSlider.addEventListener('input', (e) => {
      state.lux = Number(e.target.value);
      drawSplitCinema();
    });

    inchSlider.addEventListener('input', (e) => {
      state.inches = Number(e.target.value);
      drawSplitCinema();
    });

    document.querySelectorAll('[data-cal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.calibrated = btn.dataset.cal === 'true';
        document.querySelectorAll('[data-cal]').forEach((b) => b.classList.toggle('is-active', b === btn));
        drawSplitCinema();
      });
    });

    document.querySelectorAll('[data-pair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [a, b] = btn.dataset.pair.split(',');
        state.leftId = a;
        state.rightId = b;
        leftSelect.value = a;
        rightSelect.value = b;
        syncPresetHighlight();
        drawSplitCinema();
      });
    });

    // Pointer drag for split curtain
    let dragging = false;
    function updateSplitFromPointer(clientX) {
      const rect = splitViewport.getBoundingClientRect();
      const ratio = (clientX - rect.left) / rect.width;
      state.splitRatio = Math.max(0.06, Math.min(0.94, ratio));
      drawSplitCinema();
    }

    splitViewport.addEventListener('pointerdown', (e) => {
      dragging = true;
      splitViewport.setPointerCapture(e.pointerId);
      updateSplitFromPointer(e.clientX);
    });

    splitViewport.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      updateSplitFromPointer(e.clientX);
    });

    splitViewport.addEventListener('pointerup', () => { dragging = false; });
    splitViewport.addEventListener('pointercancel', () => { dragging = false; });
  }

  function syncPresetHighlight() {
    const key = `${state.leftId},${state.rightId}`;
    document.querySelectorAll('[data-pair]').forEach((b) =>
      b.classList.toggle('is-active', b.dataset.pair === key)
    );
  }

  // =========================================================================
  // 3. HARDWARE SPECIMEN MONOGRAPHS & REAL USER DOSSIERS
  // =========================================================================
  const specimenTabs = document.getElementById('specimenTabs');
  const monographSpread = document.getElementById('monographSpread');

  function renderSpecimenTabs() {
    specimenTabs.innerHTML = MODELS.map((m) => `
      <button type="button" class="specimen-tab ${m.id === state.monographId ? 'is-active' : ''}" role="tab" aria-selected="${m.id === state.monographId}" data-mono-id="${m.id}">
        <span class="specimen-tab-name">${m.shortName}</span>
        <span class="specimen-tab-meta">${m.priceShort} · ~${m.realLumens} lm</span>
      </button>
    `).join('');

    specimenTabs.querySelectorAll('.specimen-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.monographId = btn.dataset.monoId;
        state.gimbalTilted = false;
        renderMonograph();
      });
    });
  }

  function renderMonograph() {
    const m = byId(state.monographId);
    specimenTabs.querySelectorAll('.specimen-tab').forEach((b) => {
      const act = b.dataset.monoId === state.monographId;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', String(act));
    });

    const ratedPct = Math.min(100, (m.ratedLumens / 1150) * 100);
    const realPct = Math.min(100, (m.realLumens / 1150) * 100);

    monographSpread.innerHTML = `
      <div class="monograph-upper">
        <div class="monograph-photo-col">
          <div class="hardware-stage">
            <img src="${m.image}" alt="${m.name} stüdyo donanım görünümü" class="hardware-photo ${state.gimbalTilted ? 'is-tilted' : ''}" id="hwPhoto" />
          </div>
          <div class="photo-telemetry">
            <div class="photo-chips">
              <span>${m.code}</span>
              <span>${m.weightKg} kg</span>
              <span>${m.dimensions}</span>
              <span>${m.powerW}W</span>
            </div>
            <button type="button" class="gimbal-btn ${state.gimbalTilted ? 'is-on' : ''}" id="gimbalTestBtn" ${m.hasGimbal ? '' : 'disabled'}>
              ${m.hasGimbal ? (state.gimbalTilted ? 'Duvardan Tavana (Aktif)' : `Gimbal ${m.gimbalMaxDeg}° Test Et`) : 'Gimbal Yok (Sabit Gövde)'}
            </button>
          </div>
        </div>

        <div class="monograph-info-col">
          <div>
            <div class="mono-header-row">
              <h3 class="monograph-title">${m.name}</h3>
              <span class="monograph-price">${m.priceLabel}</span>
            </div>
            <p class="monograph-verdict">${m.verdictSummary}</p>
          </div>

          <div class="lumen-gauge">
            <div class="lumen-gauge-head">
              <span>Gerçek Kalibreli vs Katalog Işığı</span>
              <span class="mono">~${m.realLumens} lm / ${m.ratedLumens} ${m.ratedLumensUnit}</span>
            </div>
            <div class="gauge-track">
              <div class="gauge-rated" style="width:${ratedPct}%;"></div>
              <div class="gauge-real" style="width:${realPct}%;"></div>
            </div>
          </div>

          <div class="telemetry-ledger">
            <div class="tel-cell">
              <span class="tel-k">Optik Motor</span>
              <span class="tel-v ${m.isSealed ? 'is-good' : 'is-bad'}">${m.opticalEngine}</span>
            </div>
            <div class="tel-cell">
              <span class="tel-k">Fan Gürültüsü</span>
              <span class="tel-v ${m.fanDb <= 28 ? 'is-good' : m.fanDb >= 38 ? 'is-bad' : ''}">${m.fanLabel}</span>
            </div>
            <div class="tel-cell">
              <span class="tel-k">Oyun Gecikmesi</span>
              <span class="tel-v ${m.inputLagMs > 100 ? 'is-bad' : 'is-good'}">${m.inputLagMs} ms</span>
            </div>
            <div class="tel-cell">
              <span class="tel-k">Sistem · TR Puan</span>
              <span class="tel-v">${m.osType === 'googletv' ? 'Google TV' : m.osType === 'vidaa' ? 'VIDAA OS' : 'Smart TV Yok'} · ${m.trScore}</span>
            </div>
          </div>

          <div class="monograph-actions">
            <button type="button" class="btn-solid" id="loadSplitBtn">Bu Cihazı Perde Testine Yükle</button>
            <a class="btn-hairline" href="#teknik-defter">21 Kalemlik Teknik Defter</a>
          </div>
        </div>
      </div>

      <div class="monograph-lower">
        <div class="dossier-pane">
          <h4>Güçlü Yönler</h4>
          <ul class="editorial-ul pro">
            ${m.pros.map((p) => `<li>${p}</li>`).join('')}
          </ul>
        </div>
        <div class="dossier-pane">
          <h4>Eksiler ve Riskler</h4>
          <ul class="editorial-ul con">
            ${m.cons.map((c) => `<li>${c}</li>`).join('')}
          </ul>
        </div>
        <div class="dossier-pane">
          <h4>Yurtiçi Kullanıcı Kayıtları</h4>
          <span class="pane-source">${m.reviewsTR.source}</span>
          <ul class="editorial-ul log">
            ${m.reviewsTR.highlights.map((h) => `<li>${h}</li>`).join('')}
          </ul>
        </div>
        <div class="dossier-pane">
          <h4>Yurtdışı Lab &amp; Topluluk</h4>
          <span class="pane-source">${m.reviewsGlobal.source}</span>
          <ul class="editorial-ul log">
            ${m.reviewsGlobal.highlights.map((h) => `<li>${h}</li>`).join('')}
          </ul>
        </div>
      </div>

      <div class="monograph-tip">
        <div><strong>Satın Alma Kuralı</strong> ${m.buyingTip}</div>
        <span class="mono" style="opacity:0.7;">${m.ports}</span>
      </div>
    `;

    const gimbalBtn = document.getElementById('gimbalTestBtn');
    if (gimbalBtn && m.hasGimbal) {
      gimbalBtn.addEventListener('click', () => {
        state.gimbalTilted = !state.gimbalTilted;
        document.getElementById('hwPhoto').classList.toggle('is-tilted', state.gimbalTilted);
        gimbalBtn.classList.toggle('is-on', state.gimbalTilted);
        gimbalBtn.textContent = state.gimbalTilted ? 'Duvardan Tavana (Aktif)' : `Gimbal ${m.gimbalMaxDeg}° Test Et`;
      });
    }

    document.getElementById('loadSplitBtn').addEventListener('click', () => {
      state.leftId = m.id;
      if (state.rightId === m.id) {
        state.rightId = MODELS.find((x) => x.id !== m.id).id;
      }
      leftSelect.value = state.leftId;
      rightSelect.value = state.rightId;
      syncPresetHighlight();
      drawSplitCinema();
      document.getElementById('perde-testi').scrollIntoView({ behavior: 'smooth' });
    });
  }

  // =========================================================================
  // 4A. PLAYABLE INPUT LAG REFLEX TEST
  // =========================================================================
  const lagModelBtns = document.getElementById('lagModelBtns');
  const reflexChamber = document.getElementById('reflexChamber');
  const reflexCanvas = document.getElementById('reflexCanvas');
  const rCtx = reflexCanvas.getContext('2d');
  const reflexFeedback = document.getElementById('reflexFeedback');
  const reflexFireBtn = document.getElementById('reflexFireBtn');

  let targetX = 0.5;
  let targetDir = 1;
  let lastFrameT = performance.now();
  let lastShot = null; // { pressX, fireX, missPx, lagMs, stamp }

  function renderLagButtons() {
    const picks = [
      byId('vali-1-pro'),
      byId('xiaomi-l1-pro'),
      byId('wanbo-x5s'),
      byId('viewsonic-lx60hd')
    ];
    const shortTag = {
      'vali-1-pro': 'Vali',
      'xiaomi-l1-pro': 'L1 Pro',
      'wanbo-x5s': 'X5S',
      'viewsonic-lx60hd': 'LX60HD',
      'philips-neopix-150': 'NeoPix'
    };
    lagModelBtns.innerHTML = picks.map((m) => `
      <button type="button" class="inst-btn ${m.inputLagMs > 100 ? 'is-danger' : ''} ${m.id === state.lagId ? 'is-active' : ''}" data-lag-id="${m.id}">
        ${shortTag[m.id]} · ${m.inputLagMs}ms
      </button>
    `).join('');

    lagModelBtns.querySelectorAll('.inst-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.lagId = btn.dataset.lagId;
        lastShot = null;
        const m = byId(state.lagId);
        reflexFeedback.textContent = `${m.name} (${m.inputLagMs} ms) yüklendi — hedef merkezdeyken ateş et.`;
        renderLagButtons();
      });
    });
  }

  function triggerReflexShot() {
    const m = byId(state.lagId);
    const pressX = targetX;
    const lagMs = m.inputLagMs;
    setTimeout(() => {
      const fireX = targetX;
      const W = reflexChamber.clientWidth || 520;
      const missPx = Math.round(Math.abs(fireX - 0.5) * W);
      const pressMissPx = Math.round(Math.abs(pressX - 0.5) * W);
      lastShot = { pressX, fireX, missPx, pressMissPx, lagMs, stamp: performance.now() };

      if (missPx <= 16) {
        reflexFeedback.innerHTML = `<span style="color:#38C684;">İSABET! (${missPx} px sapma)</span> · ${m.shortName} ${lagMs} ms gecikme`;
      } else if (lagMs > 100) {
        reflexFeedback.innerHTML = `<span style="color:#FF8E7B;">ISKALADI (${missPx} px kaydı!)</span> · Basışın ${pressMissPx} px idi, 163 ms lag hedefi kaçırttı.`;
      } else {
        reflexFeedback.innerHTML = `<span style="color:#F2F0EA;">${missPx} px sapma</span> · ${m.shortName} (${lagMs} ms) gündelik oyun için makul.`;
      }
    }, lagMs);
  }

  reflexChamber.addEventListener('click', triggerReflexShot);
  reflexFireBtn.addEventListener('click', triggerReflexShot);
  reflexChamber.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      triggerReflexShot();
    }
  });

  function resizeLabCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rRect = reflexChamber.getBoundingClientRect();
    if (rRect.width > 0 && rRect.height > 0) {
      reflexCanvas.width = Math.round(rRect.width * dpr);
      reflexCanvas.height = Math.round(rRect.height * dpr);
      rCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const sRect = spectrumCanvas.getBoundingClientRect();
    if (sRect.width > 0 && sRect.height > 0) {
      spectrumCanvas.width = Math.round(sRect.width * dpr);
      spectrumCanvas.height = Math.round(sRect.height * dpr);
      spCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function tickReflex(now) {
    const dt = Math.min(0.05, (now - lastFrameT) / 1000);
    lastFrameT = now;

    // Constant sweep speed across rail (~0.72 rail/sec so 163ms = ~12% rail drift -> visually brutal!)
    targetX += targetDir * dt * 0.72;
    if (targetX >= 0.92) { targetX = 0.92; targetDir = -1; }
    if (targetX <= 0.08) { targetX = 0.08; targetDir = 1; }

    const W = reflexChamber.clientWidth || 520;
    const H = reflexChamber.clientHeight || 164;
    rCtx.clearRect(0, 0, W, H);

    // Millimeter scale ticks
    rCtx.strokeStyle = 'rgba(242, 240, 234, 0.09)';
    rCtx.lineWidth = 1;
    for (let x = 20; x < W; x += 20) {
      const tall = x % 100 === 0 ? 12 : 6;
      rCtx.beginPath();
      rCtx.moveTo(x, H - tall);
      rCtx.lineTo(x, H);
      rCtx.stroke();
    }

    // Center hit zone
    const cx = W * 0.5;
    rCtx.fillStyle = 'rgba(217, 56, 30, 0.14)';
    rCtx.fillRect(cx - 16, 0, 32, H);

    rCtx.strokeStyle = '#D9381E';
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.moveTo(cx, 0);
    rCtx.lineTo(cx, H);
    rCtx.stroke();

    // Horizontal guide rail
    rCtx.strokeStyle = 'rgba(242, 240, 234, 0.22)';
    rCtx.lineWidth = 1;
    rCtx.beginPath();
    rCtx.moveTo(16, H * 0.5);
    rCtx.lineTo(W - 16, H * 0.5);
    rCtx.stroke();

    // Previous shot visualization: Ghost press position -> Delayed actual shot position
    if (lastShot && now - lastShot.stamp < 4500) {
      const px = lastShot.pressX * W;
      const fx = lastShot.fireX * W;

      // Lag drift span
      rCtx.strokeStyle = lastShot.lagMs > 100 ? 'rgba(217, 56, 30, 0.85)' : 'rgba(56, 198, 132, 0.85)';
      rCtx.lineWidth = 3;
      rCtx.beginPath();
      rCtx.moveTo(px, H * 0.5 + 26);
      rCtx.lineTo(fx, H * 0.5 + 26);
      rCtx.stroke();

      // Press ghost
      rCtx.fillStyle = 'rgba(242, 240, 234, 0.65)';
      rCtx.beginPath();
      rCtx.arc(px, H * 0.5 + 26, 4, 0, Math.PI * 2);
      rCtx.fill();

      // Actual delayed fire marker
      rCtx.fillStyle = lastShot.lagMs > 100 ? '#D9381E' : '#38C684';
      rCtx.beginPath();
      rCtx.arc(fx, H * 0.5 + 26, 6, 0, Math.PI * 2);
      rCtx.fill();

      rCtx.font = '600 10px "JetBrains Mono", monospace';
      rCtx.fillStyle = 'rgba(242,240,234,0.75)';
      rCtx.fillText(`+${lastShot.lagMs} ms kayma`, Math.min(W - 95, Math.max(12, (px + fx) / 2 - 34)), H * 0.5 + 46);
    }

    // Moving optical target crosshair
    const tx = targetX * W;
    const ty = H * 0.5;
    rCtx.strokeStyle = '#F2F0EA';
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.arc(tx, ty, 13, 0, Math.PI * 2);
    rCtx.stroke();
    rCtx.fillStyle = '#F2F0EA';
    rCtx.beginPath();
    rCtx.arc(tx, ty, 3.5, 0, Math.PI * 2);
    rCtx.fill();

    // Top telemetry badge
    const m = byId(state.lagId);
    rCtx.font = '600 11px "JetBrains Mono", monospace';
    rCtx.fillStyle = m.inputLagMs > 100 ? '#FF8E7B' : '#38C684';
    rCtx.fillText(`${m.shortName.toUpperCase()} · ${m.inputLagMs} MS`, 14, 22);
    rCtx.fillStyle = 'rgba(242,240,234,0.5)';
    rCtx.fillText('HEDEF BÖLGESİ', cx - 42, 22);

    requestAnimationFrame(tickReflex);
  }

  // =========================================================================
  // 4B. ACOUSTIC FAN dB SPECTRUM CHAMBER + WEB AUDIO
  // =========================================================================
  const noiseModelBtns = document.getElementById('noiseModelBtns');
  const spectrumCanvas = document.getElementById('spectrumCanvas');
  const spCtx = spectrumCanvas.getContext('2d');
  const acousticNote = document.getElementById('acousticNote');
  const audioToggleBtn = document.getElementById('audioToggleBtn');
  const audioToggleText = document.getElementById('audioToggleText');

  let audioCtx = null;
  let gainNode = null;
  let specPhase = 0;

  function renderNoiseButtons() {
    const sorted = [...MODELS].sort((a, b) => a.fanDb - b.fanDb);
    const shortTag = {
      'vali-1-pro': 'Vali',
      'xiaomi-l1-pro': 'L1 Pro',
      'wanbo-x5s': 'X5S',
      'viewsonic-lx60hd': 'LX60HD',
      'philips-neopix-150': 'NeoPix'
    };
    noiseModelBtns.innerHTML = sorted.map((m) => `
      <button type="button" class="inst-btn ${m.fanDb >= 38 ? 'is-danger' : ''} ${m.id === state.noiseId ? 'is-active' : ''}" data-noise-id="${m.id}">
        ${shortTag[m.id]} · ${m.fanDb}dB
      </button>
    `).join('');

    noiseModelBtns.querySelectorAll('.inst-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.noiseId = btn.dataset.noiseId;
        updateAcousticUI();
      });
    });
  }

  function updateAcousticUI() {
    const m = byId(state.noiseId);
    noiseModelBtns.querySelectorAll('.inst-btn').forEach((b) =>
      b.classList.toggle('is-active', b.dataset.noiseId === state.noiseId)
    );

    const mult = Math.pow(2, (m.fanDb - 26) / 10).toFixed(1);
    if (m.fanDb <= 27) {
      acousticNote.innerHTML = `<strong style="color:#38C684;">${m.name} (${m.fanDb} dB · Referans 1.0×):</strong> Listedeki en sessiz soğutma. Düşük seste bile fan neredeyse duyulmaz.`;
    } else if (m.fanDb <= 30) {
      acousticNote.innerHTML = `<strong style="color:#F2F0EA;">${m.name} (${m.fanDb} dB · ${mult}× algılanan ses):</strong> Makul ev sineması seviyesi; diyalog sesi fanı örter.`;
    } else {
      acousticNote.innerHTML = `<strong style="color:#FF8E7B;">${m.name} (${m.fanDb} dB · ${mult}× daha gürültülü):</strong> Sessiz sahnelerde ve yakında oturulduğunda belirgin uğultu yapar.`;
    }

    if (gainNode && state.audioOn) {
      const rel = Math.pow(10, (m.fanDb - 40) / 20) * 0.16;
      gainNode.gain.setTargetAtTime(rel, audioCtx.currentTime, 0.08);
    }
  }

  audioToggleBtn.addEventListener('click', () => {
    if (!state.audioOn) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) {
        audioCtx = new AC();
        const len = audioCtx.sampleRate * 2;
        const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          data[i] = (b0 + b1 + b2 + w * 0.04) * 0.7;
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 580;
        gainNode = audioCtx.createGain();
        gainNode.gain.value = 0.0005;
        src.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        src.start();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      state.audioOn = true;
      audioToggleBtn.classList.add('is-playing');
      audioToggleBtn.setAttribute('aria-pressed', 'true');
      audioToggleText.textContent = 'Fan Sesini Durdur';
      updateAcousticUI();
    } else {
      state.audioOn = false;
      if (gainNode && audioCtx) gainNode.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.05);
      audioToggleBtn.classList.remove('is-playing');
      audioToggleBtn.setAttribute('aria-pressed', 'false');
      audioToggleText.textContent = 'Göreceli Fan Sesini Dinle';
    }
  });

  function tickSpectrum() {
    const m = byId(state.noiseId);
    const W = spectrumCanvas.clientWidth || 520;
    const H = spectrumCanvas.clientHeight || 164;
    spCtx.clearRect(0, 0, W, H);

    // Reference 30 dB threshold line
    const refY = H * 0.54;
    spCtx.strokeStyle = 'rgba(242, 240, 234, 0.14)';
    spCtx.setLineDash([4, 4]);
    spCtx.beginPath();
    spCtx.moveTo(0, refY);
    spCtx.lineTo(W, refY);
    spCtx.stroke();
    spCtx.setLineDash([]);

    const bars = 36;
    const gap = 4;
    const barW = (W - 28 - gap * (bars - 1)) / bars;
    const intensity = Math.pow((m.fanDb - 21) / 19, 1.5);
    const color = m.fanDb >= 38 ? '#D9381E' : m.fanDb <= 27 ? '#38C684' : '#E5DDD0';

    specPhase += 0.065 + intensity * 0.05;

    for (let i = 0; i < bars; i++) {
      const normI = i / (bars - 1);
      // Fan acoustic energy peaks in low-mid frequencies (0.15..0.55)
      const curve = Math.exp(-Math.pow((normI - 0.34) / 0.32, 2));
      const flutter = 0.68 + 0.32 * Math.sin(specPhase * (1.2 + (i % 5) * 0.25) + i * 0.9);
      const barH = Math.max(4, intensity * curve * flutter * (H - 42));
      const x = 14 + i * (barW + gap);
      spCtx.fillStyle = color;
      spCtx.fillRect(x, H - 14 - barH, barW, barH);
    }

    spCtx.font = '700 24px "JetBrains Mono", monospace';
    spCtx.fillStyle = color;
    spCtx.fillText(`${m.fanDb} dB`, 14, 32);

    spCtx.font = '500 10px "JetBrains Mono", monospace';
    spCtx.fillStyle = 'rgba(242, 240, 234, 0.45)';
    spCtx.fillText('30 dB SESSİZLİK EŞİĞİ', W - 140, refY - 6);

    requestAnimationFrame(tickSpectrum);
  }

  // =========================================================================
  // 5. ARCHITECTURAL 21-LINE SPECIFICATION LEDGER
  // =========================================================================
  const matA = document.getElementById('matA');
  const matB = document.getElementById('matB');
  const matVs = document.getElementById('matVs');
  const matCriticalBtn = document.getElementById('matCriticalBtn');
  const archHead = document.getElementById('archHead');
  const archBody = document.getElementById('archBody');

  function initMatrix() {
    MODELS.forEach((m) => {
      matA.insertAdjacentHTML('beforeend', `<option value="${m.id}">${m.name}</option>`);
      matB.insertAdjacentHTML('beforeend', `<option value="${m.id}">${m.name}</option>`);
    });
    matB.value = state.matB;

    matA.addEventListener('change', () => {
      state.matA = matA.value;
      const pair = state.matA !== 'all';
      matVs.style.display = pair ? 'inline' : 'none';
      matB.style.display = pair ? 'inline-block' : 'none';
      if (pair && state.matB === state.matA) {
        state.matB = MODELS.find((m) => m.id !== state.matA).id;
        matB.value = state.matB;
      }
      renderMatrix();
    });

    matB.addEventListener('change', () => {
      state.matB = matB.value;
      renderMatrix();
    });

    matCriticalBtn.addEventListener('click', () => {
      state.matCritical = !state.matCritical;
      matCriticalBtn.classList.toggle('is-on', state.matCritical);
      matCriticalBtn.setAttribute('aria-pressed', String(state.matCritical));
      renderMatrix();
    });
  }

  function renderMatrix() {
    const pair = state.matA !== 'all';
    archHead.innerHTML = `
      <tr>
        <th>Teknik Kalem</th>
        ${MODELS.map((m) => {
          const foc = pair && (m.id === state.matA || m.id === state.matB);
          const cls = pair ? (foc ? 'col-focus' : 'col-dim') : '';
          return `<th class="${cls}">${m.shortName}<br><span class="mono" style="font-size:0.74rem; color:var(--red); font-weight:600;">${m.priceLabel}</span></th>`;
        }).join('')}
      </tr>
    `;

    const activeList = pair ? MODELS.filter((m) => m.id === state.matA || m.id === state.matB) : MODELS;

    archBody.innerHTML = MATRIX_ROWS.map((row) => {
      let best = null, worst = null;
      if (row.numeric) {
        const vals = activeList.map((m) => m[row.numeric]);
        best = row.best === 'high' ? Math.max(...vals) : Math.min(...vals);
        worst = row.best === 'high' ? Math.min(...vals) : Math.max(...vals);
      }
      const rowStyle = state.matCritical && !row.critical ? 'style="opacity:0.26;"' : '';

      return `
        <tr ${rowStyle}>
          <td>${row.label}</td>
          ${MODELS.map((m) => {
            const val = row.format ? row.format(m) : m[row.key];
            const foc = pair && (m.id === state.matA || m.id === state.matB);
            const colCls = pair ? (foc ? 'col-focus' : 'col-dim') : '';
            let tone = '';

            if (!pair || foc) {
              if (row.numeric) {
                if (m[row.numeric] === best && best !== worst) tone = 'win';
                else if (m[row.numeric] === worst && (row.numeric === 'inputLagMs' || row.numeric === 'fanDb' || row.numeric === 'realLumens')) {
                  tone = 'risk';
                }
              } else if (row.bool) {
                if (m[row.bool] && (row.bool === 'hasGimbal' || row.bool === 'isSealed' || state.matCritical)) tone = 'win';
                if (!m[row.bool] && (row.bool === 'hasBluetooth' || row.bool === 'hasArc')) tone = 'risk';
              }
            }

            return `<td class="${colCls} ${row.mono ? 'mono' : ''} ${tone}">${val}</td>`;
          }).join('')}
        </tr>
      `;
    }).join('');
  }

  // =========================================================================
  // 6. ARCHITECTURAL ROOM FLOORPLAN CONFIGURATOR
  // =========================================================================
  const roomDistSlider = document.getElementById('roomDistSlider');
  const roomDistLabel = document.getElementById('roomDistLabel');
  const floorplanSvg = document.getElementById('floorplanSvg');
  const configVerdict = document.getElementById('configVerdict');

  function scoreForRoom(m, c) {
    let score = 50;
    const reasons = [];

    // Check screen size at user's room distance
    const widthM = c.dist / m.throwRatio;
    const diagIn = Math.round(widthM * 1.147 * 39.3701);
    if (diagIn > m.screenMax) {
      score -= 18;
    }

    if (c.room === 'bright') {
      if (m.realLumens >= 500) { score += 26; reasons.push('listedeki en yüksek gerçek ışık çıkışıyla ortam ışığına en dirençli cihaz'); }
      else if (m.realLumens >= 400) score += 10;
      else if (m.realLumens <= 220) score -= 42;
      else score -= 14;
    } else if (c.room === 'dim') {
      if (m.realLumens >= 500) { score += 20; reasons.push('yüksek parlaklığıyla loş akşam ışığını rahat tolere ediyor'); }
      else if (m.realLumens >= 400) score += 14;
      else if (m.realLumens <= 220) score -= 35;
      else score -= 4;
    } else {
      score += 8;
      if (m.contrastNumeric >= 3000) score += 8;
    }

    if (c.budget === '10k') {
      if (m.priceTypical <= 11000) { score += 40; reasons.push('10.000 TL bütçe tavanına giren tek model'); }
      else score -= 36;
    } else if (c.budget === '17k') {
      if (m.priceTypical <= 17500) score += 16;
      else if (m.priceMin <= 15500) score += 4;
      else score -= 18;
    } else {
      if (m.id === 'philips-neopix-150') score -= 24;
      else score += 8;
    }

    if (c.ceiling === 'yes') {
      if (m.hasGimbal) { score += 22; reasons.push(`dahili ${m.gimbalMaxDeg}° döner ayağıyla tavana yansıtma zahmetsiz`); }
      else score -= 12;
    }

    if (c.os === 'full') {
      if (m.osType === 'googletv') { score += 20; reasons.push('resmi Google TV + Widevine L1 Netflix ve tam APK özgürlüğü sunuyor'); }
      else if (m.osType === 'vidaa') score -= 16;
      else score -= 30;
    } else if (c.os === 'basic') {
      if (m.osType === 'googletv' || m.osType === 'vidaa') score += 12;
      else score -= 24;
    } else {
      if (m.id === 'wanbo-x5s') { score += 15; reasons.push('harici cihazın olduğu için VIDAA kısıtına takılmadan maksimum parlaklık veriyor'); }
      if (m.id === 'philips-neopix-150') score += 8;
    }

    if (c.gaming === 'yes') {
      if (!m.gamingViable) score -= 50;
      else if (m.inputLagMs <= 45) { score += 14; reasons.push('Oyun/PC moduyla gündelik konsol kullanımında makul tepki veriyor'); }
      else score += 6;
    }

    if (c.priority === 'sealed') {
      if (m.isSealed) { score += 20; reasons.push('tam kapalı toz korumalı optik motoruyla uzun ömür güveni veriyor'); }
      else score -= 14;
    } else if (c.priority === 'quiet') {
      if (m.fanDb <= 26 && m.realLumens >= 500) { score += 22; reasons.push('26 dB fısıltı sessizliğini 1100 ANSI parlaklıkla birleştiriyor'); }
      else if (m.fanDb <= 29) score += 10;
      else if (m.fanDb >= 38) score -= 22;
    } else {
      if (m.id === 'vali-1-pro') { score += 14; reasons.push('MEMC, 32 GB depolama, 12W ses ve eARC ile en komple paket'); }
      if (m.id === 'wanbo-x5s') score += 10;
    }

    let caveat = '';
    if (m.id === 'vali-1-pro') caveat = 'Tam hermetik kapalı optik motor değil — kurumsal satıcıdan alıp ilk gün siyah/beyaz ekranda toz ve ölü piksel kontrolü yap.';
    else if (m.id === 'wanbo-x5s') caveat = 'VIDAA OS’te Google Play / APK yok — Stremio veya yerli uygulamalar gerekirse harici bir TV Stick takman gerekir.';
    else if (m.id === 'xiaomi-l1-pro') caveat = '400 ISO lümen yalnızca karanlık odada parlar; ~20K etiketinde indirim kovalamak F/P açısından mantıklı.';
    else if (m.id === 'viewsonic-lx60hd') caveat = '163 ms input lag, ~40 dB yüksek fan sesi ve HDMI ARC yokluğu nedeniyle kesinlikle yalnızca film/dizi amaçlı.';
    else caveat = '250 lümen zifiri karanlık ve maks. 80" ister; Netflix için harici TV Stick / HDMI kablo + kablolu hoparlör gerekir.';

    return {
      model: m,
      score: Math.max(8, Math.min(99, Math.round(score))),
      reasons,
      caveat,
      diagIn,
      widthCm: Math.round(widthM * 100),
      heightCm: Math.round(widthM * (9 / 16) * 100)
    };
  }

  function drawFloorplan(best) {
    const dist = state.cfg.dist;
    const distFrac = (dist - 1.4) / (4.2 - 1.4); // 0..1
    const wallX = 560;
    const projX = Math.round(350 - distFrac * 240);
    const cy = 115;
    const screenSpan = Math.min(168, Math.max(58, (best.widthCm / 320) * 170));
    const sy1 = Math.round(cy - screenSpan / 2);
    const sy2 = Math.round(cy + screenSpan / 2);
    const over = best.diagIn > best.model.screenMax;
    const coneColor = over ? 'rgba(217, 56, 30, 0.24)' : 'rgba(242, 240, 234, 0.12)';
    const strokeCol = over ? '#D9381E' : '#F2F0EA';

    floorplanSvg.innerHTML = `
      <!-- Room Blueprint Border -->
      <rect x="34" y="20" width="546" height="190" fill="none" stroke="rgba(242,240,234,0.22)" stroke-width="1.5" />
      <!-- Architectural grid lines -->
      <line x1="34" y1="${cy}" x2="580" y2="${cy}" stroke="rgba(242,240,234,0.08)" stroke-dasharray="4 4" />
      <!-- Optical Throw Cone -->
      <polygon points="${projX},${cy} ${wallX},${sy1} ${wallX},${sy2}" fill="${coneColor}" stroke="${strokeCol}" stroke-width="1" stroke-dasharray="3 3" />
      <!-- Screen Plane on Wall -->
      <line x1="${wallX}" y1="${sy1}" x2="${wallX}" y2="${sy2}" stroke="#D9381E" stroke-width="4" />
      <!-- Projector Unit -->
      <rect x="${projX - 18}" y="${cy - 12}" width="24" height="24" fill="#18181B" stroke="#F2F0EA" stroke-width="1.5" />
      <circle cx="${projX + 6}" cy="${cy}" r="3.5" fill="#D9381E" />
      <!-- Distance Dimension Line -->
      <line x1="${projX + 6}" y1="194" x2="${wallX}" y2="194" stroke="rgba(242,240,234,0.45)" stroke-width="1" />
      <line x1="${projX + 6}" y1="188" x2="${projX + 6}" y2="200" stroke="rgba(242,240,234,0.45)" stroke-width="1" />
      <line x1="${wallX}" y1="188" x2="${wallX}" y2="200" stroke="rgba(242,240,234,0.45)" stroke-width="1" />
      <text x="${Math.round((projX + wallX) / 2)}" y="186" text-anchor="middle" fill="#F2F0EA" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600">ATIM: ${dist.toFixed(1)} m (${best.model.throwRatio.toFixed(2)}:1)</text>
      <!-- Screen Measurement Label -->
      <text x="588" y="${cy - 6}" fill="#FF8E7B" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">${best.diagIn}"</text>
      <text x="588" y="${cy + 10}" fill="rgba(242,240,234,0.65)" font-family="JetBrains Mono, monospace" font-size="10">${best.widthCm}cm</text>
      <!-- Top Left Spec Stamp -->
      <text x="46" y="38" fill="rgba(242,240,234,0.55)" font-family="JetBrains Mono, monospace" font-size="10">PLAN KROKİSİ · ${best.model.shortName.toUpperCase()} · ${best.widthCm}×${best.heightCm} CM PERDE</text>
      ${over ? `<text x="46" y="54" fill="#FF8E7B" font-family="JetBrains Mono, monospace" font-size="10">! DİKKAT: ${best.model.screenMax}" MAKSİMUM ÖNERİLEN SINIR AŞILDI</text>` : ''}
    `;
  }

  function renderConfigurator() {
    roomDistLabel.textContent = `${state.cfg.dist.toFixed(1)} m`;
    const ranked = MODELS.map((m) => scoreForRoom(m, state.cfg)).sort((a, b) => b.score - a.score);
    const best = ranked[0];
    const second = ranked[1];

    drawFloorplan(best);

    const reasonText = best.reasons.length
      ? `Odandaki ${state.cfg.dist.toFixed(1)} m mesafede <strong>${best.diagIn} inç (${best.widthCm} × ${best.heightCm} cm)</strong> perde açan <strong>${best.model.name}</strong>, ${best.reasons.slice(0, 3).join(', ')} nedeniyle 1 numara.`
      : best.model.verdictSummary;

    configVerdict.innerHTML = `
      <div class="winner-top">
        <div>
          <h3 class="winner-title">${best.model.name}</h3>
          <span class="mono" style="font-size:0.78rem; color:#FF8E7B;">${best.model.priceLabel} · ${best.model.role}</span>
        </div>
        <span class="winner-score">%${best.score} uyum</span>
      </div>

      <p class="winner-text">${reasonText}</p>

      <div class="winner-caveat">
        <strong class="mono" style="color:#FF8E7B;">TEK TAVİZ:</strong> ${best.caveat}
      </div>

      <div class="rank-bars">
        ${ranked.map((r, i) => `
          <div class="rank-line ${i === 0 ? 'is-top' : ''}">
            <span>${i + 1}. ${r.model.shortName}</span>
            <div class="rank-track"><div class="rank-fill" style="width:${r.score}%;"></div></div>
            <span class="mono" style="text-align:right;">%${r.score}</span>
          </div>
        `).join('')}
      </div>

      <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:4px;">
        <button type="button" class="btn-solid" id="cfgCompareBtn">${best.model.shortName} vs ${second.model.shortName} Perdede Gör</button>
        <button type="button" class="btn-hairline-dark" id="cfgMonoBtn">Monografiyi Aç</button>
      </div>
    `;

    document.getElementById('cfgCompareBtn').addEventListener('click', () => {
      state.leftId = best.model.id;
      state.rightId = second.model.id;
      leftSelect.value = state.leftId;
      rightSelect.value = state.rightId;
      state.inches = Math.max(60, Math.min(130, Math.round(best.diagIn / 5) * 5));
      inchSlider.value = state.inches;
      syncPresetHighlight();
      drawSplitCinema();
      document.getElementById('perde-testi').scrollIntoView({ behavior: 'smooth' });
    });

    document.getElementById('cfgMonoBtn').addEventListener('click', () => {
      state.monographId = best.model.id;
      state.gimbalTilted = false;
      renderMonograph();
      document.getElementById('monografi').scrollIntoView({ behavior: 'smooth' });
    });
  }

  function initConfigurator() {
    roomDistSlider.addEventListener('input', (e) => {
      state.cfg.dist = Number(e.target.value);
      renderConfigurator();
    });

    document.querySelectorAll('[data-cfg]').forEach((group) => {
      const key = group.dataset.cfg;
      group.querySelectorAll('.cfg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.cfg[key] = btn.dataset.val;
          group.querySelectorAll('.cfg-btn').forEach((b) => b.classList.toggle('is-selected', b === btn));
          renderConfigurator();
        });
      });
    });
  }

  // =========================================================================
  // SCROLL REVEAL CHOREOGRAPHY
  // =========================================================================
  function initScrollReveal() {
    if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('js-ready');
      const items = document.querySelectorAll('.reveal');
      items.forEach((el) => el.classList.add('is-hidden'));

      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.remove('is-hidden');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.06, rootMargin: '0px 0px -24px 0px' });

      items.forEach((el) => io.observe(el));
    }
  }

  // =========================================================================
  // BOOTSTRAP
  // =========================================================================
  renderHeroLedger();
  initSplitControls();
  resizeSplitCanvas();

  renderSpecimenTabs();
  renderMonograph();

  renderLagButtons();
  renderNoiseButtons();
  updateAcousticUI();
  resizeLabCanvases();

  initMatrix();
  renderMatrix();

  initConfigurator();
  renderConfigurator();

  initScrollReveal();
  syncTopBarTheme();

  window.addEventListener('resize', () => {
    resizeSplitCanvas();
    resizeLabCanvases();
  });

  requestAnimationFrame(tickReflex);
  requestAnimationFrame(tickSpectrum);
})();
