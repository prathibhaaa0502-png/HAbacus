(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const menuCanvas = $("menu-canvas");
  const menuCtx = menuCanvas.getContext("2d", { alpha: false });
  const mainMenu = $("main-menu");
  const overlay = document.getElementById("screen-overlay");
  const game = new window.AqueductGame(window.AQUEDUCT_LEVELS, window.AQUEDUCT_WORLD);
  const keys = new Set();
  const touchControls = new Set();
  let started = false;
  let paused = false;
  let previousTime = 0;
  let animationTime = 0;
  let jumpQueued = false;
  let useQueued = false;
  let lastContext = "";
  let pixelRatio = 1;
  let menuPixelRatio = 1;
  let selectedLevelIndex = 0;
  let deathsAtLevelStart = 0;
  let runScore = 0;
  let audioContext = null;
  let storageWarningShown = false;
  const settings = { soundEnabled: true, volume: 0.45 };
  const bestScoreKey = "braided-delta-best-score";
  const unlockedLevelKey = "braided-delta-unlocked-level";
  const settingsKey = "braided-delta-settings";
  const savedProgress = readSavedProgress();
  let bestScore = savedProgress.bestScore;
  game.unlockedLevel = Math.max(game.unlockedLevel, savedProgress.unlockedLevel);
  settings.soundEnabled = savedProgress.settings.soundEnabled;
  settings.volume = savedProgress.settings.volume;

  const levelName = $("level-name");
  const levelNumber = $("level-number");
  const valveCount = $("valve-count");
  const objectiveText = $("objective-text");
  const contextText = $("context-text");
  const overlayEyebrow = $("overlay-eyebrow");
  const overlayTitle = $("overlay-title");
  const overlayCopy = $("overlay-copy");
  const overlayHint = $("overlay-hint");
  const overlayButton = $("overlay-button");
  const menuDetailPanel = $("menu-detail-panel");

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * pixelRatio));
    canvas.height = Math.max(1, Math.round(rect.height * pixelRatio));
    resizeMenuCanvas();
  }

  function resizeMenuCanvas() {
    const rect = mainMenu.getBoundingClientRect();
    menuPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    menuCanvas.width = Math.max(1, Math.round(rect.width * menuPixelRatio));
    menuCanvas.height = Math.max(1, Math.round(rect.height * menuPixelRatio));
  }

  function showOverlay(kind) {
    overlay.hidden = false;
    if (kind === "paused") {
      overlayEyebrow.textContent = "TAKE A BREATH";
      overlayTitle.innerHTML = "The current<br><em>can wait.</em>";
      overlayCopy.textContent = "Your place in the crossing is safe.";
      overlayButton.innerHTML = 'Resume crossing <span aria-hidden="true">↗</span>';
      overlayButton.onclick = () => {
        paused = false;
        overlay.hidden = true;
        playSound("click");
      };
      overlayHint.hidden = true;
    } else {
      overlayEyebrow.textContent = "WATER, RETURNED";
      overlayTitle.innerHTML = "The braid<br><em>holds.</em>";
      overlayCopy.textContent = game.levelIndex < game.levels.length - 1
        ? `The channels are flowing again. You earned ${runScore.toLocaleString()} points.`
        : `Every channel has found its way home. Final crossing: ${runScore.toLocaleString()} points.`;
      overlayButton.innerHTML = game.levelIndex < game.levels.length - 1
        ? 'Continue upriver <span aria-hidden="true">↗</span>'
        : 'Return to the delta <span aria-hidden="true">↻</span>';
      overlayButton.onclick = () => {
        if (game.levelIndex < game.levels.length - 1) {
          selectedLevelIndex = game.levelIndex + 1;
          game.loadLevel(selectedLevelIndex);
          deathsAtLevelStart = game.deaths;
          started = true;
          paused = false;
          overlay.hidden = true;
          syncHud();
        } else {
          returnToMainMenu();
        }
        playSound("click");
      };
      overlayHint.hidden = true;
    }
  }

  function readSavedProgress() {
    const defaults = {
      bestScore: 0,
      unlockedLevel: 0,
      settings: { soundEnabled: true, volume: 0.45 }
    };
    try {
      const best = Number(window.localStorage.getItem(bestScoreKey));
      const unlocked = Number(window.localStorage.getItem(unlockedLevelKey));
      const savedSettings = JSON.parse(window.localStorage.getItem(settingsKey) || "null");
      return {
        bestScore: Number.isFinite(best) && best > 0 ? Math.floor(best) : defaults.bestScore,
        unlockedLevel: Number.isInteger(unlocked) ? Math.max(0, Math.min(game.levels.length - 1, unlocked)) : 0,
        settings: {
          soundEnabled: typeof savedSettings?.soundEnabled === "boolean" ? savedSettings.soundEnabled : defaults.settings.soundEnabled,
          volume: Number.isFinite(savedSettings?.volume) ? Math.max(0, Math.min(1, savedSettings.volume)) : defaults.settings.volume
        }
      };
    } catch (error) {
      console.warn("Saved game settings are unavailable; using defaults.", error);
      return defaults;
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(settingsKey, JSON.stringify(settings));
    } catch (error) {
      warnStorageOnce("Could not save sound preferences.", error);
    }
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(bestScoreKey, String(bestScore));
      window.localStorage.setItem(unlockedLevelKey, String(game.unlockedLevel));
    } catch (error) {
      warnStorageOnce("Could not save score or level progress.", error);
    }
  }

  function warnStorageOnce(message, error) {
    if (storageWarningShown) return;
    storageWarningShown = true;
    console.warn(message, error);
  }

  function updateScoreDisplay() {
    $("best-score").textContent = bestScore.toLocaleString("en-US").padStart(5, "0");
    $("score-caption").textContent = bestScore ? "Your finest run through the delta" : "Complete a crossing to set a record";
  }

  function updateSoundControls() {
    const button = $("menu-sound-button");
    button.setAttribute("aria-pressed", String(settings.soundEnabled));
    $("menu-sound-label").textContent = settings.soundEnabled ? "SOUND ON" : "SOUND OFF";
  }

  function playSound(type) {
    if (!settings.soundEnabled || settings.volume <= 0) return;
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) return;
    if (!audioContext) audioContext = new AudioContextType();
    if (audioContext.state === "suspended") {
      audioContext.resume().catch((error) => console.warn("Audio could not be resumed.", error));
    }

    const notes = {
      click: [520, 0.055],
      start: [392, 0.14],
      jump: [440, 0.09],
      valve: [660, 0.2],
      fall: [180, 0.22],
      complete: [784, 0.34]
    };
    const [frequency, duration] = notes[type] || notes.click;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;
    oscillator.type = type === "fall" ? "triangle" : "sine";
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(80, frequency * 1.28), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, settings.volume * 0.09), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  function setMenuView(view) {
    for (const [id, name] of [
      ["levels-button", "levels"],
      ["how-to-button", "howto"],
      ["settings-button", "settings"]
    ]) {
      $(id).setAttribute("aria-pressed", String(view === name));
    }
    menuDetailPanel.replaceChildren();

    if (view === "levels") {
      appendPanelHeading("SELECT A CHANNEL", "Level selection", "Choose any channel you have restored.");
      const list = document.createElement("div");
      list.className = "level-options";
      game.levels.forEach((level, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "level-option";
        button.disabled = index > game.unlockedLevel;
        button.setAttribute("aria-pressed", String(index === selectedLevelIndex));
        const number = document.createElement("strong");
        number.textContent = `CHANNEL 0${index + 1}`;
        const name = document.createElement("span");
        name.textContent = level.name;
        button.append(number, name);
        button.addEventListener("click", () => {
          selectedLevelIndex = index;
          playSound("click");
          setMenuView("levels");
        });
        list.append(button);
      });
      menuDetailPanel.append(list);
      const launch = document.createElement("button");
      launch.type = "button";
      launch.className = "panel-launch";
      launch.textContent = `Play ${game.levels[selectedLevelIndex].name.toLowerCase()}`;
      launch.addEventListener("click", beginSelectedLevel);
      menuDetailPanel.append(launch);
      return;
    }

    if (view === "howto") {
      appendPanelHeading("FIELD GUIDE", "How to play", "Restore every wheel, then pass through the floodgate.");
      const list = document.createElement("ul");
      list.className = "howto-list";
      const steps = [
        ["A / D  ← →", "Walk along the aqueduct and find each brass valve."],
        ["SPACE  ↑", "Jump across broken spans and climb the stone ledges."],
        ["E  /  USE", "Turn a nearby valve. The outlet opens when all wheels are set."],
        ["TOUCH", "Use the on-screen arrows, JUMP, and USE controls on mobile."]
      ];
      for (const [key, description] of steps) {
        const item = document.createElement("li");
        const kbd = document.createElement("kbd");
        const text = document.createElement("span");
        kbd.textContent = key;
        text.textContent = description;
        item.append(kbd, text);
        list.append(item);
      }
      menuDetailPanel.append(list);
      return;
    }

    if (view === "settings") {
      appendPanelHeading("PREFERENCES", "Settings", "Adjust the soundscape for your crossing.");
      const controls = document.createElement("div");
      controls.className = "settings-list";
      const soundRow = document.createElement("label");
      soundRow.className = "setting-row";
      const soundCopy = document.createElement("span");
      soundCopy.innerHTML = "Sound effects<small>Valves, jumps, and discoveries</small>";
      const soundCheckbox = document.createElement("input");
      soundCheckbox.type = "checkbox";
      soundCheckbox.checked = settings.soundEnabled;
      soundCheckbox.addEventListener("change", () => {
        settings.soundEnabled = soundCheckbox.checked;
        saveSettings();
        updateSoundControls();
        if (settings.soundEnabled) playSound("click");
      });
      soundRow.append(soundCopy, soundCheckbox);

      const volumeLabel = document.createElement("label");
      volumeLabel.className = "setting-row";
      volumeLabel.htmlFor = "sound-volume";
      volumeLabel.textContent = `Volume ${Math.round(settings.volume * 100)}%`;
      const volume = document.createElement("input");
      volume.id = "sound-volume";
      volume.className = "volume-control";
      volume.type = "range";
      volume.min = "0";
      volume.max = "1";
      volume.step = "0.05";
      volume.value = String(settings.volume);
      volume.addEventListener("input", () => {
        settings.volume = Number(volume.value);
        volumeLabel.textContent = `Volume ${Math.round(settings.volume * 100)}%`;
        saveSettings();
      });
      controls.append(soundRow, volumeLabel, volume);
      menuDetailPanel.append(controls);
      return;
    }

    appendPanelHeading("YOUR EXPEDITION", "The delta awaits", "A living waterway, four crossings, and a quiet current to follow.");
    const progress = document.createElement("p");
    progress.className = "journey-note";
    progress.textContent = `${game.unlockedLevel + 1} of ${game.levels.length} channels available`;
    menuDetailPanel.append(progress);
  }

  function appendPanelHeading(kicker, title, copy) {
    const eyebrow = document.createElement("p");
    eyebrow.className = "panel-kicker";
    eyebrow.textContent = kicker;
    const heading = document.createElement("h2");
    heading.className = "panel-title";
    heading.textContent = title;
    const paragraph = document.createElement("p");
    paragraph.className = "panel-copy";
    paragraph.textContent = copy;
    menuDetailPanel.append(eyebrow, heading, paragraph);
  }

  function beginSelectedLevel() {
    if (!game.loadLevel(selectedLevelIndex)) return;
    started = true;
    paused = false;
    runScore = 0;
    deathsAtLevelStart = game.deaths;
    mainMenu.hidden = true;
    overlay.hidden = true;
    syncHud();
    playSound("start");
  }

  function returnToMainMenu() {
    started = false;
    paused = false;
    selectedLevelIndex = game.levelIndex;
    overlay.hidden = true;
    mainMenu.hidden = false;
    resizeMenuCanvas();
    setMenuView("overview");
    updateScoreDisplay();
    updateSoundControls();
  }

  function recordLevelScore() {
    const falls = Math.max(0, game.deaths - deathsAtLevelStart);
    const earned = Math.max(100, 1000 + game.level.valves.length * 250 - falls * 150);
    runScore += earned;
    bestScore = Math.max(bestScore, runScore);
    game.unlockedLevel = Math.max(game.unlockedLevel, Math.min(game.levels.length - 1, game.levelIndex + 1));
    saveProgress();
    updateScoreDisplay();
  }

  function syncHud() {
    const level = game.level;
    levelName.textContent = level.name;
    levelNumber.textContent = String(game.levelIndex + 1).padStart(2, "0");
    valveCount.textContent = `${game.valves.filter(Boolean).length} / ${game.valves.length}`;
    objectiveText.textContent = game.gateOpen ? "The outlet is open" : level.detail;
    $("pause-button").setAttribute("aria-label", paused ? "Resume game" : "Pause game");
    $("pause-button").textContent = paused ? "▶" : "Ⅱ";
  }

  function readInput() {
    const left = keys.has("ArrowLeft") || keys.has("KeyA") || touchControls.has("left");
    const right = keys.has("ArrowRight") || keys.has("KeyD") || touchControls.has("right");
    const input = {
      left,
      right,
      jumpPressed: jumpQueued,
      interactPressed: useQueued
    };
    jumpQueued = false;
    useQueued = false;
    return input;
  }

  function frame(time) {
    const dt = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
    previousTime = time;
    animationTime += dt;
    if (started && !paused && overlay.hidden) {
      const events = game.update(dt, readInput());
      if (events.length) {
        syncHud();
        for (const event of events) {
          if (event.type === "fall") {
            contextText.textContent = "The current carried you back";
            lastContext = contextText.textContent;
            playSound("fall");
          } else if (event.type === "valve") {
            contextText.textContent = `${event.name} · flow restored`;
            lastContext = contextText.textContent;
            playSound("valve");
          } else if (event.type === "complete") {
            recordLevelScore();
            playSound("complete");
            showOverlay("complete");
          }
        }
      } else {
        updateContext();
      }
    }
    if (mainMenu.hidden) draw();
    else drawMenuBackground(time);
    window.requestAnimationFrame(frame);
  }

  function updateContext() {
    if (game.status !== "playing") return;
    const nearby = game.getNearbyValve();
    const message = nearby !== -1
      ? `E / USE · ${game.level.valves[nearby].name}`
      : game.gateOpen
        ? "The outlet is open — keep moving"
        : `${game.deaths ? `${game.deaths} return${game.deaths === 1 ? "" : "s"} · ` : ""}${game.level.subtitle}`;
    if (message !== lastContext) {
      contextText.textContent = message;
      lastContext = message;
    }
  }

  function drawMenuBackground(time) {
    const width = menuCanvas.width / menuPixelRatio;
    const height = menuCanvas.height / menuPixelRatio;
    if (!width || !height) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seconds = reducedMotion ? 0 : time / 1000;
    const unit = Math.max(.58, Math.min(width / 960, height / 540));
    menuCtx.setTransform(menuPixelRatio, 0, 0, menuPixelRatio, 0, 0);

    const sky = menuCtx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#203a3e");
    sky.addColorStop(.42, "#718d7e");
    sky.addColorStop(.74, "#c8ac77");
    sky.addColorStop(1, "#244e57");
    menuCtx.fillStyle = sky;
    menuCtx.fillRect(0, 0, width, height);

    const glow = menuCtx.createRadialGradient(width * .76, height * .2, 1, width * .76, height * .2, Math.max(width, height) * .28);
    glow.addColorStop(0, "rgba(255, 232, 173, .66)");
    glow.addColorStop(.18, "rgba(245, 215, 157, .2)");
    glow.addColorStop(1, "rgba(245, 215, 157, 0)");
    menuCtx.fillStyle = glow;
    menuCtx.fillRect(0, 0, width, height);
    menuCtx.fillStyle = "rgba(250, 229, 174, .74)";
    menuCtx.beginPath();
    menuCtx.arc(width * .76, height * .2, Math.max(20, width * .035), 0, Math.PI * 2);
    menuCtx.fill();

    menuCtx.fillStyle = "rgba(127, 158, 135, .65)";
    menuCtx.beginPath();
    menuCtx.moveTo(0, height * .52);
    menuCtx.lineTo(width * .13, height * .27);
    menuCtx.lineTo(width * .29, height * .51);
    menuCtx.lineTo(width * .46, height * .23);
    menuCtx.lineTo(width * .64, height * .52);
    menuCtx.lineTo(width * .83, height * .29);
    menuCtx.lineTo(width, height * .51);
    menuCtx.lineTo(width, height * .8);
    menuCtx.lineTo(0, height * .8);
    menuCtx.closePath();
    menuCtx.fill();
    menuCtx.fillStyle = "rgba(67, 110, 103, .58)";
    menuCtx.beginPath();
    menuCtx.moveTo(0, height * .61);
    menuCtx.lineTo(width * .2, height * .4);
    menuCtx.lineTo(width * .38, height * .62);
    menuCtx.lineTo(width * .58, height * .37);
    menuCtx.lineTo(width * .78, height * .62);
    menuCtx.lineTo(width, height * .42);
    menuCtx.lineTo(width, height * .9);
    menuCtx.lineTo(0, height * .9);
    menuCtx.closePath();
    menuCtx.fill();

    const bridgeY = height * .62;
    const beamHeight = Math.max(12, 17 * unit);
    const archCount = Math.max(4, Math.floor(width / 145));
    const section = width / archCount;
    menuCtx.fillStyle = "rgba(32, 54, 51, .42)";
    menuCtx.fillRect(0, bridgeY + beamHeight, width, height * .23);
    const masonry = menuCtx.createLinearGradient(0, bridgeY, 0, bridgeY + beamHeight);
    masonry.addColorStop(0, "#d0bd91");
    masonry.addColorStop(.42, "#aa9b76");
    masonry.addColorStop(1, "#777761");
    menuCtx.fillStyle = masonry;
    menuCtx.fillRect(0, bridgeY, width, beamHeight);
    menuCtx.fillStyle = "#dec99a";
    menuCtx.fillRect(0, bridgeY - 5 * unit, width, 5 * unit);
    menuCtx.fillStyle = "#719d91";
    menuCtx.fillRect(0, bridgeY - 1 * unit, width, 3 * unit);

    for (let arch = 0; arch <= archCount; arch++) {
      const pierX = arch * section;
      menuCtx.fillStyle = arch % 2 ? "#897f64" : "#aaa07b";
      menuCtx.fillRect(pierX, bridgeY + beamHeight, Math.max(10, 15 * unit), height * .2);
      menuCtx.fillStyle = "rgba(223, 204, 160, .48)";
      menuCtx.fillRect(pierX + 2 * unit, bridgeY + beamHeight + 3 * unit, 2 * unit, height * .16);
    }

    for (let arch = 0; arch < archCount; arch++) {
      const left = arch * section + section * .12;
      const right = (arch + 1) * section - section * .12;
      const center = (left + right) / 2;
      const bottom = bridgeY + height * .19;
      menuCtx.fillStyle = "rgba(42, 75, 74, .6)";
      menuCtx.beginPath();
      menuCtx.moveTo(left, bottom);
      menuCtx.lineTo(left, bridgeY + beamHeight + 4 * unit);
      menuCtx.quadraticCurveTo(center, bridgeY - 2 * unit, right, bridgeY + beamHeight + 4 * unit);
      menuCtx.lineTo(right, bottom);
      menuCtx.closePath();
      menuCtx.fill();
      menuCtx.strokeStyle = "rgba(231, 211, 166, .4)";
      menuCtx.lineWidth = 2 * unit;
      menuCtx.beginPath();
      menuCtx.moveTo(left + 3 * unit, bridgeY + beamHeight + 7 * unit);
      menuCtx.quadraticCurveTo(center, bridgeY + 1 * unit, right - 3 * unit, bridgeY + beamHeight + 7 * unit);
      menuCtx.stroke();
    }

    for (let channel = 0; channel < 3; channel++) {
      const y = height * (.7 + channel * .055);
      const sway = height * (channel % 2 ? -.065 : .065);
      menuCtx.beginPath();
      menuCtx.moveTo(-20, y + sway * .25);
      menuCtx.bezierCurveTo(width * .2, y - sway, width * .32, y + sway, width * .5, y);
      menuCtx.bezierCurveTo(width * .68, y - sway, width * .8, y + sway, width + 20, y - sway * .15);
      menuCtx.lineCap = "round";
      menuCtx.strokeStyle = "rgba(39, 68, 66, .35)";
      menuCtx.lineWidth = 23 * unit;
      menuCtx.stroke();
      menuCtx.strokeStyle = channel % 2 ? "rgba(56, 144, 151, .78)" : "rgba(74, 168, 158, .78)";
      menuCtx.lineWidth = 14 * unit;
      menuCtx.stroke();
      menuCtx.strokeStyle = "rgba(204, 244, 215, .72)";
      menuCtx.lineWidth = 2 * unit;
      menuCtx.setLineDash([12 * unit, 30 * unit]);
      menuCtx.lineDashOffset = -seconds * (28 + channel * 5);
      menuCtx.stroke();
      menuCtx.setLineDash([]);
    }

    for (let mote = 0; mote < 28; mote++) {
      const drift = (seconds * (5 + mote % 5) + mote * 83) % (width + 20);
      const x = drift - 10;
      const y = height * (.23 + (mote % 9) * .045) + Math.sin(seconds * .7 + mote) * 7;
      const radius = (mote % 3 === 0 ? 2 : 1) * unit;
      menuCtx.fillStyle = `rgba(243, 231, 190, ${.16 + (mote % 4) * .055})`;
      menuCtx.beginPath();
      menuCtx.arc(x, y, radius, 0, Math.PI * 2);
      menuCtx.fill();
    }

    for (let plant = 0; plant < 26; plant++) {
      const x = plant * (width / 25);
      const base = height * .94;
      const sway = Math.sin(seconds * 1.25 + plant * .8) * 7 * unit;
      menuCtx.strokeStyle = plant % 2 ? "rgba(71, 106, 77, .68)" : "rgba(116, 128, 79, .7)";
      menuCtx.lineWidth = 2 * unit;
      for (let blade = 0; blade < 3; blade++) {
        menuCtx.beginPath();
        menuCtx.moveTo(x + blade * 4 * unit, base);
        menuCtx.quadraticCurveTo(x + sway, base - 20 * unit, x + sway + blade * 2 * unit, base - (34 + blade * 8) * unit);
        menuCtx.stroke();
      }
    }
  }

  function draw() {
    ctx.setTransform(canvas.width / window.AQUEDUCT_WORLD.width, 0, 0, canvas.height / window.AQUEDUCT_WORLD.height, 0, 0);
    drawBackdrop();
    drawIllustratedScene();
    drawWater();
    drawPlatforms();
    drawGate();
    drawValves();
    drawExit();
    drawPlayer();
    drawForeground();
  }

  function drawBackdrop() {
    const sky = ctx.createLinearGradient(0, 0, 0, 500);
    sky.addColorStop(0, "#c8d6c6");
    sky.addColorStop(0.55, "#e1d8b8");
    sky.addColorStop(1, "#c79d70");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 960, 540);

    ctx.fillStyle = "rgba(248, 238, 195, .62)";
    ctx.beginPath();
    ctx.arc(770, 108, 45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#a9b5a0";
    ctx.beginPath();
    ctx.moveTo(0, 290); ctx.lineTo(115, 176); ctx.lineTo(205, 275); ctx.lineTo(318, 155);
    ctx.lineTo(444, 283); ctx.lineTo(580, 188); ctx.lineTo(696, 285); ctx.lineTo(820, 165);
    ctx.lineTo(960, 295); ctx.lineTo(960, 386); ctx.lineTo(0, 386); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#879b8a";
    ctx.beginPath();
    ctx.moveTo(0, 334); ctx.lineTo(138, 243); ctx.lineTo(258, 334); ctx.lineTo(390, 230);
    ctx.lineTo(532, 345); ctx.lineTo(672, 244); ctx.lineTo(818, 345); ctx.lineTo(960, 248);
    ctx.lineTo(960, 405); ctx.lineTo(0, 405); ctx.closePath(); ctx.fill();

    ctx.fillStyle = "rgba(246, 232, 193, .18)";
    for (let i = 0; i < 8; i++) {
      const x = 70 + i * 128;
      ctx.fillRect(x, 314 + (i % 3) * 13, 36, 2);
    }
  }

  function drawIllustratedScene() {
    const scene = game.level.scene;
    for (const span of scene.aqueducts) drawAqueduct(span);
    drawBraidedWaterways(scene.braidCount);
    for (const gate of scene.floodgates) drawBackgroundFloodgate(gate);
    for (const board of scene.abacuses) drawAbacus(board);
    for (const ledger of scene.ledgers) drawLedger(ledger);
    drawFarBankReeds();
  }

  function drawAqueduct(span) {
    const { x, y, width, arches } = span;
    const section = width / arches;
    ctx.save();

    ctx.fillStyle = "rgba(39, 62, 57, .22)";
    ctx.fillRect(x - 3, y + 11, width + 7, 86);

    const stone = ctx.createLinearGradient(0, y - 10, 0, y + 17);
    stone.addColorStop(0, "#c8b78f");
    stone.addColorStop(.38, "#a99c79");
    stone.addColorStop(1, "#777961");
    ctx.fillStyle = stone;
    ctx.fillRect(x, y - 9, width, 27);
    ctx.fillStyle = "#d8c8a0";
    ctx.fillRect(x - 2, y - 12, width + 4, 5);
    ctx.fillStyle = "rgba(64, 77, 65, .35)";
    ctx.fillRect(x, y + 14, width, 4);

    for (let index = 0; index <= arches; index++) {
      const pierX = x + index * section - (index === arches ? 12 : 0);
      ctx.fillStyle = index % 2 ? "#8d896d" : "#979174";
      ctx.fillRect(pierX, y + 16, 13, 70);
      ctx.fillStyle = "rgba(228, 211, 170, .42)";
      ctx.fillRect(pierX + 2, y + 18, 2, 64);
      ctx.fillStyle = "rgba(60, 74, 63, .22)";
      ctx.fillRect(pierX + 10, y + 19, 2, 64);
    }

    for (let index = 0; index < arches; index++) {
      const left = x + index * section + 13;
      const right = x + (index + 1) * section - 12;
      const center = (left + right) / 2;
      ctx.fillStyle = "rgba(67, 91, 82, .46)";
      ctx.beginPath();
      ctx.moveTo(left, y + 83);
      ctx.lineTo(left, y + 54);
      ctx.quadraticCurveTo(center, y + 14, right, y + 54);
      ctx.lineTo(right, y + 83);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(220, 204, 165, .36)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left + 2, y + 55);
      ctx.quadraticCurveTo(center, y + 20, right - 2, y + 55);
      ctx.stroke();
    }

    ctx.fillStyle = "#668d84";
    ctx.fillRect(x + 5, y - 6, width - 10, 3);
    ctx.strokeStyle = "rgba(204, 237, 199, .72)";
    ctx.lineWidth = 1.3;
    ctx.setLineDash([12, 24]);
    ctx.lineDashOffset = -animationTime * 22;
    ctx.beginPath();
    ctx.moveTo(x + 8, y - 4.5);
    ctx.lineTo(x + width - 8, y - 4.5);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "rgba(235, 219, 180, .31)";
    ctx.lineWidth = 1;
    for (let index = 1; index < arches; index++) {
      const joint = x + index * section;
      ctx.beginPath();
      ctx.moveTo(joint, y - 8);
      ctx.lineTo(joint, y + 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBraidedWaterways(count) {
    const colors = ["#54a9a2", "#468f91", "#63b4a8", "#3c8490"];
    for (let index = 0; index < count; index++) {
      const centerY = 268 + index * 25;
      const weave = index % 2 === 0 ? 31 : -31;
      const path = new Path2D();
      path.moveTo(-26, centerY + weave * .38);
      path.bezierCurveTo(168, centerY - weave, 314, centerY + weave, 475, centerY);
      path.bezierCurveTo(631, centerY - weave, 776, centerY + weave, 986, centerY - weave * .24);

      ctx.save();
      ctx.globalAlpha = .47;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(54, 72, 63, .62)";
      ctx.lineWidth = 27;
      ctx.stroke(path);
      ctx.strokeStyle = "#b5a981";
      ctx.lineWidth = 21;
      ctx.stroke(path);
      ctx.strokeStyle = colors[index % colors.length];
      ctx.lineWidth = 14;
      ctx.stroke(path);
      ctx.strokeStyle = "rgba(192, 239, 213, .86)";
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 28]);
      ctx.lineDashOffset = -animationTime * (26 + index * 4);
      ctx.stroke(path);
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function drawAbacus(board) {
    const { x, y, seed } = board;
    const width = 128;
    const height = 112;
    const beadColors = ["#e47a5f", "#e7b45f", "#91bd82", "#57aaa6", "#9d83ba"];
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = "rgba(32, 45, 37, .3)";
    ctx.beginPath();
    ctx.roundRect(4, 5, width, height, 7);
    ctx.fill();

    const wood = ctx.createLinearGradient(0, 0, width, height);
    wood.addColorStop(0, "#80543b");
    wood.addColorStop(.48, "#593a2c");
    wood.addColorStop(1, "#392b25");
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 6);
    ctx.fill();
    ctx.strokeStyle = "#c19a60";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#302a24";
    ctx.beginPath();
    ctx.roundRect(8, 24, width - 16, 78, 3);
    ctx.fill();
    ctx.fillStyle = "#d2b37a";
    ctx.fillRect(10, 19, width - 20, 2);
    ctx.fillStyle = "#e6ce9a";
    ctx.font = "600 7px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`TALLY  /  ${String(seed).padStart(2, "0")}`, 11, 14);

    for (let row = 0; row < 5; row++) {
      const rowY = 34 + row * 13;
      const value = (seed * 7 + row * 13) % 100;
      ctx.fillStyle = "rgba(15, 19, 17, .75)";
      ctx.font = "6px ui-monospace, monospace";
      ctx.fillText(String(value).padStart(2, "0"), 11, rowY + 2);
      ctx.strokeStyle = "#b89560";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32, rowY);
      ctx.lineTo(116, rowY);
      ctx.stroke();
      for (let bead = 0; bead < 4; bead++) {
        const beadX = 44 + bead * 17 + ((seed + row) % 2) * 2;
        const color = beadColors[(row + bead + seed) % beadColors.length];
        const gradient = ctx.createRadialGradient(beadX - 1.5, rowY - 2, 1, beadX, rowY, 6);
        gradient.addColorStop(0, "#fff0c8");
        gradient.addColorStop(.22, color);
        gradient.addColorStop(1, "#634b38");
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(beadX, rowY, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(247, 226, 179, .6)";
        ctx.lineWidth = .7;
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#c8a56d";
    ctx.fillRect(4, 4, 5, 5);
    ctx.fillRect(width - 9, 4, 5, 5);
    ctx.fillRect(4, height - 9, 5, 5);
    ctx.fillRect(width - 9, height - 9, 5, 5);
    ctx.restore();
  }

  function drawLedger(ledger) {
    const { x, y, title, mark } = ledger;
    const width = 132;
    const height = 82;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(33, 42, 34, .27)";
    ctx.beginPath();
    ctx.roundRect(4, 5, width, height, 4);
    ctx.fill();
    ctx.fillStyle = "#624333";
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 4);
    ctx.fill();
    ctx.fillStyle = "#e2d1a7";
    ctx.fillRect(5, 5, width - 10, height - 10);
    ctx.strokeStyle = "#b18c59";
    ctx.lineWidth = 1;
    ctx.strokeRect(8, 8, width - 16, height - 16);

    ctx.fillStyle = "#554435";
    ctx.font = "600 7px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillText(title, 12, 18);
    ctx.textAlign = "right";
    ctx.fillStyle = "#8b7550";
    ctx.font = "6px ui-monospace, monospace";
    ctx.fillText(mark, width - 12, 18);

    ctx.strokeStyle = "rgba(101, 82, 54, .38)";
    ctx.lineWidth = 1;
    for (let row = 0; row < 4; row++) {
      const rowY = 28 + row * 11;
      ctx.beginPath();
      ctx.moveTo(12, rowY + 4);
      ctx.lineTo(width - 12, rowY + 4);
      ctx.stroke();
      ctx.fillStyle = row === 0 ? "#a75845" : "#665b47";
      ctx.font = "7px Georgia, serif";
      ctx.textAlign = "left";
      ctx.fillText(["I", "II", "III", "IV"][(row + Number(mark.slice(0, 2))) % 4], 13, rowY);
      ctx.textAlign = "right";
      ctx.fillText(String((row * 17 + Number(mark.slice(0, 2)) * 3) % 60).padStart(2, "0"), width - 13, rowY);
    }
    ctx.fillStyle = "#a85d45";
    ctx.beginPath();
    ctx.arc(width - 13, height - 13, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWheel(x, y, radius, rotation = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.strokeStyle = "#573e2b";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#d0a563";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let spoke = 0; spoke < 8; spoke++) {
      const angle = spoke * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * 3, Math.sin(angle) * 3);
      ctx.lineTo(Math.cos(angle) * (radius - 2), Math.sin(angle) * (radius - 2));
      ctx.stroke();
    }
    ctx.fillStyle = "#e0bc79";
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBackgroundFloodgate(gate) {
    const { x, y, scale } = gate;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = "rgba(41, 58, 52, .45)";
    ctx.fillRect(0, 8, 52, 83);
    ctx.fillStyle = "#a99a74";
    ctx.fillRect(0, 3, 8, 90);
    ctx.fillRect(44, 3, 8, 90);
    ctx.fillStyle = "#68513a";
    ctx.fillRect(8, 18, 36, 67);
    ctx.fillStyle = "#4c3a2c";
    for (let plank = 0; plank < 5; plank++) {
      const plankX = 10 + plank * 7;
      ctx.fillRect(plankX, 20, 5, 63);
      ctx.fillStyle = "rgba(225, 190, 129, .42)";
      ctx.fillRect(plankX + 1, 23, 1, 56);
      ctx.fillStyle = "#4c3a2c";
    }
    ctx.fillStyle = "#7bb7ae";
    ctx.fillRect(8, 82, 36, 7);
    ctx.strokeStyle = "rgba(194, 242, 219, .78)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 9]);
    ctx.lineDashOffset = -animationTime * 14;
    ctx.beginPath();
    ctx.moveTo(8, 85);
    ctx.lineTo(44, 85);
    ctx.stroke();
    ctx.setLineDash([]);
    drawWheel(49, 18, 9, animationTime * .15);
    ctx.restore();
  }

  function drawFarBankReeds() {
    for (let clump = 0; clump < 17; clump++) {
      const x = (clump * 83 + 20) % 960;
      const baseY = 399 + (clump % 3) * 5;
      const sway = Math.sin(animationTime * 1.4 + clump) * 3;
      ctx.strokeStyle = clump % 2 ? "rgba(72, 101, 74, .55)" : "rgba(108, 121, 76, .58)";
      ctx.lineWidth = 2;
      for (let stem = 0; stem < 3; stem++) {
        const stemX = x + stem * 5;
        const tipY = baseY - 15 - ((stem + clump) % 3) * 5;
        ctx.beginPath();
        ctx.moveTo(stemX, baseY);
        ctx.quadraticCurveTo(stemX + sway, tipY + 10, stemX + sway * 1.5, tipY);
        ctx.stroke();
        ctx.fillStyle = "rgba(126, 111, 71, .72)";
        ctx.beginPath();
        ctx.ellipse(stemX + sway * 1.5, tipY, 1.6, 4, -.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawWater() {
    const top = window.AQUEDUCT_WORLD.groundY;
    const waterGradient = ctx.createLinearGradient(0, top, 0, 540);
    waterGradient.addColorStop(0, "#72b7a8");
    waterGradient.addColorStop(0.18, "#378e9a");
    waterGradient.addColorStop(0.58, "#286d81");
    waterGradient.addColorStop(1, "#1c4d63");
    ctx.fillStyle = waterGradient;
    ctx.fillRect(0, top, 960, 72);
    for (let i = 0; i < 9; i++) {
      const y = top + 8 + (i % 6) * 11;
      const x = (animationTime * (24 + i * 4) + i * 137) % 1080 - 100;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(224, 248, 216, .48)" : "rgba(150, 218, 204, .32)";
      ctx.lineWidth = i % 3 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 18, y - 2, x + 44, y);
      ctx.stroke();
      if (i % 3 === 0) {
        ctx.fillStyle = "rgba(231, 248, 218, .24)";
        ctx.beginPath();
        ctx.ellipse(x + 56, y + 4, 8, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const pool of game.level.water) {
      ctx.fillStyle = "rgba(49, 137, 143, .58)";
      ctx.fillRect(pool.x, top - 4, pool.width, 22);
      ctx.strokeStyle = "rgba(192, 239, 213, .78)";
      ctx.beginPath(); ctx.moveTo(pool.x + 5, top + 2); ctx.lineTo(pool.x + pool.width - 6, top + 2); ctx.stroke();
    }
  }

  function drawPlatforms() {
    for (const platform of game.level.platforms) {
      if (platform.kind === "ground") {
        const stone = ctx.createLinearGradient(0, platform.y, 0, platform.y + platform.height);
        stone.addColorStop(0, "#9d8e6e");
        stone.addColorStop(.2, "#7b735b");
        stone.addColorStop(1, "#565648");
        ctx.fillStyle = stone;
        ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
        const cap = ctx.createLinearGradient(0, platform.y, 0, platform.y + 9);
        cap.addColorStop(0, "#d0b782");
        cap.addColorStop(1, "#a58e63");
        ctx.fillStyle = cap;
        ctx.fillRect(platform.x, platform.y, platform.width, 9);
        ctx.strokeStyle = "rgba(52, 54, 45, .29)";
        ctx.lineWidth = 1;
        for (let row = 0; row < 3; row++) {
          const rowY = platform.y + 27 + row * 20;
          ctx.beginPath();
          ctx.moveTo(platform.x, rowY);
          ctx.lineTo(platform.x + platform.width, rowY);
          ctx.stroke();
          const offset = row % 2 ? 20 : 0;
          for (let x = platform.x + offset; x < platform.x + platform.width; x += 44) {
            ctx.beginPath();
            ctx.moveTo(x, rowY - 19);
            ctx.lineTo(x, rowY);
            ctx.stroke();
          }
        }
        ctx.fillStyle = "rgba(232, 210, 161, .28)";
        for (let x = platform.x + 12; x < platform.x + platform.width; x += 71) {
          ctx.fillRect(x, platform.y + 14 + (x % 3), 9, 1);
        }
      } else {
        const stone = ctx.createLinearGradient(0, platform.y, 0, platform.y + platform.height);
        stone.addColorStop(0, "#c2ad7c");
        stone.addColorStop(.38, "#918365");
        stone.addColorStop(1, "#665d4c");
        ctx.fillStyle = stone;
        ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
        ctx.fillStyle = "#d5c18e";
        ctx.fillRect(platform.x, platform.y, platform.width, 5);
        ctx.strokeStyle = "rgba(54, 51, 42, .3)";
        ctx.beginPath();
        ctx.moveTo(platform.x + 2, platform.y + 12);
        ctx.lineTo(platform.x + platform.width - 2, platform.y + 12);
        ctx.stroke();
        for (let x = platform.x + 30; x < platform.x + platform.width; x += 52) {
          ctx.beginPath();
          ctx.moveTo(x, platform.y + 5);
          ctx.lineTo(x, platform.y + 17);
          ctx.stroke();
        }
      }
    }
  }

  function drawGate() {
    const x = game.level.gateX;
    const opening = ctx.createLinearGradient(x, 382, x + 26, 464);
    opening.addColorStop(0, "rgba(53, 121, 127, .75)");
    opening.addColorStop(1, "rgba(28, 75, 96, .9)");
    ctx.fillStyle = opening;
    ctx.fillRect(x, 389, 26, 78);

    ctx.fillStyle = "rgba(35, 48, 43, .28)";
    ctx.fillRect(x - 13, 375, 53, 94);
    const stone = ctx.createLinearGradient(x - 10, 0, x + 39, 0);
    stone.addColorStop(0, "#6f715d");
    stone.addColorStop(.28, "#c3ae7e");
    stone.addColorStop(.7, "#998863");
    stone.addColorStop(1, "#5e604f");
    ctx.fillStyle = stone;
    ctx.fillRect(x - 10, 381, 9, 88);
    ctx.fillRect(x + 27, 381, 9, 88);
    ctx.fillRect(x - 15, 375, 51, 9);
    ctx.fillStyle = "#d1bd8c";
    ctx.fillRect(x - 17, 374, 55, 4);
    ctx.strokeStyle = "rgba(65, 60, 46, .42)";
    for (let row = 0; row < 4; row++) {
      const y = 391 + row * 19;
      ctx.beginPath();
      ctx.moveTo(x - 9, y);
      ctx.lineTo(x - 2, y);
      ctx.moveTo(x + 28, y);
      ctx.lineTo(x + 35, y);
      ctx.stroke();
    }

    if (game.gateOpen) {
      ctx.fillStyle = "#61432d";
      for (let plank = 0; plank < 5; plank++) {
        const px = x + 1 + plank * 5;
        ctx.fillRect(px, 360 + (plank % 2) * 3, 4, 18);
        ctx.fillStyle = "rgba(224, 186, 121, .5)";
        ctx.fillRect(px + 1, 362, 1, 12);
        ctx.fillStyle = "#61432d";
      }
      ctx.strokeStyle = "rgba(201, 244, 215, .72)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 9]);
      ctx.lineDashOffset = -animationTime * 30;
      ctx.beginPath();
      ctx.moveTo(x + 4, 438);
      ctx.lineTo(x + 23, 438);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = "#5d402c";
      for (let plank = 0; plank < 5; plank++) {
        const px = x + 1 + plank * 5;
        ctx.fillRect(px, 390, 4, 75);
        ctx.fillStyle = "rgba(225, 190, 129, .5)";
        ctx.fillRect(px + 1, 394, 1, 66);
        ctx.fillStyle = "#5d402c";
      }
      ctx.fillStyle = "#8b704b";
      for (let bar = 0; bar < 3; bar++) {
        const py = 401 + bar * 25;
        ctx.fillRect(x, py, 26, 4);
        ctx.fillStyle = "#d1ad6f";
        ctx.fillRect(x + 2, py, 22, 1);
        ctx.fillStyle = "#8b704b";
      }
    }
    drawWheel(x - 5, 409, 10, game.gateOpen ? animationTime * .55 : 0);
  }

  function drawValves() {
    game.level.valves.forEach((valve, index) => {
      const active = game.valves[index];
      const bob = Math.sin(animationTime * 2 + index) * 1.5;
      ctx.save();
      ctx.translate(valve.x, valve.y + bob);
      if (!active && game.getNearbyValve() === index) {
        ctx.fillStyle = "rgba(248, 227, 159, .18)";
        ctx.beginPath(); ctx.arc(0, -8, 24, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = active ? "#d4d69f" : "#79633e";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -20); ctx.stroke();
      ctx.strokeStyle = active ? "#dce7b0" : "#d5ad62";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -27, 11, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-8, -27); ctx.lineTo(8, -27);
      ctx.moveTo(0, -35); ctx.lineTo(0, -19);
      ctx.moveTo(-6, -33); ctx.lineTo(6, -21);
      ctx.moveTo(6, -33); ctx.lineTo(-6, -21);
      ctx.stroke();
      ctx.fillStyle = active ? "#e4e6ad" : "#d6ad66";
      ctx.beginPath(); ctx.arc(0, -27, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }

  function drawExit() {
    const x = game.level.exitX;
    ctx.fillStyle = game.gateOpen ? "rgba(236, 227, 177, .38)" : "rgba(42, 54, 51, .38)";
    ctx.beginPath();
    ctx.moveTo(x - 22, 468); ctx.lineTo(x - 22, 423);
    ctx.quadraticCurveTo(x - 22, 398, x, 398);
    ctx.quadraticCurveTo(x + 22, 398, x + 22, 423);
    ctx.lineTo(x + 22, 468); ctx.fill();
    ctx.fillStyle = game.gateOpen ? "#f0dfa0" : "#938a6f";
    ctx.font = "600 9px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(game.level.exitLabel, x, 390);
    if (game.gateOpen) {
      ctx.fillStyle = `rgba(246, 222, 151, ${.28 + Math.sin(animationTime * 3) * .1})`;
      ctx.beginPath(); ctx.arc(x, 435, 18, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawPlayer() {
    const p = game.player;
    const w = 30;
    const h = 42;
    const stride = p.grounded ? Math.sin(animationTime * 14) * Math.min(3, Math.abs(p.vx) / 55) : 0;
    const direction = p.vx < -3 ? -1 : 1;
    ctx.save();
    ctx.translate(p.x + w / 2, p.y);
    ctx.scale(direction, 1);
    ctx.fillStyle = "rgba(25, 45, 44, .25)";
    ctx.beginPath(); ctx.ellipse(0, h + 2, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#263b3b";
    ctx.fillRect(-8, 26 + stride, 6, 12);
    ctx.fillRect(3, 26 - stride, 6, 12);
    ctx.fillStyle = "#d3b77e";
    ctx.fillRect(-10, 37 + stride, 10, 4);
    ctx.fillRect(1, 37 - stride, 10, 4);
    ctx.fillStyle = "#e0bc79";
    ctx.beginPath(); ctx.roundRect(-11, 9, 22, 22, 6); ctx.fill();
    ctx.fillStyle = "#477a71";
    ctx.beginPath(); ctx.moveTo(-10, 12); ctx.lineTo(11, 15); ctx.lineTo(8, 24); ctx.lineTo(-8, 21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ead09a";
    ctx.beginPath(); ctx.arc(0, 7, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#536957";
    ctx.beginPath(); ctx.ellipse(0, 4, 11, 5, -.08, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#344647";
    ctx.fillRect(3, 7, 2, 2);
    ctx.restore();
  }

  function drawForeground() {
    ctx.fillStyle = "rgba(44, 64, 51, .4)";
    for (let i = 0; i < 12; i++) {
      const x = (i * 97 + 24) % 960;
      if (game.level.platforms.some((p) => x >= p.x && x <= p.x + p.width && p.y === 468)) continue;
      const sway = Math.sin(animationTime * 2 + i) * 4;
      ctx.beginPath();
      ctx.moveTo(x, 468); ctx.quadraticCurveTo(x + sway, 452 - (i % 3) * 5, x + sway * 1.3, 438 - (i % 3) * 5);
      ctx.lineTo(x + 3, 468); ctx.fill();
    }
  }

  function togglePause() {
    if (!started || game.status !== "playing") return;
    paused = !paused;
    if (paused) showOverlay("paused");
    else overlay.hidden = true;
    syncHud();
    playSound("click");
  }

  window.addEventListener("keydown", (event) => {
    const code = event.code;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(code)) event.preventDefault();
    if (code === "Escape" || code === "KeyP") {
      togglePause();
      return;
    }
    if (code === "KeyR" && started) {
      game.restart();
      syncHud();
    }
    if (started && game.status === "playing" && !keys.has(code)) {
      if (["Space", "ArrowUp", "KeyW"].includes(code)) {
        jumpQueued = true;
        playSound("jump");
      }
      if (code === "KeyE") useQueued = true;
    }
    keys.add(code);
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => {
    keys.clear();
    touchControls.clear();
  });

  document.querySelectorAll("[data-control]").forEach((button) => {
    const control = button.dataset.control;
    const release = (event) => {
      event.preventDefault();
      touchControls.delete(control);
      button.classList.remove("pressed");
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      touchControls.add(control);
      if (started && game.status === "playing") {
        if (control === "jump") {
          jumpQueued = true;
          playSound("jump");
        }
        if (control === "use") useQueued = true;
      }
      button.classList.add("pressed");
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });

  $("restart-button").addEventListener("click", () => {
    game.restart();
    started = true;
    paused = false;
    deathsAtLevelStart = game.deaths;
    overlay.hidden = true;
    syncHud();
    playSound("click");
  });
  $("pause-button").addEventListener("click", togglePause);
  $("return-menu-button").addEventListener("click", returnToMainMenu);
  $("play-button").addEventListener("click", () => {
    playSound("click");
    beginSelectedLevel();
  });
  $("levels-button").addEventListener("click", () => {
    playSound("click");
    setMenuView("levels");
  });
  $("how-to-button").addEventListener("click", () => {
    playSound("click");
    setMenuView("howto");
  });
  $("settings-button").addEventListener("click", () => {
    playSound("click");
    setMenuView("settings");
  });
  $("menu-sound-button").addEventListener("click", () => {
    settings.soundEnabled = !settings.soundEnabled;
    saveSettings();
    updateSoundControls();
    if (settings.soundEnabled) playSound("click");
  });

  const observer = new ResizeObserver(resizeCanvas);
  observer.observe(canvas);
  const menuObserver = new ResizeObserver(resizeMenuCanvas);
  menuObserver.observe(mainMenu);
  window.addEventListener("resize", resizeMenuCanvas);
  resizeCanvas();
  syncHud();
  updateScoreDisplay();
  updateSoundControls();
  setMenuView("overview");
  window.requestAnimationFrame(frame);
})();
