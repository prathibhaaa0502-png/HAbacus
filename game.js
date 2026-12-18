(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const menuCanvas = $("menu-canvas");
  const menuCtx = menuCanvas.getContext("2d", { alpha: false });
  const mainMenu = $("main-menu");
  const overlay = document.getElementById("screen-overlay");
  const game = new window.AqueductGame(window.AQUEDUCT_LEVELS, window.AQUEDUCT_WORLD);
  const puzzle = new window.ConfluencePuzzle(window.AQUEDUCT_LEVELS);
  const gameCard = document.querySelector(".game-card");
  const abacusPlayArea = $("abacus-play-area");
  const confluenceBoard = $("confluence-board");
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
  let activeMode = "puzzle";
  const beadMoveAnimations = new Set();
  let queuedPuzzleOutcome = null;
  let celebrationStartedAt = null;
  let dragPointer = null;
  let suppressNextBoardClick = false;
  let suppressClickTimer = 0;
  let deathsAtLevelStart = 0;
  let runScore = 0;
  let tutorialOpen = false;
  let tutorialSteps = [];
  let tutorialStepIndex = 0;
  let tutorialDemoRoute = null;
  let tutorialDemoAnimation = null;
  let audioContext = null;
  let effectsBus = null;
  let musicBus = null;
  let ambienceSource = null;
  let ambienceNodes = [];
  let musicVoices = [];
  let musicTimer = 0;
  let musicChordIndex = 0;
  let storageWarningShown = false;
  const settings = {
    musicEnabled: true,
    effectsEnabled: true,
    muted: false,
    musicVolume: 0.24,
    effectsVolume: 0.45
  };
  const bestScoreKey = "braided-delta-best-score";
  const unlockedLevelKey = "braided-delta-unlocked-level";
  const progressKey = "braided-delta-progress";
  const settingsKey = "braided-delta-settings";
  const tutorialSeenKey = "braided-delta-tutorial-seen";
  const savedProgress = readSavedProgress();
  let bestScore = savedProgress.bestScore;
  let levelBestScores = { ...savedProgress.bestScores };
  let levelBestStars = { ...savedProgress.bestStars };
  const completedLevels = new Set(savedProgress.completedLevels);
  const achievements = new Set(savedProgress.achievements);
  let lastPuzzleResult = null;
  game.unlockedLevel = Math.max(game.unlockedLevel, savedProgress.unlockedLevel);
  puzzle.unlockedLevel = game.unlockedLevel;
  Object.assign(settings, savedProgress.settings);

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
  const overlayMenuButton = $("overlay-menu-button");
  const menuDetailPanel = $("menu-detail-panel");
  const tutorialPanel = $("tutorial-panel");
  const tutorialTitle = $("tutorial-title");
  const tutorialDescription = $("tutorial-description");
  const tutorialStepCount = $("tutorial-step-count");
  const tutorialExample = $("tutorial-example");
  const tutorialNextButton = $("tutorial-next");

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
    overlayMenuButton.hidden = true;
    $("overlay-results").hidden = true;
    if (kind === "paused") {
      overlayEyebrow.textContent = "TAKE A BREATH";
      overlayTitle.innerHTML = activeMode === "puzzle" ? "The ledger<br><em>can wait.</em>" : "The current<br><em>can wait.</em>";
      overlayCopy.textContent = activeMode === "puzzle" ? "Your bead positions and water clock are safe." : "Your place in the crossing is safe.";
      overlayButton.innerHTML = activeMode === "puzzle" ? 'Resume the ledger <span aria-hidden="true">↗</span>' : 'Resume crossing <span aria-hidden="true">↗</span>';
      overlayButton.onclick = () => {
        paused = false;
        overlay.hidden = true;
        syncHud();
        playSound("click");
      };
      overlayHint.hidden = true;
    } else if (kind === "failed") {
      overlayEyebrow.textContent = "THE TIDE HAS TURNED";
      overlayTitle.innerHTML = "The sums<br><em>remain.</em>";
      overlayCopy.textContent = puzzle.status === "failed" && puzzle.timeRemaining <= 0
        ? "The water clock ran out before every column could be balanced."
        : "The move allowance is spent. Reset the ledger and try another route.";
      overlayButton.innerHTML = 'Retry this ledger <span aria-hidden="true">↻</span>';
      overlayButton.onclick = () => {
        puzzle.restart();
        paused = false;
        overlay.hidden = true;
        syncHud();
        renderPuzzleBoard();
        playSound("click");
      };
      overlayMenuButton.hidden = false;
      overlayMenuButton.onclick = returnToMainMenu;
      overlayHint.hidden = true;
    } else {
      overlayEyebrow.textContent = "WATER, RETURNED";
      const activeLevel = activeMode === "puzzle" ? puzzle.levelIndex : game.levelIndex;
      const hasNextLevel = activeLevel < game.levels.length - 1;
      overlayTitle.innerHTML = activeMode === "puzzle" ? "The ledger<br><em>is balanced.</em>" : "The braid<br><em>holds.</em>";
      if (activeMode === "puzzle") {
        renderPuzzleResults();
        $("overlay-results").hidden = false;
        overlayCopy.textContent = "Your score, efficiency, and star achievement are recorded below.";
      } else {
        overlayCopy.textContent = hasNextLevel
          ? `The channels are flowing again. You earned ${runScore.toLocaleString()} points.`
          : `Every channel has found its way home. Final score: ${runScore.toLocaleString()} points.`;
      }
      overlayButton.innerHTML = hasNextLevel
        ? (activeMode === "puzzle" ? 'Open the next ledger <span aria-hidden="true">↗</span>' : 'Continue upriver <span aria-hidden="true">↗</span>')
        : 'Return to the delta <span aria-hidden="true">↻</span>';
      overlayButton.onclick = () => {
        if (hasNextLevel) {
          selectedLevelIndex = activeLevel + 1;
          if (activeMode === "puzzle") {
              game.loadLevel(selectedLevelIndex);
            puzzle.loadLevel(selectedLevelIndex, game.unlockedLevel);
              renderPuzzleBoard();
          } else {
            game.loadLevel(selectedLevelIndex);
            deathsAtLevelStart = game.deaths;
          }
          started = true;
          paused = false;
          overlay.hidden = true;
          syncHud();
          if (activeMode === "puzzle" && !hasSeenTutorial(selectedLevelIndex)) showTutorial();
        } else {
          returnToMainMenu();
        }
        playSound("click");
      };
      overlayHint.hidden = true;
    }
  }

  function renderPuzzleResults() {
    if (!lastPuzzleResult) return;
    const result = lastPuzzleResult;
    $("results-score").textContent = result.score.toLocaleString("en-US");
    const stars = $("results-stars");
    stars.setAttribute("aria-label", `${result.stars} of 3 stars earned`);
    stars.querySelectorAll(".result-star").forEach((star, index) => {
      const earned = index < result.stars;
      star.textContent = earned ? "★" : "☆";
      star.classList.toggle("is-earned", earned);
    });
    $("results-rating").textContent = ["", "SUCCESSFUL COMPLETION", "GOOD EFFICIENCY", "EXCELLENT PERFORMANCE"][result.stars];
    $("results-moves").textContent = String(result.remainingMoves);
    $("results-time").textContent = formatClock(Math.ceil(result.completionTime));
    $("results-completion-bonus").textContent = result.scoreBreakdown.completion.toLocaleString("en-US");
    $("results-match-bonus").textContent = result.scoreBreakdown.exactMatches.toLocaleString("en-US");
    $("results-move-bonus").textContent = result.scoreBreakdown.moveEfficiency.toLocaleString("en-US");
    $("results-time-bonus").textContent = result.scoreBreakdown.timeRemaining.toLocaleString("en-US");
    $("results-record").textContent = result.newBestScore || result.improvedStars
      ? `${result.newBestScore ? "NEW LEVEL BEST" : "BEST SCORE HELD"} · ${result.improvedStars ? "STAR RECORD IMPROVED" : `BEST ${result.bestStars}/3 STARS`}`
      : `BEST ${result.bestScore.toLocaleString("en-US")} POINTS · ${result.bestStars}/3 STARS`;
    $("results-record").classList.toggle("is-record", result.newBestScore || result.improvedStars);
  }

  function readSavedProgress() {
    const defaults = {
      bestScore: 0,
      unlockedLevel: 0,
      completedLevels: [],
      bestScores: {},
      bestStars: {},
      achievements: [],
      settings: {
        musicEnabled: true,
        effectsEnabled: true,
        muted: false,
        musicVolume: 0.24,
        effectsVolume: 0.45
      }
    };
    try {
      const saved = JSON.parse(window.localStorage.getItem(progressKey) || "null");
      const best = Number(window.localStorage.getItem(bestScoreKey));
      const legacyUnlocked = Number(window.localStorage.getItem(unlockedLevelKey));
      const savedSettings = JSON.parse(window.localStorage.getItem(settingsKey) || "null");
      const validSaved = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
      if (saved !== null && validSaved !== saved) {
        console.warn("Saved progression is invalid; migrating the available legacy progress.");
      }

      const bestScores = {};
      if (validSaved.bestScores && typeof validSaved.bestScores === "object" && !Array.isArray(validSaved.bestScores)) {
        for (const [level, score] of Object.entries(validSaved.bestScores)) {
          const index = Number(level);
          if (Number.isInteger(index) && index >= 0 && index < game.levels.length && Number.isFinite(score) && score >= 0) {
            bestScores[index] = Math.floor(score);
          }
        }
      }

      const bestStars = {};
      if (validSaved.bestStars && typeof validSaved.bestStars === "object" && !Array.isArray(validSaved.bestStars)) {
        for (const [level, stars] of Object.entries(validSaved.bestStars)) {
          const index = Number(level);
          if (Number.isInteger(index) && index >= 0 && index < game.levels.length && Number.isInteger(stars) && stars >= 0 && stars <= 3) {
            bestStars[index] = stars;
          }
        }
      }

      const storedCompleted = Array.isArray(validSaved.completedLevels)
        ? validSaved.completedLevels.filter((index) => Number.isInteger(index) && index >= 0 && index < game.levels.length)
        : [];
      const savedUnlock = Number.isInteger(validSaved.unlockedLevel)
        ? validSaved.unlockedLevel
        : Number.isInteger(legacyUnlocked) ? legacyUnlocked : 0;
      const requestedUnlock = Math.max(0, Math.min(game.levels.length - 1, savedUnlock));
      const completedSet = new Set(storedCompleted);
      if (!completedSet.size && requestedUnlock > 0) {
        for (let index = 0; index < Math.min(requestedUnlock, game.levels.length); index++) completedSet.add(index);
      }
      const completedLevels = [];
      for (let index = 0; index < game.levels.length && completedSet.has(index); index++) {
        completedLevels.push(index);
      }
      const knownAchievements = new Set([
        "first-completion",
        "all-channels-complete",
        ...game.levels.map((_, index) => `channel-${index + 1}-complete`)
      ]);
      const achievements = new Set(
        Array.isArray(validSaved.achievements)
          ? validSaved.achievements.filter((achievement) => knownAchievements.has(achievement))
          : []
      );
      completedLevels.forEach((index) => achievements.add(`channel-${index + 1}-complete`));
      if (completedLevels.length) achievements.add("first-completion");
      if (completedLevels.length === game.levels.length) achievements.add("all-channels-complete");
      const legacyBest = Number.isFinite(best) && best > 0 ? Math.floor(best) : defaults.bestScore;
      const savedBest = Number.isFinite(validSaved.bestScore) && validSaved.bestScore > 0
        ? Math.floor(validSaved.bestScore)
        : defaults.bestScore;
      const legacyVolume = Number.isFinite(savedSettings?.volume)
        ? Math.max(0, Math.min(1, savedSettings.volume))
        : null;
      const legacySoundEnabled = typeof savedSettings?.soundEnabled === "boolean"
        ? savedSettings.soundEnabled
        : true;
      return {
        bestScore: Math.max(legacyBest, savedBest),
        unlockedLevel: Math.min(game.levels.length - 1, completedLevels.length),
        completedLevels,
        bestScores,
        bestStars,
        achievements: [...achievements],
        settings: {
          musicEnabled: typeof savedSettings?.musicEnabled === "boolean" ? savedSettings.musicEnabled : true,
          effectsEnabled: typeof savedSettings?.effectsEnabled === "boolean" ? savedSettings.effectsEnabled : true,
          muted: typeof savedSettings?.muted === "boolean" ? savedSettings.muted : !legacySoundEnabled,
          musicVolume: Number.isFinite(savedSettings?.musicVolume)
            ? Math.max(0, Math.min(1, savedSettings.musicVolume))
            : legacyVolume === null ? defaults.settings.musicVolume : legacyVolume * 0.6,
          effectsVolume: Number.isFinite(savedSettings?.effectsVolume)
            ? Math.max(0, Math.min(1, savedSettings.effectsVolume))
            : legacyVolume === null ? defaults.settings.effectsVolume : legacyVolume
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
      window.localStorage.setItem(progressKey, JSON.stringify({
        version: 1,
        bestScore,
        unlockedLevel: game.unlockedLevel,
        completedLevels: [...completedLevels].sort((a, b) => a - b),
        bestScores: levelBestScores,
        bestStars: levelBestStars,
        achievements: [...achievements].sort()
      }));
      window.localStorage.setItem(bestScoreKey, String(bestScore));
      window.localStorage.setItem(unlockedLevelKey, String(game.unlockedLevel));
    } catch (error) {
      warnStorageOnce("Could not save score or level progress.", error);
    }
  }

  function readTutorialHistory() {
    try {
      const history = JSON.parse(window.localStorage.getItem(tutorialSeenKey) || "[]");
      if (!Array.isArray(history) || history.some((index) => !Number.isInteger(index))) {
        console.warn("Saved tutorial progress is invalid; showing the guide again.");
        return [];
      }
      return history;
    } catch (error) {
      warnStorageOnce("Could not read tutorial progress; showing the guide again.", error);
      return [];
    }
  }

  function hasSeenTutorial(levelIndex) {
    return readTutorialHistory().includes(levelIndex);
  }

  function markTutorialSeen(levelIndex) {
    const history = new Set(readTutorialHistory());
    history.add(levelIndex);
    try {
      window.localStorage.setItem(tutorialSeenKey, JSON.stringify([...history]));
    } catch (error) {
      warnStorageOnce("Could not save tutorial progress.", error);
    }
  }

  function getTutorialSteps(levelIndex) {
    const beginner = [
      {
        focus: "bead",
        title: "Choose a number bead",
        description: "Each colored bead carries the number printed on it. Select a bead to see where it can travel."
      },
      {
        focus: "route",
        demo: true,
        title: "Follow an open canal",
        description: "Move a bead to an empty, reachable slot. The glowing route shows the legal path; tracks connect only at open junctions."
      },
      {
        focus: "sums",
        title: "Read the column sums",
        description: "The column totals add the values of every bead in that column. They update as soon as a bead moves."
      },
      {
        focus: "targets",
        title: "Match each target",
        description: "The target chips show the required total for each column. A green glow means that column matches exactly."
      },
      {
        focus: "moves",
        title: "Spend moves, earn refunds",
        description: "A valid move costs one move. When a column becomes an exact match for the first time, it refunds one move; that column can refund only once.",
        example: "VALID MOVE  −1     NEW EXACT MATCH  +1 ONCE"
      },
      {
        focus: "obstacle",
        title: "A closed floodgate blocks the way",
        description: "This gate closes its canal connection. Choose a different open route; blocked attempts do not spend a move."
      }
    ];
    if (levelIndex === 0) return beginner;
    if (levelIndex === 1) {
      return [
        { focus: "bead", title: "Select a bead", description: "Choose a bead, then follow one of the highlighted open routes." },
        { focus: "groups", title: "Balance both channel groups", description: "WEST and EAST each have two target columns. The trackers count exact matches in both sections." },
        { focus: "moves", title: "Watch your move budget", description: "Each valid move costs one. A newly matched column refunds one move once." },
        { focus: "obstacle", title: "Check gates and junctions", description: "A marked gate or blocked junction cannot be crossed. Plan along the remaining open canals." }
      ];
    }
    if (levelIndex === 2) {
      return [
        { focus: "route", demo: true, title: "Read the silted floodgates", description: "Select a bead to reveal its reachable route. Silt, gates, and blocked junctions close marked connections; blocked attempts cost nothing." },
        { focus: "sums", title: "Build advanced combinations", description: "Beads carry values of 1, 2, or 3. Move them between columns, then check all four sums against the ledger." },
        { focus: "moves", title: "Spend with purpose", description: "Each valid move costs one. A column that reaches its target for the first time refunds one move." },
        { focus: "obstacle", title: "Plan around restricted canals", description: "Use the highlighted open connections to route beads around silt banks and closed floodgates." }
      ];
    }
    return [
      { focus: "moves", title: "Plan each move", description: "A move spends one from your budget. A newly matched target refunds one, once per column." },
      { focus: "obstacle", title: "Read the waterways", description: "Open junctions connect tracks. Gates, silt, and blocked junctions do not; use the highlighted legal routes." }
    ];
  }

  function findTutorialDemoRoute() {
    const previousSelection = puzzle.selectedBeadId;
    const beads = [...puzzle.beads.values()];
    let demo = null;
    for (const bead of beads) {
      puzzle.selectedBeadId = bead.id;
      const reachable = puzzle.getReachableCells();
      const candidates = [...reachable].map((key) => {
        const [row, column] = key.split(":").map(Number);
        const path = puzzle.getReachablePath(row, column);
        return { row, column, path };
      }).filter(({ path }) => path);
      candidates.sort((a, b) => {
        const aAdjacent = a.row === bead.row && Math.abs(a.column - bead.column) === 1 ? 0 : 1;
        const bAdjacent = b.row === bead.row && Math.abs(b.column - bead.column) === 1 ? 0 : 1;
        return aAdjacent - bAdjacent || a.path.length - b.path.length;
      });
      if (candidates.length) {
        const destination = candidates[0];
        demo = {
          beadId: bead.id,
          path: destination.path,
          destination: { row: destination.row, column: destination.column }
        };
        break;
      }
    }
    puzzle.selectedBeadId = previousSelection;
    return demo;
  }

  function getTutorialFocusElement(focus) {
    if (focus === "bead") return confluenceBoard.querySelector(".bead-counter")?.closest(".canal-cell");
    if (focus === "route") {
      const destination = tutorialDemoRoute?.destination;
      return destination
        ? confluenceBoard.querySelector(`[data-row="${destination.row}"][data-column="${destination.column}"]`)
        : confluenceBoard.querySelector(".canal-cell.reachable");
    }
    if (focus === "sums") return $("puzzle-sums");
    if (focus === "targets") return $("puzzle-targets");
    if (focus === "groups") return $("target-group-progress");
    if (focus === "moves") return $("move-metric");
    if (focus === "obstacle") {
      return confluenceBoard.querySelector(".obstacle-floodgate, .obstacle-blocked-junction, .obstacle-silt, .obstacle-restricted")
        ?.closest(".canal-cell");
    }
    return null;
  }

  function clearTutorialEffects() {
    document.querySelectorAll(".tutorial-spotlight, .tutorial-demo-source").forEach((element) => {
      element.classList.remove("tutorial-spotlight", "tutorial-demo-source");
    });
    if (tutorialDemoAnimation) {
      tutorialDemoAnimation.cancel();
      tutorialDemoAnimation = null;
    }
  }

  function playTutorialDemo() {
    if (tutorialDemoAnimation) {
      tutorialDemoAnimation.cancel();
      tutorialDemoAnimation = null;
    }
    if (!tutorialDemoRoute || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bead = puzzle.beads.get(tutorialDemoRoute.beadId);
    const source = bead && confluenceBoard.querySelector(
      `[data-row="${bead.row}"][data-column="${bead.column}"] .bead-counter`
    );
    if (!source) return;
    source.classList.add("tutorial-demo-source");
    const sourceRect = source.getBoundingClientRect();
    const sourceCenter = {
      x: sourceRect.left + sourceRect.width / 2,
      y: sourceRect.top + sourceRect.height / 2
    };
    const points = tutorialDemoRoute.path.map(({ row, column }) => {
      const cell = confluenceBoard.querySelector(`[data-row="${row}"][data-column="${column}"]`);
      if (!cell) return null;
      const rect = cell.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2 - sourceCenter.x,
        y: rect.top + rect.height / 2 - sourceCenter.y
      };
    }).filter(Boolean);
    if (points.length < 2) return;
    const returningPoints = points.slice(0, -1).reverse();
    const route = points.concat(returningPoints);
    const frames = route.map((point, index) => ({
      transform: `translate(${point.x}px, ${point.y}px)`,
      offset: index / (route.length - 1)
    }));
    tutorialDemoAnimation = source.animate(frames, {
      duration: Math.max(1000, (route.length - 1) * 430),
      iterations: Infinity,
      easing: "ease-in-out"
    });
  }

  function renderTutorialStep() {
    clearTutorialEffects();
    const step = tutorialSteps[tutorialStepIndex];
    if (!step) return;
    tutorialStepCount.textContent = `FIELD GUIDE  ·  ${tutorialStepIndex + 1} / ${tutorialSteps.length}`;
    tutorialTitle.textContent = step.title;
    tutorialDescription.textContent = step.description;
    tutorialExample.hidden = !step.example;
    tutorialExample.textContent = step.example || "";
    $("tutorial-back").disabled = tutorialStepIndex === 0;
    $("tutorial-replay").hidden = !step.demo;
    tutorialNextButton.textContent = tutorialStepIndex === tutorialSteps.length - 1 ? "Let's play" : "Next →";
    const target = getTutorialFocusElement(step.focus);
    target?.classList.add("tutorial-spotlight");
    if (step.demo) playTutorialDemo();
  }

  function showTutorial(force = false) {
    if (!started || activeMode !== "puzzle" || puzzle.status !== "playing") return;
    if (!force && hasSeenTutorial(puzzle.levelIndex)) return;
    clearTutorialEffects();
    tutorialSteps = getTutorialSteps(puzzle.levelIndex);
    tutorialStepIndex = 0;
    tutorialDemoRoute = findTutorialDemoRoute();
    tutorialOpen = true;
    tutorialPanel.hidden = false;
    confluenceBoard.inert = true;
    $("tutorial-button").setAttribute("aria-expanded", "true");
    renderTutorialStep();
    tutorialNextButton.focus();
  }

  function closeTutorial(markSeen = true) {
    if (!tutorialOpen) return;
    if (markSeen) markTutorialSeen(puzzle.levelIndex);
    clearTutorialEffects();
    tutorialOpen = false;
    tutorialPanel.hidden = true;
    confluenceBoard.inert = false;
    $("tutorial-button").setAttribute("aria-expanded", "false");
    $("tutorial-button").focus();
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
    const label = settings.muted ? "Unmute all audio" : "Mute all audio";
    for (const id of ["menu-sound-button", "game-sound-button"]) {
      const button = $(id);
      button.setAttribute("aria-pressed", String(settings.muted));
      button.setAttribute("aria-label", label);
      button.title = label;
    }
    $("menu-sound-label").textContent = settings.muted ? "SOUND OFF" : "SOUND ON";
    $("game-sound-icon").textContent = settings.muted ? "×" : "♫";
    const settingsMuteButton = $("settings-mute-button");
    if (settingsMuteButton) {
      settingsMuteButton.setAttribute("aria-pressed", String(settings.muted));
      settingsMuteButton.textContent = settings.muted ? "Unmute all audio" : "Mute all audio";
    }
  }

  function getAudioContext() {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) return null;
    if (!audioContext) {
      audioContext = new AudioContextType();
      effectsBus = audioContext.createGain();
      musicBus = audioContext.createGain();
      effectsBus.connect(audioContext.destination);
      musicBus.connect(audioContext.destination);
      effectsBus.gain.value = 0;
      musicBus.gain.value = 0;
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().catch((error) => console.warn("Audio could not be resumed.", error));
    }
    return audioContext;
  }

  function setAudioBusGain(bus, value, now, timeConstant = 0.12) {
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(value, now, timeConstant);
  }

  function startBackgroundAudio() {
    if (musicVoices.length || ambienceSource) return;
    const context = audioContext;
    const now = context.currentTime;
    const chords = [
      [130.81, 164.81, 196, 261.63],
      [110, 146.83, 164.81, 220],
      [123.47, 155.56, 185, 246.94],
      [98, 130.81, 164.81, 196]
    ];
    musicChordIndex = 0;
    musicVoices = chords[musicChordIndex].map((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = index === 3 ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(index === 3 ? 0.006 : 0.012, now);
      oscillator.connect(gain);
      gain.connect(musicBus);
      oscillator.start(now);
      return { oscillator, gain };
    });

    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * 2), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) {
      samples[index] = (Math.random() * 2 - 1) * 0.32;
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    const lfo = context.createOscillator();
    const lfoGain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(340, now);
    filter.Q.setValueAtTime(0.65, now);
    gain.gain.setValueAtTime(0.055, now);
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(0.12, now);
    lfoGain.gain.setValueAtTime(110, now);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(musicBus);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    source.start(now);
    lfo.start(now);
    ambienceSource = source;
    ambienceNodes = [source, filter, gain, lfo, lfoGain];

    musicTimer = window.setInterval(() => {
      if (!audioContext || !musicVoices.length) return;
      musicChordIndex = (musicChordIndex + 1) % chords.length;
      const chord = chords[musicChordIndex];
      const chordTime = audioContext.currentTime;
      musicVoices.forEach((voice, index) => {
        voice.oscillator.frequency.setTargetAtTime(chord[index], chordTime, 1.8);
      });
    }, 8500);
  }

  function stopBackgroundAudio() {
    if (musicTimer) {
      window.clearInterval(musicTimer);
      musicTimer = 0;
    }
    if (!audioContext) return;
    const stopAt = audioContext.currentTime + (audioContext.state === "running" ? 0.55 : 0);
    const voices = musicVoices;
    musicVoices = [];
    for (const voice of voices) {
      voice.oscillator.addEventListener("ended", () => {
        voice.oscillator.disconnect();
        voice.gain.disconnect();
      }, { once: true });
      voice.oscillator.stop(stopAt);
    }
    if (ambienceSource) {
      const source = ambienceSource;
      const nodes = ambienceNodes;
      source.addEventListener("ended", () => {
        nodes.forEach((node) => node.disconnect());
        if (ambienceNodes === nodes) ambienceNodes = [];
      }, { once: true });
      source.stop(stopAt);
      ambienceSource = null;
    }
  }

  function syncAudioScene(fromUserGesture = false) {
    const musicActive = !settings.muted && settings.musicEnabled && settings.musicVolume > 0;
    const effectsActive = !settings.muted && settings.effectsEnabled && settings.effectsVolume > 0;
    if (!audioContext && fromUserGesture && (musicActive || effectsActive)) {
      getAudioContext();
    }
    if (!audioContext) return;
    if (audioContext.state === "suspended" && fromUserGesture && (musicActive || effectsActive)) {
      audioContext.resume().catch((error) => console.warn("Audio could not be resumed.", error));
    }
    const now = audioContext.currentTime;
    setAudioBusGain(effectsBus, effectsActive ? settings.effectsVolume : 0, now, 0.05);
    setAudioBusGain(musicBus, musicActive ? settings.musicVolume : 0, now, musicActive ? 0.35 : 0.12);
    if (musicActive) startBackgroundAudio();
    else stopBackgroundAudio();
  }

  const soundPatterns = {
    click: [{ frequency: 520, duration: 0.055, level: 0.42 }],
    select: [{ frequency: 740, endFrequency: 920, duration: 0.095, level: 0.48 }],
    deselect: [{ frequency: 520, endFrequency: 410, duration: 0.08, level: 0.34 }],
    start: [
      { frequency: 392, duration: 0.16, level: 0.46 },
      { frequency: 523.25, delay: 0.09, duration: 0.2, level: 0.42 }
    ],
    jump: [{ frequency: 440, endFrequency: 650, duration: 0.09, level: 0.4 }],
    valve: [{ frequency: 660, endFrequency: 930, duration: 0.2, waveform: "triangle", level: 0.42 }],
    gate: [
      { frequency: 150, endFrequency: 95, duration: 0.2, waveform: "triangle", level: 0.65 },
      { frequency: 360, endFrequency: 220, delay: 0.07, duration: 0.12, level: 0.28 }
    ],
    blocked: [{ frequency: 185, endFrequency: 120, duration: 0.16, waveform: "triangle", level: 0.42 }],
    fall: [{ frequency: 180, endFrequency: 82, duration: 0.3, waveform: "triangle", level: 0.55 }],
    bead: [{ frequency: 580, endFrequency: 760, duration: 0.085, level: 0.32 }],
    match: [
      { frequency: 523.25, duration: 0.24, level: 0.45 },
      { frequency: 659.25, delay: 0.045, duration: 0.25, level: 0.42 },
      { frequency: 783.99, delay: 0.09, duration: 0.3, level: 0.4 }
    ],
    refund: [
      { frequency: 659.25, duration: 0.12, level: 0.4 },
      { frequency: 880, delay: 0.08, duration: 0.13, level: 0.42 },
      { frequency: 1174.66, delay: 0.16, duration: 0.2, level: 0.38 }
    ],
    warning: [
      { frequency: 330, duration: 0.14, waveform: "triangle", level: 0.45 },
      { frequency: 247, delay: 0.17, duration: 0.17, waveform: "triangle", level: 0.42 }
    ],
    victory: [
      { frequency: 523.25, duration: 0.22, level: 0.42 },
      { frequency: 659.25, delay: 0.17, duration: 0.23, level: 0.42 },
      { frequency: 783.99, delay: 0.34, duration: 0.26, level: 0.42 },
      { frequency: 1046.5, delay: 0.53, duration: 0.42, level: 0.44 }
    ],
    failure: [
      { frequency: 392, endFrequency: 360, duration: 0.2, waveform: "triangle", level: 0.4 },
      { frequency: 330, endFrequency: 300, delay: 0.16, duration: 0.24, waveform: "triangle", level: 0.4 },
      { frequency: 247, endFrequency: 185, delay: 0.34, duration: 0.36, waveform: "triangle", level: 0.45 }
    ]
  };

  function playTone(note) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = audioContext.currentTime + (note.delay || 0);
    const end = start + note.duration;
    oscillator.type = note.waveform || "sine";
    oscillator.frequency.setValueAtTime(note.frequency, start);
    if (note.endFrequency) {
      oscillator.frequency.exponentialRampToValueAtTime(note.endFrequency, end);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(note.level * 0.12, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain);
    gain.connect(effectsBus);
    oscillator.addEventListener("ended", () => {
      oscillator.disconnect();
      gain.disconnect();
    }, { once: true });
    oscillator.start(start);
    oscillator.stop(end + 0.025);
  }

  function playSound(type) {
    const pattern = soundPatterns[type];
    if (!pattern) {
      console.warn(`Unknown sound effect: ${type}`);
      return;
    }
    if (settings.muted) return;
    if (!settings.effectsEnabled || settings.effectsVolume <= 0) {
      if (settings.musicEnabled && settings.musicVolume > 0) syncAudioScene(true);
      return;
    }
    if (!getAudioContext()) return;
    syncAudioScene();
    pattern.forEach(playTone);
  }

  function toggleMute() {
    settings.muted = !settings.muted;
    saveSettings();
    updateSoundControls();
    syncAudioScene(true);
    if (!settings.muted) playSound("click");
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
      appendPanelHeading("SELECT A CHANNEL", "Level selection", "Replay completed channels, improve your records, or continue to the next unlocked crossing.");
      const list = document.createElement("div");
      list.className = "level-options";
      const cardDetails = [
        { difficulty: "BEGINNER", description: "Learn the Quiet Delta and balance three simple columns." },
        { difficulty: "STEADY", description: "Balance the split west and east targets around canal obstacles." },
        { difficulty: "ADVANCED", description: "Balance four columns around silted canals, gates, and blocked junctions." },
        { difficulty: "EXPERT", description: "Bring five columns into rhythm across the delta heart." }
      ];
      game.levels.forEach((level, index) => {
        const button = document.createElement("button");
        button.type = "button";
        const completed = completedLevels.has(index);
        const unlocked = index === 0 || completedLevels.has(index - 1);
        const score = levelBestScores[index] || 0;
        const stars = levelBestStars[index] || 0;
        const starThresholds = level.puzzle.scoring.starThresholds;
        const status = completed ? "COMPLETED" : unlocked ? "READY" : "LOCKED";
        button.className = `level-option${completed ? " is-complete" : ""}${!unlocked ? " is-locked" : ""}`;
        button.disabled = !unlocked;
        button.setAttribute("aria-pressed", String(index === selectedLevelIndex));
        button.setAttribute(
          "aria-label",
          `Level ${index + 1}, ${level.name}, ${cardDetails[index].difficulty}, ${status.toLowerCase()}, best score ${score ? score.toLocaleString("en-US") : "not set"}, best stars ${stars} of 3, 2 star threshold ${starThresholds[1]}, 3 star threshold ${starThresholds[2]}`
        );
        const header = document.createElement("span");
        header.className = "level-card-header";
        const number = document.createElement("strong");
        number.className = "level-card-number";
        number.textContent = `LEVEL 0${index + 1}`;
        const statusBadge = document.createElement("span");
        statusBadge.className = "level-card-status";
        statusBadge.textContent = completed ? "✓ COMPLETED" : status;
        header.append(number, statusBadge);

        const name = document.createElement("strong");
        name.className = "level-card-name";
        name.textContent = level.name;
        const description = document.createElement("span");
        description.className = "level-card-description";
        description.textContent = cardDetails[index].description;

        const details = document.createElement("span");
        details.className = "level-card-details";
        const difficulty = document.createElement("span");
        difficulty.className = `level-difficulty difficulty-${index + 1}`;
        difficulty.textContent = cardDetails[index].difficulty;
        const highScore = document.createElement("span");
        highScore.className = "level-best-score";
        highScore.textContent = `BEST ${score ? score.toLocaleString("en-US") : "—"} · ${stars ? `${"★".repeat(stars)}${"☆".repeat(3 - stars)}` : "STARS —"}`;
        details.append(difficulty, highScore);
        const thresholds = document.createElement("span");
        thresholds.className = "level-score-thresholds";
        thresholds.textContent = `2★ ${starThresholds[1].toLocaleString("en-US")} PTS · 3★ ${starThresholds[2].toLocaleString("en-US")} PTS`;
        button.append(header, name, description, details, thresholds);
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
      launch.textContent = `${completedLevels.has(selectedLevelIndex) ? "Replay" : "Play"} ${game.levels[selectedLevelIndex].name.toLowerCase()}`;
      launch.addEventListener("click", () => beginSelectedLevel());
      menuDetailPanel.append(launch);
      const achievementsSummary = document.createElement("p");
      achievementsSummary.className = "achievement-summary";
      achievementsSummary.textContent = `${completedLevels.size} / ${game.levels.length} CHANNELS COMPLETE  ·  ${achievements.size} / ${game.levels.length + 2} ACHIEVEMENTS`;
      menuDetailPanel.append(achievementsSummary);
      return;
    }

    if (view === "howto") {
      appendPanelHeading("FIELD GUIDE", "How to play", "Follow a guided first crossing, then use the short reminders as the waterways grow more complex.");
      const list = document.createElement("ul");
      list.className = "howto-list";
      const steps = [
        ["BEAD", "Click or tap a number bead, then choose a glowing empty slot on an open canal."],
        ["SUM / TARGET", "Column sums update after each move; match each sum to its target chip."],
        ["MOVE / REFUND", "A valid move costs one. A newly exact target refunds one move, once per column."],
        ["SCORING", "Finishing earns one star. Each channel shows its two- and three-star score thresholds; exact matches, conserved moves, and remaining time build your score."],
        ["OBSTACLES", "Closed gates, silt, and blocked junctions cannot be crossed; blocked attempts cost nothing."],
        ["GUIDANCE", "Level 1 walks through every idea. Later channels offer shorter tips; use FIELD GUIDE to replay."],
        ["SOUND", "Settings separates music and water ambience from effects, with individual volume and a mute control."],
        ["A / D · SPACE · E", "In classic mode, walk, jump, and turn nearby valves with these keys."],
        ["TOUCH", "Classic mode also includes on-screen movement and action buttons."]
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
      const guided = document.createElement("button");
      guided.type = "button";
      guided.className = "panel-launch";
      guided.textContent = "Start the Level 1 beginner tutorial";
      guided.addEventListener("click", () => {
        selectedLevelIndex = 0;
        beginSelectedLevel(true);
      });
      menuDetailPanel.append(guided);
      const classic = document.createElement("button");
      classic.type = "button";
      classic.className = "panel-launch";
      classic.textContent = "Play the classic aqueduct crossing";
      classic.addEventListener("click", beginClassicLevel);
      menuDetailPanel.append(classic);
      return;
    }

    if (view === "settings") {
      appendPanelHeading("PREFERENCES", "Settings", "Adjust the soundscape for your crossing.");
      const controls = document.createElement("div");
      controls.className = "settings-list";
      const muteButton = document.createElement("button");
      muteButton.id = "settings-mute-button";
      muteButton.type = "button";
      muteButton.className = "setting-mute-button";
      muteButton.addEventListener("click", toggleMute);
      controls.append(muteButton);

      const addAudioToggle = (id, title, description, settingKey) => {
        const row = document.createElement("label");
        row.className = "setting-row";
        const copy = document.createElement("span");
        copy.append(document.createTextNode(title));
        const detail = document.createElement("small");
        detail.textContent = description;
        copy.append(detail);
        const checkbox = document.createElement("input");
        checkbox.id = id;
        checkbox.type = "checkbox";
        checkbox.checked = settings[settingKey];
        checkbox.addEventListener("change", () => {
          settings[settingKey] = checkbox.checked;
          saveSettings();
          updateSoundControls();
          syncAudioScene(true);
          playSound("click");
        });
        row.append(copy, checkbox);
        controls.append(row);
      };

      const addVolumeControl = (id, title, settingKey) => {
        const group = document.createElement("div");
        group.className = "setting-volume";
        const label = document.createElement("label");
        label.className = "setting-volume-label";
        label.htmlFor = id;
        const volume = document.createElement("input");
        volume.id = id;
        volume.className = "volume-control";
        volume.type = "range";
        volume.min = "0";
        volume.max = "1";
        volume.step = "0.01";
        volume.value = String(settings[settingKey]);
        const updateLabel = () => {
          label.textContent = `${title} · ${Math.round(settings[settingKey] * 100)}%`;
        };
        updateLabel();
        volume.addEventListener("input", () => {
          settings[settingKey] = Number(volume.value);
          updateLabel();
          saveSettings();
          syncAudioScene(true);
        });
        group.append(label, volume);
        controls.append(group);
      };

      addAudioToggle("music-enabled", "Music & water ambience", "A calm, evolving aqueduct soundscape", "musicEnabled");
      addVolumeControl("music-volume", "Music volume", "musicVolume");
      addAudioToggle("effects-enabled", "Gameplay sound effects", "Beads, matches, gates, warnings, and results", "effectsEnabled");
      addVolumeControl("effects-volume", "Effects volume", "effectsVolume");
      const note = document.createElement("p");
      note.className = "audio-note";
      note.textContent = "Audio begins after your first interaction.";
      controls.append(note);
      menuDetailPanel.append(controls);
      updateSoundControls();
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

  function beginSelectedLevel(forceTutorial = false) {
    cancelBeadAnimation();
    if (!game.loadLevel(selectedLevelIndex) || !puzzle.loadLevel(selectedLevelIndex, game.unlockedLevel)) return;
    celebrationStartedAt = null;
    activeMode = "puzzle";
    syncModeView();
    started = true;
    paused = false;
    runScore = 0;
    deathsAtLevelStart = game.deaths;
    mainMenu.hidden = true;
    overlay.hidden = true;
    syncHud();
    renderPuzzleBoard();
    if (forceTutorial || !hasSeenTutorial(selectedLevelIndex)) showTutorial(forceTutorial);
    playSound("start");
  }

  function beginClassicLevel() {
    cancelBeadAnimation();
    if (!game.loadLevel(selectedLevelIndex)) return;
    celebrationStartedAt = null;
    activeMode = "action";
    syncModeView();
    started = true;
    paused = false;
    runScore = 0;
    deathsAtLevelStart = game.deaths;
    mainMenu.hidden = true;
    overlay.hidden = true;
    resizeCanvas();
    syncHud();
    playSound("start");
  }

  function syncModeView() {
    const puzzleMode = activeMode === "puzzle";
    gameCard.classList.toggle("abacus-mode", puzzleMode);
    abacusPlayArea.hidden = !puzzleMode;
    $("toolbar-stat-label").textContent = puzzleMode ? "MOVES" : "WHEELS";
    $("heading-note").innerHTML = puzzleMode
      ? "Four channels. One living delta.<br>Balance each column. Bring the water home."
      : "Restore the waterways, then cross the ancient aqueduct.";
    $("game-instructions").innerHTML = puzzleMode
      ? '<span class="keycap wide">CLICK / TAP</span><span class="instruction-label">SELECT / PLACE</span><span class="instruction-spacer"></span><span class="keycap">TAB</span><span class="keycap">↵</span><span class="instruction-label">KEYBOARD</span>'
      : '<span class="keycap">A</span><span class="keycap">D</span><span class="instruction-label">MOVE</span><span class="instruction-spacer"></span><span class="keycap wide">SPACE</span><span class="instruction-label">JUMP</span><span class="keycap">E</span><span class="instruction-label">TURN VALVE</span>';
    $("game-canvas").setAttribute("aria-label", puzzleMode
      ? "Canal abacus puzzle. Select a bead, then place it in a reachable empty slot."
      : "Side-scrolling aqueduct game. Move with A and D or arrow keys, jump with Space or W, and use E near a valve.");
  }

  function returnToMainMenu() {
    cancelBeadAnimation();
    closeTutorial(false);
    started = false;
    paused = false;
    selectedLevelIndex = game.levelIndex;
    overlay.hidden = true;
    mainMenu.hidden = false;
    resizeMenuCanvas();
    setMenuView("overview");
    updateScoreDisplay();
    updateSoundControls();
    $("play-button").focus();
  }

  function recordLevelCompletion(levelIndex, earnedScore, earnedStars = null) {
    completedLevels.add(levelIndex);
    achievements.add("first-completion");
    achievements.add(`channel-${levelIndex + 1}-complete`);
    if (completedLevels.size === game.levels.length) achievements.add("all-channels-complete");
    levelBestScores[levelIndex] = Math.max(levelBestScores[levelIndex] || 0, Math.floor(earnedScore));
    if (Number.isInteger(earnedStars)) {
      levelBestStars[levelIndex] = Math.max(levelBestStars[levelIndex] || 0, earnedStars);
    }

    let highestUnlocked = 0;
    while (highestUnlocked < game.levels.length - 1 && completedLevels.has(highestUnlocked)) highestUnlocked += 1;
    game.unlockedLevel = highestUnlocked;
    puzzle.unlockedLevel = game.unlockedLevel;
    bestScore = Math.max(bestScore, runScore);
    saveProgress();
    updateScoreDisplay();
  }

  function recordLevelScore() {
    const falls = Math.max(0, game.deaths - deathsAtLevelStart);
    const earned = Math.max(100, 1000 + game.level.valves.length * 250 - falls * 150);
    runScore += earned;
    recordLevelCompletion(game.levelIndex, earned);
  }

  function recordPuzzleScore() {
    const levelIndex = puzzle.levelIndex;
    const previousBestScore = levelBestScores[levelIndex] || 0;
    const previousBestStars = levelBestStars[levelIndex] || 0;
    runScore += puzzle.score;
    recordLevelCompletion(levelIndex, puzzle.score, puzzle.stars);
    lastPuzzleResult = {
      score: puzzle.score,
      stars: puzzle.stars,
      remainingMoves: puzzle.movesRemaining,
      completionTime: puzzle.completionTime,
      scoreBreakdown: { ...puzzle.scoreBreakdown },
      bestScore: levelBestScores[levelIndex],
      bestStars: levelBestStars[levelIndex],
      newBestScore: puzzle.score > previousBestScore,
      improvedStars: puzzle.stars > previousBestStars
    };
  }

  function syncHud() {
    const level = game.level;
    levelName.textContent = level.name;
    const levelIndex = activeMode === "puzzle" ? puzzle.levelIndex : game.levelIndex;
    levelNumber.textContent = String(levelIndex + 1).padStart(2, "0");
    if (activeMode === "puzzle") {
      valveCount.textContent = `${String(puzzle.movesRemaining).padStart(2, "0")} / ${String(puzzle.definition.moveLimit).padStart(2, "0")}`;
      updatePuzzleDashboard();
    } else {
      valveCount.textContent = `${game.valves.filter(Boolean).length} / ${game.valves.length}`;
      objectiveText.textContent = game.gateOpen ? "The outlet is open" : level.detail;
    }
    $("pause-button").setAttribute("aria-label", paused ? "Resume game" : "Pause game");
    $("pause-button").textContent = paused ? "▶" : "Ⅱ";
  }

  function updatePuzzleDashboard(matchedColumns = [], completedGroups = [], movesRefunded = false) {
    const columns = puzzle.getColumnStatus();
    const targetGroups = puzzle.definition.targetGroups || [];
    const newlyMatched = new Set(matchedColumns);
    $("puzzle-moves").textContent = String(puzzle.movesRemaining).padStart(2, "0");
    $("puzzle-timer").textContent = formatClock(puzzle.displayedSeconds);
    $("puzzle-score").textContent = puzzle.score.toLocaleString("en-US").padStart(5, "0");
    const allBalanced = columns.every(({ balanced }) => balanced);
    $("ledger-status").textContent = allBalanced ? "LEDGER BALANCED" : "LEDGER OPEN";
    $("ledger-status").classList.toggle("is-balanced", allBalanced);
    $("ledger-status").classList.toggle("just-locked", allBalanced && matchedColumns.length > 0);
    if (matchedColumns.length) playVisualEffect($("puzzle-score"), "score-pop");
    if (movesRefunded) playVisualEffect($("move-metric"), "move-refund");
    const targetChips = columns.map(({ target, balanced }, index) => {
      const chip = document.createElement("span");
      chip.className = `sum-chip${balanced ? " is-matched" : ""}${newlyMatched.has(index) ? " just-balanced" : ""}`;
      chip.textContent = String(target);
      chip.setAttribute("aria-label", `${puzzle.definition.columnNames[index]} target ${target}`);
      return chip;
    });
    const groupedTargets = targetGroups.map((group) => {
      const wrapper = document.createElement("span");
      wrapper.className = "target-sum-group";
      wrapper.setAttribute("role", "group");
      wrapper.setAttribute("aria-label", `${group.name} channel targets`);
      const label = document.createElement("span");
      label.className = "target-sum-group-label";
      label.textContent = group.name;
      wrapper.append(label, ...group.columns.map((column) => targetChips[column]));
      return wrapper;
    });
    $("puzzle-targets").replaceChildren(...(targetGroups.length ? groupedTargets : targetChips));
    $("puzzle-sums").replaceChildren(...columns.map(({ sum, target, balanced }, index) => {
      const chip = document.createElement("span");
      chip.className = `sum-chip ${balanced ? "is-matched" : "is-mismatched"}${newlyMatched.has(index) ? " just-balanced" : ""}`;
      chip.textContent = String(sum);
      chip.setAttribute("aria-label", `${puzzle.definition.columnNames[index]} sum ${sum}, target ${target}`);
      return chip;
    }));
    const groupProgress = getTargetGroupProgress(columns);
    const progressContainer = $("target-group-progress");
    progressContainer.hidden = !groupProgress.length;
    progressContainer.replaceChildren(...groupProgress.map((group) => {
      const item = document.createElement("div");
      item.className = `target-group-progress-item${group.complete ? " is-complete" : ""}${completedGroups.includes(group.name) ? " just-completed" : ""}`;
      item.dataset.targetGroup = group.name;
      item.setAttribute("role", "group");
      item.setAttribute("aria-label", `${group.name} channel: ${group.balanced} of ${group.total} targets balanced`);
      const label = document.createElement("span");
      label.className = "target-group-progress-label";
      label.textContent = `${group.name} CHANNEL`;
      const count = document.createElement("strong");
      count.textContent = `${group.balanced} / ${group.total}`;
      const meter = document.createElement("span");
      meter.className = "target-group-meter";
      meter.setAttribute("role", "progressbar");
      meter.setAttribute("aria-label", `${group.name} targets balanced`);
      meter.setAttribute("aria-valuemin", "0");
      meter.setAttribute("aria-valuemax", String(group.total));
      meter.setAttribute("aria-valuenow", String(group.balanced));
      const fill = document.createElement("span");
      fill.style.width = `${group.total ? group.balanced / group.total * 100 : 0}%`;
      meter.append(fill);
      item.append(label, count, meter);
      return item;
    }));
    updateBudgetIndicators();
  }

  function playVisualEffect(element, className) {
    if (!element) return;
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  function getTargetGroupProgress(columns = puzzle.getColumnStatus()) {
    return (puzzle.definition.targetGroups || []).map(({ name, columns: targetColumns }) => {
      const balanced = targetColumns.filter((column) => columns[column].balanced).length;
      return { name, balanced, total: targetColumns.length, complete: balanced === targetColumns.length };
    });
  }

  function updateBudgetIndicators() {
    const moveThreshold = Math.max(2, Math.ceil(puzzle.definition.moveLimit * 0.25));
    const movesLow = puzzle.movesRemaining <= moveThreshold;
    const timeLow = puzzle.displayedSeconds <= 20;
    $("move-metric").classList.toggle("is-low", movesLow);
    $("clock-metric").classList.toggle("is-low", timeLow);
    const warnings = [];
    if (timeLow) warnings.push("water clock under 20 seconds");
    if (movesLow) warnings.push(`${puzzle.movesRemaining} move${puzzle.movesRemaining === 1 ? "" : "s"} remaining`);
    const warning = warnings.length ? `Low budget: ${warnings.join(" · ")}` : "";
    if ($("budget-warning").textContent !== warning) $("budget-warning").textContent = warning;
  }

  function formatClock(seconds) {
    const minutes = Math.floor(seconds / 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function renderPuzzleBoard(focusCell = null, matchedColumns = [], noMatchCell = null) {
    const reachable = puzzle.getReachableCells();
    const selected = puzzle.getSelectedBead();
    const columns = puzzle.getColumnStatus();
    const newlyMatched = new Set(matchedColumns);
    const fragment = document.createDocumentFragment();
    confluenceBoard.style.setProperty("--column-count", String(puzzle.columns));
    confluenceBoard.style.setProperty("--row-count", String(puzzle.rows));
    confluenceBoard.classList.toggle("ledger-completed", puzzle.status === "complete");
    const spacer = document.createElement("span");
    spacer.className = "board-spacer";
    spacer.setAttribute("aria-hidden", "true");
    fragment.append(spacer);

    puzzle.definition.columnNames.forEach((name, column) => {
      const heading = document.createElement("div");
      heading.className = "column-heading";
      heading.style.gridColumn = String(column + 2);
      heading.style.gridRow = "1";
      heading.classList.add(columns[column].balanced ? "is-balanced" : "is-mismatched");
      if (newlyMatched.has(column)) heading.classList.add("just-balanced");
      const label = document.createElement("span");
      label.textContent = name;
      const total = document.createElement("strong");
      total.className = "column-sum";
      total.textContent = String(columns[column].sum);
      const target = document.createElement("span");
      target.className = "column-target";
      target.textContent = `TARGET ${columns[column].target}`;
      heading.append(label, total, target);
      fragment.append(heading);
    });

    for (let row = 0; row < puzzle.rows; row++) {
      const track = document.createElement("span");
      track.className = "track-label";
      track.style.gridColumn = "1";
      track.style.gridRow = String(row + 2);
      track.textContent = puzzle.definition.trackNames[row];
      fragment.append(track);
      for (let column = 0; column < puzzle.columns; column++) {
        const key = puzzle.cellKey(row, column);
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "canal-cell";
        cell.style.gridColumn = String(column + 2);
        cell.style.gridRow = String(row + 2);
        cell.dataset.row = String(row);
        cell.dataset.column = String(column);
        if (columns[column].balanced) cell.classList.add("balanced-column");
        if (newlyMatched.has(column)) cell.classList.add("just-balanced");
        if (noMatchCell && row === noMatchCell.row && column === noMatchCell.column) cell.classList.add("move-no-match");
        const obstacles = puzzle.getObstaclesAt(row, column);
        if (obstacles.some((obstacle) => obstacle.connection === "south" || obstacle.type === "blocked-junction")) {
          cell.classList.add("blocked-junction-cell");
        }
        if (obstacles.some((obstacle) => obstacle.connection !== "south" && obstacle.type !== "blocked-junction")) {
          cell.classList.add("edge-obstacle-cell");
        }
        if (puzzle.junctions.has(column)) {
          cell.classList.add("junction-cell");
          const junction = document.createElement("span");
          junction.className = "junction-dot";
          junction.setAttribute("aria-hidden", "true");
          cell.append(junction);
        }
        const current = document.createElement("span");
        current.className = "canal-current";
        current.setAttribute("aria-hidden", "true");
        current.style.animationDelay = `${-((row * 3 + column * 5) % 9) * 0.31}s`;
        cell.append(current);
        if ((row + column) % 3 === 0) {
          const ripple = document.createElement("span");
          ripple.className = "canal-ripple";
          ripple.setAttribute("aria-hidden", "true");
          ripple.style.animationDelay = `${-((row * 5 + column * 7) % 11) * 0.37}s`;
          cell.append(ripple);
        }
        if (reachable.has(key)) cell.classList.add("reachable");
        const beadId = puzzle.cells[row][column];
        let contentLabel;
        if (beadId) {
          const bead = puzzle.beads.get(beadId);
          contentLabel = `bead value ${bead.value}`;
          cell.setAttribute("aria-pressed", String(selected?.id === beadId));
          if (selected?.id === beadId) cell.classList.add("selected");
          const counter = document.createElement("span");
          counter.className = `bead-counter bead-v${bead.value}`;
          counter.textContent = String(bead.value);
          counter.setAttribute("aria-hidden", "true");
          cell.append(counter);
        } else {
          contentLabel = `empty${reachable.has(key) ? ", reachable" : ""}`;
          if (selected && !reachable.has(key)) cell.classList.add("blocked-destination");
        }
        if (obstacles.length) {
          contentLabel += `; ${obstacles.map((obstacle) => `${obstacle.label} blocks the ${obstacle.connectionLabel}`).join(", ")}`;
          for (const obstacle of obstacles) {
            const marker = document.createElement("span");
            marker.className = `canal-obstacle-marker obstacle-${obstacle.type}`;
            marker.dataset.obstacleId = obstacle.id;
            marker.title = `${obstacle.label} · ${obstacle.connectionLabel}`;
            marker.setAttribute("aria-hidden", "true");
            cell.append(marker);
          }
        }
        cell.setAttribute("aria-label", `${puzzle.definition.trackNames[row]}, ${puzzle.definition.columnNames[column]}, ${contentLabel}`);
        fragment.append(cell);
      }
    }
    confluenceBoard.replaceChildren(fragment);
    if (focusCell) {
      confluenceBoard.querySelector(`[data-row="${focusCell.row}"][data-column="${focusCell.column}"]`)?.focus();
    }
  }

  function handlePuzzleEvents(events) {
    for (const event of events) {
      if (event.type === "selected" || event.type === "deselected") {
        $("puzzle-feedback").textContent = event.type === "selected"
          ? "Choose a glowing empty slot, or drag this bead to it."
          : "Select a bead, then choose an open canal slot.";
        $("puzzle-feedback").classList.remove("is-warning");
        $("puzzle-feedback").classList.remove("is-success");
        $("puzzle-feedback").classList.remove("is-mismatch", "is-refund", "is-blocked");
        const bead = puzzle.beads.get(event.beadId);
        renderPuzzleBoard({ row: bead.row, column: bead.column });
        playSound(event.type === "selected" ? "select" : "deselect");
      } else if (event.type === "blocked" || event.type === "hint") {
        $("puzzle-feedback").textContent = event.message;
        $("puzzle-feedback").classList.remove("is-success");
        $("puzzle-feedback").classList.remove("is-mismatch", "is-refund");
        $("puzzle-feedback").classList.add("is-warning");
        $("puzzle-feedback").classList.toggle("is-blocked", event.type === "blocked");
        if (event.type === "blocked") {
          const blockedCell = confluenceBoard.querySelector(`[data-row="${event.row}"][data-column="${event.column}"]`);
          playVisualEffect(blockedCell, "blocked-attempt");
          playVisualEffect($("puzzle-feedback"), "blocked-feedback");
          const floodgateBlocksRoute = puzzle.getObstaclesAt(event.row, event.column)
            .some((obstacle) => obstacle.type === "floodgate");
          playSound(floodgateBlocksRoute ? "gate" : "blocked");
        } else {
          playSound("click");
        }
      } else if (event.type === "moved") {
        const matchedNames = event.matchedColumns.map((column) => puzzle.definition.columnNames[column]);
        const refundNames = event.refundedColumns.map((column) => puzzle.definition.columnNames[column]);
        const allBalanced = event.columnStatus.every(({ balanced }) => balanced);
        const groupProgress = getTargetGroupProgress(event.columnStatus);
        const previousGroups = new Map([...$("target-group-progress").children].map((item) => [
          item.dataset.targetGroup,
          item.classList.contains("is-complete")
        ]));
        const completedGroups = groupProgress
          .filter(({ name, complete }) => complete && !previousGroups.get(name))
          .map(({ name }) => name);
        const matchMessage = matchedNames.length
          ? `Exact match! ${matchedNames.join(", ")} balanced.`
          : "Bead moved. No new targets balanced yet.";
        const groupMessage = groupProgress.length
          ? ` ${groupProgress.map(({ name, balanced, total }) => `${name} ${balanced}/${total}`).join(" · ")} targets.`
          : "";
        const completionMessage = allBalanced ? " The ledger is balanced!" : "";
        const refundMessage = refundNames.length
          ? ` ${refundNames.length} move${refundNames.length === 1 ? "" : "s"} refunded.`
          : "";
        $("puzzle-feedback").textContent = `${matchMessage}${refundMessage}${groupMessage}${completionMessage}`;
        $("puzzle-feedback").classList.remove("is-warning");
        $("puzzle-feedback").classList.remove("is-mismatch", "is-refund", "is-blocked");
        $("puzzle-feedback").classList.toggle("is-success", matchedNames.length > 0 || allBalanced);
        $("puzzle-feedback").classList.toggle("is-mismatch", !matchedNames.length && !allBalanced);
        $("puzzle-feedback").classList.toggle("is-refund", refundNames.length > 0);
        if (refundNames.length) playVisualEffect($("puzzle-feedback"), "refund-feedback");
        else if (matchedNames.length) playVisualEffect($("puzzle-feedback"), "exact-feedback");
        else playVisualEffect($("puzzle-feedback"), "incorrect-feedback");
        const route = event.path.map(({ row, column }) => {
          const cell = confluenceBoard.querySelector(`[data-row="${row}"][data-column="${column}"]`);
          if (!cell) return null;
          const rect = cell.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }).filter(Boolean);
        renderPuzzleBoard(event.to, event.matchedColumns, !matchedNames.length && !allBalanced ? event.to : null);
        const destination = confluenceBoard.querySelector(`[data-row="${event.to.row}"][data-column="${event.to.column}"] .bead-counter`);
        animateBeadAlongRoute(destination, route);
        updatePuzzleDashboard(event.matchedColumns, completedGroups, refundNames.length > 0);
        valveCount.textContent = `${String(puzzle.movesRemaining).padStart(2, "0")} / ${String(puzzle.definition.moveLimit).padStart(2, "0")}`;
        if (matchedNames.length) playSound("match");
        else playSound("bead");
        if (refundNames.length) playSound("refund");
      } else if (event.type === "timer") {
        $("puzzle-timer").textContent = formatClock(event.seconds);
        updateBudgetIndicators();
        if (event.seconds === 20 || event.seconds === 10) playSound("warning");
      } else if (event.type === "complete") {
        showPuzzleOutcome("complete", () => {
          recordPuzzleScore();
          playSound("victory");
        });
      } else if (event.type === "failed") {
        $("ledger-status").textContent = "LEDGER UNSETTLED";
        playSound("failure");
        showPuzzleOutcome("failed");
      }
    }
  }

  function animateBeadAlongRoute(bead, route) {
    if (!bead || typeof bead.animate !== "function" || route.length < 2 || motionPreference.matches) return;
    const destination = bead.getBoundingClientRect();
    const destinationPoint = { x: destination.left + destination.width / 2, y: destination.top + destination.height / 2 };
    const keyframes = route.map((point, index) => ({
      transform: `translate(${point.x - destinationPoint.x}px, ${point.y - destinationPoint.y}px)`,
      offset: index / (route.length - 1),
      easing: "ease-in-out"
    }));
    const animation = bead.animate(keyframes, {
      duration: Math.min(520, Math.max(160, (route.length - 1) * 70)),
      fill: "none"
    });
    beadMoveAnimations.add(animation);
    const finish = () => {
      if (!beadMoveAnimations.delete(animation)) return;
      if (beadMoveAnimations.size) return;
      const outcome = queuedPuzzleOutcome;
      queuedPuzzleOutcome = null;
      if (outcome) outcome();
    };
    animation.onfinish = finish;
    animation.oncancel = finish;
  }

  function showPuzzleOutcome(kind, beforeReveal = null) {
    const reveal = () => {
      if (beforeReveal) beforeReveal();
      showOverlay(kind);
    };
    if (beadMoveAnimations.size) queuedPuzzleOutcome = reveal;
    else reveal();
  }

  function cancelBeadAnimation() {
    queuedPuzzleOutcome = null;
    const animations = [...beadMoveAnimations];
    beadMoveAnimations.clear();
    for (const animation of animations) {
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
    }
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
    const elapsed = previousTime ? Math.max(0, (time - previousTime) / 1000) : 0;
    const dt = Math.min(elapsed, 0.05);
    previousTime = time;
    if (!motionPreference.matches) animationTime += dt;
    if (started && !paused && !tutorialOpen && overlay.hidden) {
      if (activeMode === "puzzle") {
        handlePuzzleEvents(puzzle.update(elapsed));
      } else {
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
              celebrationStartedAt = animationTime;
              recordLevelScore();
              playSound("victory");
              showOverlay("complete");
            }
          }
        } else {
          updateContext();
        }
      }
    }
    if (mainMenu.hidden) {
      if (activeMode === "action") draw();
    } else {
      drawMenuBackground(time);
    }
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
    const seconds = motionPreference.matches ? 0 : time / 1000;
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
    drawEnvironmentalParticles();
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
    const opening = game.status === "complete" && celebrationStartedAt !== null
      ? Math.min(1, Math.max(0, (animationTime - celebrationStartedAt) / 0.9))
      : 0;
    const lift = opening > 0
      ? (1 - (1 - opening) * (1 - opening) * (1 - opening)) * 24
      : Math.sin(animationTime * 2 + x * 0.02) * 0.7;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = "rgba(41, 58, 52, .45)";
    ctx.fillRect(0, 8, 52, 83);
    ctx.fillStyle = "#a99a74";
    ctx.fillRect(0, 3, 8, 90);
    ctx.fillRect(44, 3, 8, 90);
    ctx.save();
    ctx.translate(0, -lift);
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
    ctx.restore();
    drawWheel(49, 18, 9, animationTime * .15 + opening * Math.PI * 1.6);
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
      drawWaterRipples(pool, top);
    }
  }

  function drawWaterRipples(pool, top) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(pool.x, top - 4, pool.width, 22);
    ctx.clip();
    for (let ripple = 0; ripple < 3; ripple++) {
      const progress = (animationTime * 0.38 + ripple / 3) % 1;
      const x = pool.x + ((animationTime * (7 + ripple * 2) + ripple * 23) % pool.width);
      ctx.globalAlpha = (1 - progress) * 0.42;
      ctx.strokeStyle = "#d9f4d8";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, top + 4 + ripple * 4, 3 + progress * 13, 1 + progress * 2, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnvironmentalParticles() {
    for (let particle = 0; particle < 18; particle++) {
      const x = (animationTime * (3 + particle % 4) + particle * 71) % 980 - 10;
      const y = 90 + (particle * 67) % 310 - animationTime * (1 + particle % 3) % 55;
      const opacity = 0.12 + ((Math.sin(animationTime * 1.4 + particle) + 1) * 0.08);
      ctx.fillStyle = `rgba(255, 242, 205, ${opacity})`;
      ctx.beginPath();
      ctx.arc(x, y, particle % 5 === 0 ? 1.7 : 1, 0, Math.PI * 2);
      ctx.fill();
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
    if (tutorialOpen) return;
    if (!started || (activeMode === "puzzle" ? puzzle.status !== "playing" : game.status !== "playing")) return;
    paused = !paused;
    if (paused) showOverlay("paused");
    else overlay.hidden = true;
    syncHud();
    playSound("click");
  }

  confluenceBoard.addEventListener("click", (event) => {
    if (tutorialOpen) return;
    if (suppressNextBoardClick) {
      suppressNextBoardClick = false;
      window.clearTimeout(suppressClickTimer);
      return;
    }
    const obstacleMarker = event.target.closest(".canal-obstacle-marker");
    if (obstacleMarker) {
      const obstacle = puzzle.obstacles.find(({ id }) => id === obstacleMarker.dataset.obstacleId);
      if (obstacle) {
        $("puzzle-feedback").textContent = obstacle.description;
        $("puzzle-feedback").classList.remove("is-success");
        $("puzzle-feedback").classList.add("is-warning");
        $("puzzle-feedback").classList.add("is-blocked");
        playVisualEffect(obstacleMarker, "obstacle-warning");
        playVisualEffect($("puzzle-feedback"), "blocked-feedback");
        playSound(obstacle.type === "floodgate" ? "gate" : "blocked");
      }
      return;
    }
    const cell = event.target.closest(".canal-cell");
    if (!cell || activeMode !== "puzzle") return;
    handlePuzzleEvents(puzzle.interact(Number(cell.dataset.row), Number(cell.dataset.column)));
  });

  confluenceBoard.addEventListener("pointerdown", (event) => {
    if (tutorialOpen || activeMode !== "puzzle" || puzzle.status !== "playing" || event.button !== 0 || event.isPrimary === false) return;
    const cell = event.target.closest(".canal-cell");
    if (!cell) return;
    const row = Number(cell.dataset.row);
    const column = Number(cell.dataset.column);
    const beadId = puzzle.cells[row][column];
    if (!beadId) return;
    dragPointer = { pointerId: event.pointerId, beadId, row, column, x: event.clientX, y: event.clientY };
  });

  window.addEventListener("pointerup", (event) => {
    const drag = dragPointer;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragPointer = null;
    if (tutorialOpen || activeMode !== "puzzle" || puzzle.status !== "playing") return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 12) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".canal-cell");
    if (!target || !confluenceBoard.contains(target)) return;
    const row = Number(target.dataset.row);
    const column = Number(target.dataset.column);
    if (row === drag.row && column === drag.column) return;

    event.preventDefault();
    suppressNextBoardClick = true;
    window.clearTimeout(suppressClickTimer);
    suppressClickTimer = window.setTimeout(() => { suppressNextBoardClick = false; }, 0);

    if (puzzle.cells[row][column]) {
      if (puzzle.selectedBeadId !== puzzle.cells[row][column]) {
        handlePuzzleEvents(puzzle.interact(row, column));
      }
      return;
    }
    if (puzzle.selectedBeadId !== drag.beadId) {
      handlePuzzleEvents(puzzle.interact(drag.row, drag.column));
    }
    handlePuzzleEvents(puzzle.interact(row, column));
  });

  window.addEventListener("pointercancel", (event) => {
    if (dragPointer?.pointerId === event.pointerId) dragPointer = null;
  });

  window.addEventListener("keydown", (event) => {
    const code = event.code;
    if (tutorialOpen) {
      if (code === "Escape") closeTutorial();
      else if (code === "ArrowRight") $("tutorial-next").click();
      else if (code === "ArrowLeft") $("tutorial-back").click();
      if (["Escape", "ArrowRight", "ArrowLeft"].includes(code)) event.preventDefault();
      return;
    }
    if (activeMode === "action" && ["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(code)) event.preventDefault();
    if (code === "Escape" || code === "KeyP") {
      togglePause();
      return;
    }
    if (code === "KeyR" && started) {
      if (activeMode === "puzzle") {
        cancelBeadAnimation();
        puzzle.restart();
      }
      else game.restart();
      syncHud();
      if (activeMode === "puzzle") renderPuzzleBoard();
    }
    if (activeMode === "action" && started && game.status === "playing" && !keys.has(code)) {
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
      if (activeMode === "action" && started && game.status === "playing") {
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
    if (tutorialOpen) return;
    if (activeMode === "puzzle") {
      cancelBeadAnimation();
      puzzle.restart();
      renderPuzzleBoard();
    } else {
      game.restart();
    }
    started = true;
    paused = false;
    deathsAtLevelStart = game.deaths;
    overlay.hidden = true;
    syncHud();
    playSound("click");
  });
  $("pause-button").addEventListener("click", togglePause);
  $("game-sound-button").addEventListener("click", toggleMute);
  $("return-menu-button").addEventListener("click", returnToMainMenu);
  $("tutorial-button").addEventListener("click", () => {
    showTutorial(true);
    playSound("click");
  });
  $("tutorial-skip").addEventListener("click", () => closeTutorial());
  $("tutorial-back").addEventListener("click", () => {
    if (tutorialStepIndex > 0) {
      tutorialStepIndex -= 1;
      renderTutorialStep();
    }
  });
  $("tutorial-replay").addEventListener("click", playTutorialDemo);
  tutorialNextButton.addEventListener("click", () => {
    if (tutorialStepIndex < tutorialSteps.length - 1) {
      tutorialStepIndex += 1;
      renderTutorialStep();
    } else {
      closeTutorial();
    }
  });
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
    toggleMute();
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
