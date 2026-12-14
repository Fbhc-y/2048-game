
    const SIZE = 4;
    const WIN_VALUE = 2048;
    const BEST_SCORE_KEY = "web-2048-best-score";

    const boardElement = document.getElementById("board");
    const scoreElement = document.getElementById("score");
    const bestScoreElement = document.getElementById("best-score");
    const overlay = document.getElementById("overlay");
    const overlayTitle = document.getElementById("overlay-title");
    const overlayMessage = document.getElementById("overlay-message");
    const continueButton = document.getElementById("continue-game");

    let board = [];
    let score = 0;
    let bestScore = Number.parseInt(localStorage.getItem(BEST_SCORE_KEY), 10) || 0;
    let won = false;
    let gameOver = false;
    let newTiles = new Set();
    let mergedTiles = new Set();
    let touchStart = null;

    function startGame() {
      board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
      score = 0;
      won = false;
      gameOver = false;
      newTiles.clear();
      mergedTiles.clear();
      overlay.classList.add("hidden");
      addRandomTile();
      addRandomTile();
      render();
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

      const previousBoard = board.flat().join(",");
      let gained = 0;
      newTiles.clear();
      mergedTiles.clear();

      for (let line = 0; line < SIZE; line++) {
        const values = [];
        for (let offset = 0; offset < SIZE; offset++) {
          const [row, column] = getPosition(line, offset, direction);
          values.push(board[row][column]);
        }

        const collapsed = collapseLine(values);
        gained += collapsed.gained;

        for (let offset = 0; offset < SIZE; offset++) {
          const [row, column] = getPosition(line, offset, direction);
          board[row][column] = collapsed.result[offset];
          if (collapsed.mergedOffsets.includes(offset)) {
            mergedTiles.add(row * SIZE + column);
          }
        }
      }

      if (previousBoard === board.flat().join(",")) return;

      addRandomTile();
      score += gained;
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
      }

      const justWon = !won && board.flat().some(value => value >= WIN_VALUE);
      if (justWon) won = true;
      gameOver = !hasAvailableMoves();

      render();
      if (justWon) {
        showOverlay("win");
      } else if (gameOver) {
        showOverlay("lose");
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

    document.getElementById("new-game").addEventListener("click", startGame);
    document.getElementById("restart-game").addEventListener("click", startGame);
    continueButton.addEventListener("click", () => overlay.classList.add("hidden"));

    startGame();
