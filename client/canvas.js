/**
 * Canvas drawing logic using raw HTML Canvas API only.
 * Uses layered canvases: committed strokes, in-progress/cursors, current user stroke.
 * Smooth drawing via path (lineTo); points batched for network; no external drawing libs.
 */

(function (global) {
  "use strict";

  /**
   * @typedef {'brush'|'eraser'} ToolType
   * @typedef {{ id: string, userId: string, userColor: string, tool: string, color: string, width: number, points: Array<{x: number, y: number}> }} Stroke
   */

  /**
   * Create and manage the drawing canvas(es).
   * @param {HTMLElement} container - Parent element
   * @param {Object} options - { width, height }
   * @returns {Object} API: setSize, setTool, setColor, setWidth, getTool, getColor, getWidth,
   *   pointerStart, pointerMove, pointerEnd, drawCommittedStrokes, setInProgressStroke, removeInProgressStroke,
   *   setCursor, removeCursor, undoStroke, redoStroke, onStrokeStart, onStrokePoints, onStrokeEnd }
   */
  function createCanvas(container, options) {
    const width = options.width || 800;
    const height = options.height || 600;

    // Three layers: committed (history), live (others + cursors), current user
    const committedCanvas = document.createElement("canvas");
    const liveCanvas = document.createElement("canvas");
    const drawCanvas = document.createElement("canvas");

    [committedCanvas, liveCanvas, drawCanvas].forEach((c) => {
      c.width = width;
      c.height = height;
      c.style.position = "absolute";
      c.style.left = "0";
      c.style.top = "0";
      c.style.pointerEvents = "none";
      container.appendChild(c);
    });
    drawCanvas.style.pointerEvents = "auto";

    const committedCtx = committedCanvas.getContext("2d");
    const liveCtx = liveCanvas.getContext("2d");
    const drawCtx = drawCanvas.getContext("2d");

    let tool = "brush";
    let color = "#000000";
    let widthPx = 4;
    let isDrawing = false;
    let currentStrokeId = null;
    let currentPoints = [];

    // In-progress strokes from other users: userId -> { tool, color, width, points }
    const inProgress = new Map();
    // Other users' cursors: userId -> { x, y, userColor }
    const cursors = new Map();

    // Callbacks for socket (main.js wires these)
    let onStrokeStartCb = null;
    let onStrokePointsCb = null;
    let onStrokeEndCb = null;

    function getOffset(el, e) {
      const rect = el.getBoundingClientRect();
      const scaleX = el.width / rect.width;
      const scaleY = el.height / rect.height;
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
      };
    }

    function drawStroke(ctx, stroke, useGlobalCompositeOperation = false) {
      if (!stroke.points || stroke.points.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      const strokeColor = (stroke.color && String(stroke.color).trim()) ? stroke.color : "#000000";
      ctx.strokeStyle = stroke.tool === "eraser" ? "#ffffff" : strokeColor;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (stroke.tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
      }
      ctx.stroke();
      if (stroke.tool === "eraser") {
        ctx.globalCompositeOperation = "source-over";
      }
    }

    function redrawCommitted(strokes) {
      committedCtx.clearRect(0, 0, width, height);
      committedCtx.fillStyle = "#ffffff";
      committedCtx.fillRect(0, 0, width, height);
      strokes.forEach((s) => drawStroke(committedCtx, s));
    }

    function redrawLive() {
      liveCtx.clearRect(0, 0, width, height);
      inProgress.forEach((data) => {
        if (data.points.length >= 2) {
          drawStroke(liveCtx, {
            tool: data.tool,
            color: data.color,
            width: data.width,
            points: data.points,
          });
        }
      });
      cursors.forEach(({ x, y, userColor }) => {
        liveCtx.fillStyle = userColor;
        liveCtx.beginPath();
        liveCtx.arc(x, y, 8, 0, Math.PI * 2);
        liveCtx.fill();
        liveCtx.strokeStyle = "#333";
        liveCtx.lineWidth = 2;
        liveCtx.stroke();
      });
    }

    function api() {
      return {
        setSize(w, h) {
          [committedCanvas, liveCanvas, drawCanvas].forEach((c) => {
            c.width = w;
            c.height = h;
          });
          committedCtx.fillStyle = "#ffffff";
          committedCtx.fillRect(0, 0, w, h);
        },

        setTool(t) {
          tool = t;
        },
        setColor(c) {
          color = c;
        },
        setWidth(w) {
          widthPx = Math.max(1, Math.min(100, w));
        },
        getTool: () => tool,
        getColor: () => color,
        getWidth: () => widthPx,

        pointerStart(e) {
          if (isDrawing) return;
          const pos = getOffset(drawCanvas, e);
          isDrawing = true;
          currentStrokeId = "stroke-" + Date.now() + "-" + Math.random().toString(36).slice(2);
          currentPoints = [pos];
          drawCtx.beginPath();
          drawCtx.moveTo(pos.x, pos.y);
          drawCtx.strokeStyle = tool === "eraser" ? "#ffffff" : color;
          drawCtx.lineWidth = widthPx;
          drawCtx.lineCap = "round";
          drawCtx.lineJoin = "round";
          if (tool === "eraser") drawCtx.globalCompositeOperation = "destination-out";
          if (onStrokeStartCb) {
            onStrokeStartCb({
              strokeId: currentStrokeId,
              tool,
              color,
              width: widthPx,
              points: [pos],
            });
          }
        },

        pointerMove(e) {
          const pos = getOffset(drawCanvas, e);
          if (isDrawing && currentStrokeId) {
            currentPoints.push(pos);
            drawCtx.lineTo(pos.x, pos.y);
            drawCtx.stroke();
            drawCtx.beginPath();
            drawCtx.moveTo(pos.x, pos.y);
            if (onStrokePointsCb) onStrokePointsCb({ strokeId: currentStrokeId, points: currentPoints });
          }
        },

        pointerEnd(e) {
          if (!isDrawing || !currentStrokeId) return;
          const pos = getOffset(drawCanvas, e);
          currentPoints.push(pos);
          if (tool === "eraser") drawCtx.globalCompositeOperation = "source-over";
          if (onStrokeEndCb) {
            onStrokeEndCb({
              strokeId: currentStrokeId,
              tool,
              color,
              width: widthPx,
              points: currentPoints.slice(),
            });
          }
          drawCtx.clearRect(0, 0, width, height);
          isDrawing = false;
          currentStrokeId = null;
          currentPoints = [];
        },

        drawCommittedStrokes(strokes) {
          redrawCommitted(strokes);
        },

        setInProgressStroke(userId, payload) {
          inProgress.set(userId, {
            tool: payload.tool,
            color: payload.userColor || payload.color,
            width: payload.width,
            points: payload.points ? payload.points.slice() : [],
          });
          redrawLive();
        },

        addInProgressPoints(userId, points) {
          const data = inProgress.get(userId);
          if (data && points && points.length) {
            data.points = points.slice();
            redrawLive();
          }
        },

        removeInProgressStroke(userId) {
          inProgress.delete(userId);
          redrawLive();
        },

        setCursor(userId, x, y, userColor) {
          cursors.set(userId, { x, y, userColor });
          redrawLive();
        },

        removeCursor(userId) {
          cursors.delete(userId);
          redrawLive();
        },

        undoStroke(strokeId) {
          // Client doesn't store history; server sends full-state after undo or we track local copy.
          // We rely on main.js to replace committed strokes with new full-state from server.
          // So here we do nothing; main will call drawCommittedStrokes with updated list.
        },

        redoStroke(stroke) {
          // Same: main will merge and call drawCommittedStrokes.
        },

        setFullState(strokes) {
          redrawCommitted(strokes || []);
        },

        onStrokeStart(fn) {
          onStrokeStartCb = fn;
        },
        onStrokePoints(fn) {
          onStrokePointsCb = fn;
        },
        onStrokeEnd(fn) {
          onStrokeEndCb = fn;
        },
      };
    }

    committedCtx.fillStyle = "#ffffff";
    committedCtx.fillRect(0, 0, width, height);

    return api();
  }

  global.CanvasManager = { createCanvas };
})(typeof window !== "undefined" ? window : this);
