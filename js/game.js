
    const SIZE = 4;
    const WIN_VALUE = 2048;
    const BEST_SCORE_KEY = "web-2048-best-score";
    const SOUND_KEY = "web-2048-sound-on";

    const boardElement = document.getElementById("board");
    const scoreElement = document.getElementById("score");
    const bestScoreElement = document.getElementById("best-score");
    const overlay = document.getElementById("overlay");
    const overlayTitle = document.getElementById("overlay-title");
    const overlayMessage = document.getElementById("overlay-message");
    const continueButton = document.getElementById("continue-game");
    const overlayHint = document.getElementById("overlay-hint");
    const newGameButton = document.getElementById("new-game");
    const restartGameButton = document.getElementById("restart-game");
    const soundToggle = document.getElementById("sound-toggle");

    // ---------- 音频管理器（Web Audio API 程序化合成，零依赖零素材文件）----------
    const AudioManager = {
      ctx: null,
      masterGain: null,
      isMuted: localStorage.getItem(SOUND_KEY) === "off",

      ensure() {
        if (!this.ctx) {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx) return false; // 旧浏览器不支持
          this.ctx = new Ctx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = this.isMuted ? 0 : 0.55;
          this.masterGain.connect(this.ctx.destination);
        }
        // 用户可能在页面加载后才首次交互，此时 Context 可能还处于 suspended
        if (this.ctx.state === "suspended") {
          this.ctx.resume();
        }
        return true;
      },

      toggle() {
        this.isMuted = !this.isMuted;
        localStorage.setItem(SOUND_KEY, this.isMuted ? "off" : "on");
        if (this.masterGain) {
          this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.55, this.ctx.currentTime, 0.01);
        }
        return this.isMuted;
      },

      // 通用：播放一个振荡器音符
      tone(freq, duration = 0.15, type = "sine", volume = 0.3) {
        if (!this.ensure() || this.isMuted) return;
        const ctx = this.ctx;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        // 音量包络：快速 attack + 自然 decay，避免爆音和金属感
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(volume, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain).connect(this.masterGain);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      },

      // 扫频音效（滑音）
      sweep(fromFreq, toFreq, duration = 0.35, type = "sawtooth", volume = 0.25) {
        if (!this.ensure() || this.isMuted) return;
        const ctx = this.ctx;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        const now = ctx.currentTime;
        osc.frequency.setValueAtTime(fromFreq, now);
        osc.frequency.exponentialRampToValueAtTime(toFreq, now + duration);
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain).connect(this.masterGain);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      },

      // 同时弹多个音（和弦）
      chord(freqs, duration = 0.45, type = "triangle", volume = 0.22) {
        if (!this.ensure() || this.isMuted) return;
        freqs.forEach(f => this.tone(f, duration, type, volume));
      }
    };

    // 映射表：合并到的值 → 音调（指数增长，值越大调越高，给人"升级"的成就感）
    const MERGE_PITCH = {
      4: 300, 8: 360, 16: 430, 32: 510, 64: 610,
      128: 720, 256: 860, 512: 1020, 1024: 1220, 2048: 1460
    };

    function playMergeSound(mergedValue) {
      const base = MERGE_PITCH[mergedValue] || Math.min(1600, 280 * Math.pow(1.18, Math.log2(mergedValue / 2)));
      AudioManager.tone(base, 0.18, "triangle", 0.35);
      // 高值合并叠加一个泛音，更丰满
      if (mergedValue >= 128) {
        setTimeout(() => AudioManager.tone(base * 1.5, 0.12, "sine", 0.18), 60);
      }
    }

    function playMoveSound() {
      AudioManager.tone(220, 0.06, "square", 0.12);
    }

    function playNewTileSound() {
      AudioManager.tone(880, 0.08, "sine", 0.15);
      setTimeout(() => AudioManager.tone(1320, 0.08, "sine", 0.1), 40);
    }

    function playWinSound() {
      // 上行琶音 C5 → E5 → G5 → C6
      AudioManager.chord([523.25, 659.25, 783.99, 1046.5], 0.55, "triangle", 0.28);
    }

    function playLoseSound() {
      // 下行滑音 + 低音垫底
      AudioManager.sweep(400, 120, 0.55, "sawtooth", 0.22);
      setTimeout(() => AudioManager.tone(90, 0.5, "sine", 0.18), 40);
    }

    function playButtonSound() {
      AudioManager.tone(660, 0.05, "square", 0.15);
    }

    // ---------- 游戏状态 ----------
    let board = [];
    let score = 0;
    let bestScore = Number.parseInt(localStorage.getItem(BEST_SCORE_KEY), 10) || 0;
    let won = false;
    let gameOver = false;
    let newTiles = new Set();
    let mergedTiles = new Set();
    let touchStart = null;
    let lastMergeValue = 0; // 记录本轮最大合并值，用于音效

    function startGame() {
      board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
      score = 0;
      won = false;
      gameOver = false;
      newTiles.clear();
      mergedTiles.clear();
      lastMergeValue = 0;
      boardElement.classList.remove("celebrate", "gameover", "moved");
      overlay.classList.add("hidden");
      overlayHint.textContent = "";
      addRandomTile();
      addRandomTile();
      render();
      AudioManager.ensure();
    }

    function addRandomTile() {
      const emptyCells = [];
      board.forEach((row, rowIndex) => {
        row.forEach((value, columnIndex) => {
          if (value === 0) emptyCells.push([rowIndex, columnIndex]);
        });
      });

      if (emptyCells.length === 0) return;
      const [row, column] = emptyCells[Math.floor(Math.random() * emptyCells.length)];
      board[row][column] = Math.random() < 0.9 ? 2 : 4;
      newTiles.add(row * SIZE + column);
    }

    function getPosition(line, offset, direction) {
      if (direction === "left") return [line, offset];
      if (direction === "right") return [line, SIZE - 1 - offset];
      if (direction === "up") return [offset, line];
      return [SIZE - 1 - offset, line];
    }

    function collapseLine(values) {
      const numbers = values.filter(value => value !== 0);
      const result = [];
      const mergedOffsets = [];
      let gained = 0;

      for (let index = 0; index < numbers.length; index++) {
        if (numbers[index] === numbers[index + 1]) {
          const mergedValue = numbers[index] * 2;
          result.push(mergedValue);
          mergedOffsets.push(result.length - 1);
          gained += mergedValue;
          index++;
        } else {
          result.push(numbers[index]);
        }
      }

      while (result.length < SIZE) result.push(0);
      return { result, mergedOffsets, gained };
    }

    function move(direction) {
      if (gameOver || !overlay.classList.contains("hidden")) return;

      AudioManager.ensure();

      const previousBoard = board.flat().join(",");
      let gained = 0;
      newTiles.clear();
      mergedTiles.clear();
      lastMergeValue = 0;

      for (let line = 0; line < SIZE; line++) {
        const values = [];
        for (let offset = 0; offset < SIZE; offset++) {
          const [row, column] = getPosition(line, offset, direction);
          values.push(board[row][column]);
        }

        const collapsed = collapseLine(values);
        gained += collapsed.gained;
        if (collapsed.gained > 0) {
          lastMergeValue = Math.max(lastMergeValue, collapsed.result[collapsed.mergedOffsets[collapsed.mergedOffsets.length - 1]]);
        }

        for (let offset = 0; offset < SIZE; offset++) {
          const [row, column] = getPosition(line, offset, direction);
          board[row][column] = collapsed.result[offset];
          if (collapsed.mergedOffsets.includes(offset)) {
            mergedTiles.add(row * SIZE + column);
          }
        }
      }

      const boardChanged = previousBoard !== board.flat().join(",");
      if (!boardChanged) return;

      addRandomTile();
      const hadMerge = gained > 0;
      score += gained;
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
      }

      render();

      // 动画 + 音效反馈
      if (hadMerge) {
        playMergeSound(lastMergeValue || 4);
        // 分数卡片弹跳
        scoreElement.classList.remove("bump");
        // 强制重排让动画重新触发
        void scoreElement.offsetWidth;
        scoreElement.classList.add("bump");
      } else {
        playMoveSound();
        boardElement.classList.remove("moved");
        void boardElement.offsetWidth;
        boardElement.classList.add("moved");
      }
      playNewTileSound();

      const justWon = !won && board.flat().some(value => value >= WIN_VALUE);
      if (justWon) won = true;
      gameOver = !hasAvailableMoves();

      if (justWon) {
        boardElement.classList.add("celebrate");
        playWinSound();
        showOverlay("win");
        submitScore();
      } else if (gameOver) {
        boardElement.classList.add("gameover");
        playLoseSound();
        showOverlay("lose");
        submitScore();
      }
    }

    function hasAvailableMoves() {
      for (let row = 0; row < SIZE; row++) {
        for (let column = 0; column < SIZE; column++) {
          if (board[row][column] === 0) return true;
          if (column + 1 < SIZE && board[row][column] === board[row][column + 1]) return true;
          if (row + 1 < SIZE && board[row][column] === board[row + 1][column]) return true;
        }
      }
      return false;
    }

    function render() {
      const fragment = document.createDocumentFragment();
      board.forEach((row, rowIndex) => {
        row.forEach((value, columnIndex) => {
          const index = rowIndex * SIZE + columnIndex;
          const cell = document.createElement("div");
          cell.className = "cell";
          cell.setAttribute("role", "gridcell");
          cell.setAttribute("aria-label", value === 0 ? "空格" : String(value));

          if (value !== 0) {
            cell.textContent = value;
            cell.classList.add(value <= WIN_VALUE ? `tile-${value}` : "tile-super");
            if (newTiles.has(index)) cell.classList.add("new");
            if (mergedTiles.has(index)) cell.classList.add("merged");
          }
          fragment.appendChild(cell);
        });
      });

      boardElement.replaceChildren(fragment);
      scoreElement.textContent = score.toLocaleString("zh-CN");
      bestScoreElement.textContent = bestScore.toLocaleString("zh-CN");
      newTiles.clear();
      mergedTiles.clear();
    }

    function showOverlay(type) {
      const isWin = type === "win";
      overlayTitle.textContent = isWin ? "达成 2048！" : "游戏结束";
      overlayMessage.textContent = isWin
        ? `太棒了！当前得分 ${score.toLocaleString("zh-CN")}，还要继续挑战吗？`
        : `本局得分 ${score.toLocaleString("zh-CN")}，再来一次挑战更高分吧！`;
      continueButton.hidden = !isWin || gameOver;
      overlay.classList.remove("hidden");
    }

    // ---------- 自动上传分数（玩家无需填写任何信息）----------
    async function submitScore() {
      if (!window.Leaderboard || !window.Leaderboard.enabled) {
        overlayHint.textContent = "未连接排行榜，本局分数已保存在本机";
        return;
      }

      overlayHint.textContent = "正在上传分数…";
      const result = await window.Leaderboard.submit(score);
      if (overlay.classList.contains("hidden")) return; // 面板已关闭就不再更新

      if (result.ok) {
        overlayHint.textContent = `已上榜（${window.Leaderboard.getPlayerName()}）`;
      } else if (result.reason === "network") {
        overlayHint.textContent = "网络异常，本局分数暂未上传";
      } else {
        overlayHint.textContent = "分数上传失败，本局分数仍保存在本机";
      }
    }

    const keyDirections = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      w: "up", W: "up", s: "down", S: "down",
      a: "left", A: "left", d: "right", D: "right"
    };

    document.addEventListener("keydown", event => {
      const direction = keyDirections[event.key];
      if (!direction) return;
      event.preventDefault();
      move(direction);
    });

    boardElement.addEventListener("pointerdown", event => {
      AudioManager.ensure();
      if (event.pointerType === "mouse" && event.button !== 0) return;
      touchStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
      boardElement.setPointerCapture(event.pointerId);
    });

    boardElement.addEventListener("pointerup", event => {
      if (!touchStart || touchStart.id !== event.pointerId) return;
      const deltaX = event.clientX - touchStart.x;
      const deltaY = event.clientY - touchStart.y;
      touchStart = null;

      if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 28) return;
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        move(deltaX > 0 ? "right" : "left");
      } else {
        move(deltaY > 0 ? "down" : "up");
      }
    });

    boardElement.addEventListener("pointercancel", () => {
      touchStart = null;
    });

    // 首次用户手势时解锁 AudioContext（兼容严格的浏览器自动播放策略）
    function unlockAudio() {
      AudioManager.ensure();
      document.removeEventListener("click", unlockAudio);
      document.removeEventListener("keydown", unlockAudio);
      document.removeEventListener("pointerdown", unlockAudio);
    }
    document.addEventListener("click", unlockAudio, { once: true });
    document.addEventListener("keydown", unlockAudio, { once: true });
    document.addEventListener("pointerdown", unlockAudio, { once: true });

    newGameButton.addEventListener("click", () => {
      playButtonSound();
      startGame();
    });
    restartGameButton.addEventListener("click", () => {
      playButtonSound();
      startGame();
    });
    continueButton.addEventListener("click", () => {
      playButtonSound();
      overlay.classList.add("hidden");
    });

    // 音效开关
    function syncSoundToggleUI() {
      soundToggle.classList.toggle("muted", AudioManager.isMuted);
      soundToggle.setAttribute("aria-pressed", String(!AudioManager.isMuted));
      soundToggle.textContent = AudioManager.isMuted ? "🔇" : "🔊";
    }
    soundToggle.addEventListener("click", () => {
      AudioManager.ensure();
      const muted = AudioManager.toggle();
      if (!muted) playButtonSound(); // 打开时给一个确认音
      syncSoundToggleUI();
    });
    syncSoundToggleUI();

    // ---------- 排行榜面板 ----------
    const leaderboardPanel = document.getElementById("leaderboard");
    const leaderboardList = document.getElementById("leaderboard-list");
    const leaderboardFoot = document.getElementById("leaderboard-foot");
    const playerIdentity = document.getElementById("player-identity");
    const playerName = document.getElementById("player-name");
    const editNicknameButton = document.getElementById("edit-nickname");
    const nicknameForm = document.getElementById("nickname-form");
    const nicknameInput = document.getElementById("nickname-input");
    const nicknameError = document.getElementById("nickname-error");

    function escapeHtml(text) {
      const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return String(text).replace(/[&<>"']/g, ch => map[ch]);
    }

    function syncPlayerIdentity() {
      playerName.textContent = window.Leaderboard.getPlayerName();
    }

    function showPlayerIdentity() {
      playerIdentity.classList.remove("hidden");
      nicknameForm.classList.add("hidden");
      nicknameError.textContent = "";
    }

    function closeLeaderboard() {
      leaderboardPanel.classList.add("hidden");
      showPlayerIdentity();
    }

    async function openLeaderboard() {
      playButtonSound();
      leaderboardPanel.classList.remove("hidden");
      leaderboardList.innerHTML = '<li class="leaderboard-empty">加载中…</li>';
      leaderboardFoot.textContent = "";
      syncPlayerIdentity();
      showPlayerIdentity();

      if (!window.Leaderboard || !window.Leaderboard.enabled) {
        leaderboardList.innerHTML = '<li class="leaderboard-empty">排行榜尚未接入</li>';
        leaderboardFoot.textContent = "配置好后填入接口地址即可自动启用";
        return;
      }

      const { ok, top } = await window.Leaderboard.fetchTop();
      if (!ok) {
        leaderboardList.innerHTML = '<li class="leaderboard-empty">排行榜加载失败</li>';
        leaderboardFoot.textContent = "请检查网络后重试";
        return;
      }

      if (top.length === 0) {
        leaderboardList.innerHTML = '<li class="leaderboard-empty">还没有人上榜，快去玩一局</li>';
      } else {
        leaderboardList.innerHTML = top
          .map((row, index) => `
            <li class="leaderboard-row">
              <span class="leaderboard-rank">${index + 1}</span>
              <span class="leaderboard-name">${escapeHtml(row.name || "匿名玩家")}</span>
              <span class="leaderboard-score">${Number(row.score).toLocaleString("zh-CN")}</span>
            </li>`)
          .join("");
      }
    }

    editNicknameButton.addEventListener("click", () => {
      nicknameInput.value = window.Leaderboard.getPlayerName();
      nicknameError.textContent = "";
      playerIdentity.classList.add("hidden");
      nicknameForm.classList.remove("hidden");
      nicknameInput.focus();
      nicknameInput.select();
    });

    nicknameForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!window.Leaderboard.setPlayerName(nicknameInput.value)) {
        nicknameError.textContent = "请输入 1–10 个字符的昵称";
        return;
      }

      syncPlayerIdentity();
      showPlayerIdentity();
      leaderboardFoot.textContent = "昵称已保存，将在下次上传分数时使用";
    });

    document.getElementById("nickname-cancel").addEventListener("click", showPlayerIdentity);
    document.getElementById("leaderboard-toggle").addEventListener("click", openLeaderboard);
    document.getElementById("leaderboard-close").addEventListener("click", closeLeaderboard);
    leaderboardPanel.addEventListener("click", event => {
      if (event.target === leaderboardPanel) closeLeaderboard();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeLeaderboard();
    });

    startGame();
