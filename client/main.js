/**
 * App startup: toolbar, user list, canvas, WebSocket wiring.
 * Keeps local copy of committed strokes for undo/redo and redraws on server events.
 */

(function () {
  "use strict";

  const roomInput = document.getElementById("room-input");
  const userNameInput = document.getElementById("user-name");
  const joinBtn = document.getElementById("join-btn");
  const toolBrush = document.getElementById("tool-brush");
  const toolEraser = document.getElementById("tool-eraser");
  const colorInput = document.getElementById("color-input");
  const widthInput = document.getElementById("width-input");
  const widthLabel = document.getElementById("width-label");
  const undoBtn = document.getElementById("undo-btn");
  const redoBtn = document.getElementById("redo-btn");
  const userListEl = document.getElementById("user-list");
  const canvasContainer = document.getElementById("canvas-container");
  const statusEl = document.getElementById("status");

  /** @type {Array<{ id: string, userId: string, userColor: string, tool: string, color: string, width: number, points: Array<{x: number, y: number}> }>} */
  let committedStrokes = [];
  let canvasApi = null;
  let socket = null;
  let myUserColor = "#000000";

  function setStatus(msg, isError) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.className = "status " + (isError ? "error" : "");
  }

  function resizeCanvas() {
    if (!canvasApi || !canvasContainer) return;
    const w = canvasContainer.clientWidth;
    const h = canvasContainer.clientHeight;
    canvasApi.setSize(w, h);
    canvasApi.setFullState(committedStrokes);
  }

  function bindPointer(canvasEl) {
    if (!canvasApi) return;
    const target = canvasEl || (canvasContainer && canvasContainer.querySelector("canvas:last-child"));
    if (!target) return;

    const pointerStart = (e) => {
          e.preventDefault();
          // Sync current color and width from toolbar so drawing always uses selected values
          if (colorInput) canvasApi.setColor(colorInput.value);
          if (widthInput) canvasApi.setWidth(parseInt(widthInput.value, 10) || 4);
          canvasApi.pointerStart(e);
        };
    const pointerMove = (e) => {
          e.preventDefault();
          canvasApi.pointerMove(e);
          if (socket && socket.connected) {
            const rect = target.getBoundingClientRect();
            const scaleX = target.width / rect.width;
            const scaleY = target.height / rect.height;
            const x = (e.clientX - rect.left) * scaleX;
            const y = (e.clientY - rect.top) * scaleY;
            socket.emit("cursor", x, y);
          }
        };
    const pointerEnd = (e) => {
          e.preventDefault();
          canvasApi.pointerEnd(e);
        };

    target.addEventListener("mousedown", pointerStart);
    target.addEventListener("mousemove", pointerMove);
    target.addEventListener("mouseup", pointerEnd);
    target.addEventListener("mouseleave", pointerEnd);
    // Touch support (bonus)
    target.addEventListener("touchstart", (e) => {
      e.preventDefault();
      if (colorInput) canvasApi.setColor(colorInput.value);
      if (widthInput) canvasApi.setWidth(parseInt(widthInput.value, 10) || 4);
      const t = e.changedTouches[0];
      canvasApi.pointerStart({ clientX: t.clientX, clientY: t.clientY });
    }, { passive: false });
    target.addEventListener("touchmove", (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      canvasApi.pointerMove({ clientX: t.clientX, clientY: t.clientY });
      if (socket && socket.connected) {
        const rect = target.getBoundingClientRect();
        const scaleX = target.width / rect.width;
        const scaleY = target.height / rect.height;
        const x = (t.clientX - rect.left) * scaleX;
        const y = (t.clientY - rect.top) * scaleY;
        socket.emit("cursor", x, y);
      }
    }, { passive: false });
    target.addEventListener("touchend", (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      canvasApi.pointerEnd({ clientX: t.clientX, clientY: t.clientY });
    }, { passive: false });
  }

  function renderUserList(users) {
    if (!userListEl) return;
    userListEl.innerHTML = users
      .map(
        (u) =>
          `<div class="user-item" style="--user-color:${u.color}" title="${u.name || u.id}">${u.name || u.id}</div>`
      )
      .join("");
  }

  function initCanvas() {
    if (!canvasContainer) return;
    const w = canvasContainer.clientWidth || 800;
    const h = canvasContainer.clientHeight || 600;
    canvasApi = CanvasManager.createCanvas(canvasContainer, { width: w, height: h });
    canvasApi.setColor(colorInput ? colorInput.value : "#000000");
    canvasApi.setWidth(widthInput ? parseInt(widthInput.value, 10) : 4);
    if (toolBrush) canvasApi.setTool("brush");
    if (toolEraser) canvasApi.setTool("eraser");

    canvasApi.onStrokeStart((payload) => {
      if (socket && socket.connected) socket.emit("stroke-start", payload);
    });
    canvasApi.onStrokePoints((payload) => {
      if (socket && socket.connected) socket.emit("stroke-points", payload);
    });
    canvasApi.onStrokeEnd((payload) => {
      if (socket && socket.connected) socket.emit("stroke-end", payload);
    });

    bindPointer();
    window.addEventListener("resize", resizeCanvas);
  }

  function wireSocket(sock) {
    socket = sock;
    if (!socket) return;

    socket.on("full-state", (strokes) => {
      committedStrokes = strokes || [];
      if (canvasApi) {
        canvasApi.setFullState(committedStrokes);
      }
    });

    socket.on("user-list", renderUserList);
    socket.on("user-color", (color) => {
      myUserColor = color;
    });
    socket.on("user-joined", () => {});
    socket.on("user-left", (userId) => {
      if (canvasApi) canvasApi.removeInProgressStroke(userId);
      if (canvasApi) canvasApi.removeCursor(userId);
    });

    socket.on("stroke-start", (payload) => {
      if (canvasApi && payload.userId !== socket.id) {
        canvasApi.setInProgressStroke(payload.userId, payload);
      }
    });
    socket.on("stroke-points", (payload) => {
      if (canvasApi && payload.userId !== socket.id) {
        canvasApi.addInProgressPoints(payload.userId, payload.points);
      }
    });
    socket.on("stroke-end", (stroke) => {
      committedStrokes.push(stroke);
      if (canvasApi) {
        canvasApi.removeInProgressStroke(stroke.userId);
        canvasApi.setFullState(committedStrokes);
      }
    });

    socket.on("cursor", (data) => {
      if (canvasApi && data.userId !== socket.id) {
        canvasApi.setCursor(data.userId, data.x, data.y, data.userColor);
      }
    });

    socket.on("undo", (data) => {
      const idx = committedStrokes.findIndex((s) => s.id === data.strokeId);
      if (idx !== -1) {
        committedStrokes.splice(idx, 1);
        if (canvasApi) canvasApi.setFullState(committedStrokes);
      }
    });
    socket.on("redo", (stroke) => {
      committedStrokes.push(stroke);
      if (canvasApi) canvasApi.setFullState(committedStrokes);
    });
  }

  function joinRoom() {
    const roomId = (roomInput && roomInput.value.trim()) || "default";
    const userName = (userNameInput && userNameInput.value.trim()) || "";
    setStatus("Connecting…");
    CollabSocket.connect(roomId, userName)
      .then(({ socket: s, roomId: rid, userColor }) => {
        wireSocket(s);
        myUserColor = userColor;
        setStatus("Connected to room: " + rid);
        if (roomInput) roomInput.disabled = true;
        if (userNameInput) userNameInput.disabled = true;
        if (joinBtn) {
          joinBtn.textContent = "Joined";
          joinBtn.disabled = true;
        }
      })
      .catch((err) => {
        const msg = err.message || String(err);
        setStatus("Connection failed: " + msg + ". Run \"npm start\" and open http://localhost:5000", true);
        if (joinBtn) { joinBtn.disabled = false; joinBtn.textContent = "Join room"; }
      });
  }

  // Toolbar
  if (toolBrush) {
    toolBrush.addEventListener("click", () => {
      if (canvasApi) canvasApi.setTool("brush");
      toolBrush.classList.add("active");
      if (toolEraser) toolEraser.classList.remove("active");
    });
  }
  if (toolEraser) {
    toolEraser.addEventListener("click", () => {
      if (canvasApi) canvasApi.setTool("eraser");
      toolEraser.classList.add("active");
      if (toolBrush) toolBrush.classList.remove("active");
    });
  }
  if (colorInput) {
    colorInput.addEventListener("input", () => {
      if (canvasApi) canvasApi.setColor(colorInput.value);
    });
    colorInput.addEventListener("change", () => {
      if (canvasApi) canvasApi.setColor(colorInput.value);
    });
  }
  if (widthInput) {
    widthInput.addEventListener("input", () => {
      const w = parseInt(widthInput.value, 10);
      if (canvasApi) canvasApi.setWidth(w);
      if (widthLabel) widthLabel.textContent = w + "px";
    });
    if (widthLabel) widthLabel.textContent = (widthInput.value || 4) + "px";
  }
  if (undoBtn) {
    undoBtn.addEventListener("click", () => {
      if (socket && socket.connected) socket.emit("undo");
    });
  }
  if (redoBtn) {
    redoBtn.addEventListener("click", () => {
      if (socket && socket.connected) socket.emit("redo");
    });
  }
  if (joinBtn) {
    joinBtn.addEventListener("click", joinRoom);
  }

  initCanvas();
})();
