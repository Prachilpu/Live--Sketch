/**
 * Drawing state for a single room.
 * Holds committed stroke history and redo stack for global undo/redo.
 * All strokes are ordered; undo removes last stroke, redo re-applies last undone.
 */

/** @typedef {{ id: string, userId: string, userColor: string, tool: 'brush'|'eraser', color: string, width: number, points: Array<{x: number, y: number}> }} Stroke */

/**
 * Create drawing state for a room.
 * @returns {{ history: Stroke[], redoStack: Stroke[], addStroke: (stroke: Stroke) => void, undo: () => Stroke|null, redo: () => Stroke|null, getState: () => Stroke[] }}
 */
function createDrawingState() {
  /** @type {Stroke[]} */
  const history = [];
  /** @type {Stroke[]} */
  const redoStack = [];

  /**
   * Add a completed stroke to history. Clears redo stack (standard undo/redo behavior).
   * @param {Stroke} stroke
   */
  function addStroke(stroke) {
    history.push(stroke);
    redoStack.length = 0;
  }

  /**
   * Remove the last stroke from history and push to redo stack.
   * @returns {Stroke|null} The undone stroke, or null if nothing to undo
   */
  function undo() {
    if (history.length === 0) return null;
    const stroke = history.pop();
    redoStack.push(stroke);
    return stroke;
  }

  /**
   * Pop from redo stack and push back to history.
   * @returns {Stroke|null} The redone stroke, or null if nothing to redo
   */
  function redo() {
    if (redoStack.length === 0) return null;
    const stroke = redoStack.pop();
    history.push(stroke);
    return stroke;
  }

  /**
   * Get a copy of current history (for new clients joining).
   * @returns {Stroke[]}
   */
  function getState() {
    return history.map((s) => ({ ...s, points: [...s.points] }));
  }

  return { history, redoStack, addStroke, undo, redo, getState };
}

module.exports = { createDrawingState };
