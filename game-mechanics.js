(() => {
  const PLAYER_WIDTH = 30;
  const PLAYER_HEIGHT = 42;
  const GRAVITY = 1550;
  const MOVE_SPEED = 245;
  const JUMP_SPEED = 565;
  const INTERACT_DISTANCE = 78;
  const OBSTACLE_LABELS = {
    floodgate: "Closed floodgate",
    silt: "Silted canal",
    restricted: "Restricted waterway",
    "blocked-junction": "Blocked junction"
  };

  class AqueductGame {
    constructor(levels, world) {
      this.levels = levels;
      this.world = world;
      this.unlockedLevel = 0;
      this.deaths = 0;
      this.loadLevel(0);
    }

    loadLevel(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.unlockedLevel + 1 || index >= this.levels.length) {
        return false;
      }
      this.levelIndex = index;
      this.level = this.levels[index];
      this.valves = this.level.valves.map(() => false);
      this.status = "playing";
      this.respawn();
      return true;
    }

    restart() {
      this.valves.fill(false);
      this.status = "playing";
      this.respawn();
    }

    respawn() {
      const spawn = this.level.spawn;
      this.player = {
        x: spawn.x,
        y: spawn.y,
        vx: 0,
        vy: 0,
        grounded: this.level.platforms.some((platform) =>
          spawn.y + PLAYER_HEIGHT === platform.y &&
          spawn.x + PLAYER_WIDTH > platform.x &&
          spawn.x < platform.x + platform.width
        )
      };
    }

    get gateOpen() {
      return this.valves.every(Boolean);
    }

    getNearbyValve() {
      const px = this.player.x + PLAYER_WIDTH / 2;
      const py = this.player.y + PLAYER_HEIGHT / 2;
      let nearest = -1;
      let nearestDistance = INTERACT_DISTANCE;
      this.level.valves.forEach((item, index) => {
        if (this.valves[index]) return;
        const distance = Math.hypot(item.x - px, item.y - py);
        if (distance < nearestDistance) {
          nearest = index;
          nearestDistance = distance;
        }
      });
      return nearest;
    }

    update(delta, input) {
      if (this.status !== "playing") return [];
      const events = [];
      const dt = Math.min(delta, 1 / 30);
      const player = this.player;
      const previousBottom = player.y + PLAYER_HEIGHT;

      const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const targetSpeed = direction * MOVE_SPEED;
      player.vx += (targetSpeed - player.vx) * Math.min(1, dt * 13);
      if (!direction && Math.abs(player.vx) < 8) player.vx = 0;
      player.x = Math.max(0, Math.min(this.world.width - PLAYER_WIDTH, player.x + player.vx * dt));

      if (input.jumpPressed && player.grounded) {
        player.vy = -JUMP_SPEED;
        player.grounded = false;
      }
      player.vy = Math.min(900, player.vy + GRAVITY * dt);
      player.y += player.vy * dt;
      player.grounded = false;

      if (player.vy >= 0) {
        const bottom = player.y + PLAYER_HEIGHT;
        for (const platform of this.level.platforms) {
          const overlapsX = player.x + PLAYER_WIDTH > platform.x && player.x < platform.x + platform.width;
          if (overlapsX && previousBottom <= platform.y && bottom >= platform.y) {
            player.y = platform.y - PLAYER_HEIGHT;
            player.vy = 0;
            player.grounded = true;
            break;
          }
        }
      }

      if (!this.gateOpen && player.x + PLAYER_WIDTH > this.level.gateX) {
        player.x = this.level.gateX - PLAYER_WIDTH;
        player.vx = 0;
      }

      const touchingWater = this.level.water.some((pool) =>
        player.x + PLAYER_WIDTH > pool.x &&
        player.x < pool.x + pool.width &&
        player.y + PLAYER_HEIGHT > this.world.groundY + 2
      );
      if (touchingWater || player.y > this.world.height + 70) {
        this.deaths += 1;
        this.respawn();
        events.push({ type: "fall", deaths: this.deaths });
        return events;
      }

      if (input.interactPressed) {
        const valveIndex = this.getNearbyValve();
        if (valveIndex !== -1) {
          this.valves[valveIndex] = true;
          events.push({
            type: "valve",
            name: this.level.valves[valveIndex].name,
            count: this.valves.filter(Boolean).length,
            total: this.valves.length
          });
        }
      }

      if (this.gateOpen && player.x + PLAYER_WIDTH >= this.level.exitX) {
        this.status = "complete";
        this.unlockedLevel = Math.min(this.levels.length - 1, Math.max(this.unlockedLevel, this.levelIndex + 1));
        events.push({ type: "complete", levelIndex: this.levelIndex });
      }
      return events;
    }
  }

  class ConfluencePuzzle {
    constructor(levels) {
      this.levels = levels;
      this.unlockedLevel = 0;
      this.loadLevel(0);
    }

    loadLevel(index, unlockedLevel = this.unlockedLevel) {
      if (!Number.isInteger(index) || index < 0 || index > unlockedLevel || index >= this.levels.length) return false;
      const puzzle = this.levels[index].puzzle;
      this.levelIndex = index;
      this.definition = puzzle;
      this.rows = puzzle.trackNames.length;
      this.columns = puzzle.columnNames.length;
      this.targets = [...puzzle.targets];
      const configuredObstacles = puzzle.obstacles || [];
      const legacyObstacles = (puzzle.blockedEdges || []).map(({ row, column }, edgeIndex) => ({
        id: `legacy-edge-${edgeIndex}`,
        type: "restricted",
        row,
        column,
        connection: "east"
      }));
      this.obstacles = [...configuredObstacles, ...legacyObstacles].map((obstacle, index) => {
        const label = obstacle.label || OBSTACLE_LABELS[obstacle.type] || OBSTACLE_LABELS.restricted;
        const connectionLabel = obstacle.connection === "south" || obstacle.type === "blocked-junction"
          ? "vertical junction"
          : "eastbound canal";
        return {
          ...obstacle,
          id: obstacle.id || `obstacle-${index}`,
          label,
          connectionLabel,
          description: obstacle.description || `${label} blocks the ${connectionLabel}. Follow an open route instead.`
        };
      });
      this.blockedEdges = new Set();
      this.blockedJunctions = new Set();
      for (const obstacle of this.obstacles) {
        if (obstacle.connection === "south" || obstacle.type === "blocked-junction") {
          this.blockedJunctions.add(`${obstacle.row}:${obstacle.column}`);
        } else {
          this.blockedEdges.add(`${obstacle.row}:${obstacle.column}`);
        }
      }
      this.junctions = new Set(puzzle.junctions);
      this.beads = new Map(puzzle.beads.map((bead) => [bead.id, { ...bead }]));
      this.cells = Array.from({ length: this.rows }, () => Array(this.columns).fill(null));
      for (const bead of this.beads.values()) this.cells[bead.row][bead.column] = bead.id;
      this.claimedTargetRefunds = new Set();
      this.getColumnStatus().forEach(({ balanced }, column) => {
        if (balanced) this.claimedTargetRefunds.add(column);
      });
      this.movesRemaining = puzzle.moveLimit;
      this.timeRemaining = puzzle.timeLimit;
      this.displayedSeconds = Math.ceil(puzzle.timeLimit);
      this.score = 0;
      this.scoreBreakdown = { exactMatches: 0, completion: 0, moveEfficiency: 0, timeRemaining: 0 };
      this.completionTime = 0;
      this.stars = 0;
      this.moveCount = 0;
      this.selectedBeadId = null;
      this.status = "playing";
      this.unlockedLevel = Math.max(this.unlockedLevel, unlockedLevel);
      return true;
    }

    getColumnSums() {
      return Array.from({ length: this.columns }, (_, column) => {
        let sum = 0;
        for (let row = 0; row < this.rows; row++) {
          const beadId = this.cells[row][column];
          if (beadId) sum += this.beads.get(beadId).value;
        }
        return sum;
      });
    }

    getColumnStatus() {
      return this.getColumnSums().map((sum, index) => ({
        sum,
        target: this.targets[index],
        balanced: sum === this.targets[index]
      }));
    }

    getSelectedBead() {
      return this.selectedBeadId ? this.beads.get(this.selectedBeadId) : null;
    }

    getObstaclesAt(row, column) {
      return this.obstacles.filter((obstacle) => obstacle.row === row && obstacle.column === column);
    }

    getReachableCells() {
      const bead = this.getSelectedBead();
      if (!bead) return new Set();
      const reachable = this.getReachablePaths();
      reachable.delete(this.cellKey(bead.row, bead.column));
      return new Set(reachable.keys());
    }

    getReachablePath(row, column) {
      const bead = this.getSelectedBead();
      if (!bead) return null;
      const origin = this.cellKey(bead.row, bead.column);
      const destination = this.cellKey(row, column);
      const paths = this.getReachablePaths();
      if (!paths.has(destination) || destination === origin) return null;
      const path = [];
      let current = destination;
      while (current !== null) {
        const [pathRow, pathColumn] = current.split(":").map(Number);
        path.push({ row: pathRow, column: pathColumn });
        current = paths.get(current);
      }
      return path.reverse();
    }

    getReachablePaths() {
      const bead = this.getSelectedBead();
      if (!bead) return new Map();
      const origin = this.cellKey(bead.row, bead.column);
      const previous = new Map([[origin, null]]);
      const queue = [[bead.row, bead.column]];
      for (let head = 0; head < queue.length; head++) {
        const [row, column] = queue[head];
        const from = this.cellKey(row, column);
        const horizontal = [
          [row, column - 1, Math.min(column, column - 1)],
          [row, column + 1, column]
        ];
        for (const [nextRow, nextColumn, edgeColumn] of horizontal) {
          if (nextColumn < 0 || nextColumn >= this.columns || this.blockedEdges.has(`${row}:${edgeColumn}`)) continue;
          this.visitCell(nextRow, nextColumn, from, previous, queue);
        }
        if (this.junctions.has(column)) {
          if (row > 0 && !this.blockedJunctions.has(`${row - 1}:${column}`)) {
            this.visitCell(row - 1, column, from, previous, queue);
          }
          if (row < this.rows - 1 && !this.blockedJunctions.has(`${row}:${column}`)) {
            this.visitCell(row + 1, column, from, previous, queue);
          }
        }
      }
      return previous;
    }

    visitCell(row, column, from, previous, queue) {
      if (row < 0 || row >= this.rows || column < 0 || column >= this.columns) return;
      const key = this.cellKey(row, column);
      if (previous.has(key) || this.cells[row][column]) return;
      previous.set(key, from);
      queue.push([row, column]);
    }

    interact(row, column) {
      if (this.status !== "playing") return [];
      if (row < 0 || row >= this.rows || column < 0 || column >= this.columns) return [];
      const beadId = this.cells[row][column];
      if (beadId) {
        this.selectedBeadId = this.selectedBeadId === beadId ? null : beadId;
        return [{ type: this.selectedBeadId ? "selected" : "deselected", beadId }];
      }

      const bead = this.getSelectedBead();
      if (!bead) return [{ type: "hint", message: "Select a bead to trace its canal." }];
      const path = this.getReachablePath(row, column);
      if (!path) {
        return [{ type: "blocked", row, column, message: "That route is blocked. Follow the open canal or a junction." }];
      }

      const previousColumnStatus = this.getColumnStatus();
      const from = { row: bead.row, column: bead.column };
      this.cells[from.row][from.column] = null;
      this.cells[row][column] = bead.id;
      bead.row = row;
      bead.column = column;
      this.selectedBeadId = null;
      this.movesRemaining -= 1;
      this.moveCount += 1;

      const columnStatus = this.getColumnStatus();
      const sums = columnStatus.map(({ sum }) => sum);
      const matchedColumns = [];
      const refundedColumns = [];
      columnStatus.forEach(({ balanced }, index) => {
        if (!previousColumnStatus[index].balanced && balanced) {
          matchedColumns.push(index);
          if (!this.claimedTargetRefunds.has(index)) {
            this.claimedTargetRefunds.add(index);
            this.movesRemaining += 1;
            refundedColumns.push(index);
            this.score += this.definition.scoring.exactMatch;
            this.scoreBreakdown.exactMatches += this.definition.scoring.exactMatch;
          }
        }
      });
      const events = [{ type: "moved", beadId, from, to: { row, column }, path, sums, columnStatus, matchedColumns, refundedColumns }];
      if (columnStatus.every(({ balanced }) => balanced)) {
        this.status = "complete";
        const scoring = this.definition.scoring;
        const moveEfficiency = Math.min(this.definition.moveLimit, Math.max(0, this.movesRemaining));
        this.scoreBreakdown.completion = scoring.completion;
        this.scoreBreakdown.moveEfficiency = Math.floor(scoring.moveBonus * moveEfficiency / this.definition.moveLimit);
        this.scoreBreakdown.timeRemaining = Math.floor(scoring.timeBonus * this.timeRemaining / this.definition.timeLimit);
        this.score += this.scoreBreakdown.completion +
          this.scoreBreakdown.moveEfficiency +
          this.scoreBreakdown.timeRemaining;
        this.completionTime = Math.max(0, this.definition.timeLimit - this.timeRemaining);
        this.stars = this.score >= scoring.starThresholds[2] ? 3 :
          this.score >= scoring.starThresholds[1] ? 2 : 1;
        events.push({
          type: "complete",
          score: this.score,
          stars: this.stars,
          remainingMoves: this.movesRemaining,
          completionTime: this.completionTime,
          scoreBreakdown: { ...this.scoreBreakdown },
          levelIndex: this.levelIndex
        });
      } else if (this.movesRemaining <= 0) {
        this.status = "failed";
        events.push({ type: "failed", reason: "moves" });
      }
      return events;
    }

    update(delta) {
      if (this.status !== "playing") return [];
      this.timeRemaining = Math.max(0, this.timeRemaining - Math.max(0, delta));
      const seconds = Math.ceil(this.timeRemaining);
      if (seconds <= 0) {
        this.displayedSeconds = 0;
        this.status = "failed";
        return [{ type: "timer", seconds: 0 }, { type: "failed", reason: "time" }];
      }
      if (seconds !== this.displayedSeconds) {
        this.displayedSeconds = seconds;
        return [{ type: "timer", seconds }];
      }
      return [];
    }

    isSolved() {
      return this.getColumnStatus().every(({ balanced }) => balanced);
    }

    cellKey(row, column) {
      return `${row}:${column}`;
    }

    restart() {
      this.loadLevel(this.levelIndex, this.unlockedLevel);
    }
  }

  window.AqueductGame = AqueductGame;
  window.ConfluencePuzzle = ConfluencePuzzle;
})();
