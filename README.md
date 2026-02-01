# Collaborative Canvas

Real-time multi-user drawing application. Multiple users draw on one shared canvas; strokes and cursors sync live. Global undo/redo applies for everyone.

## Requirements

- Node.js 18+ (or 16+)
- Modern browser (Chrome, Firefox, Safari, Edge)

## Install and run

```bash
npm install
npm start
```

Then open **http://localhost:5000** in your browser.

- Default port is 5000. Override with `PORT=3000 npm start` if needed.

## How to test with multiple users

1. **Same machine:** Open two or more browser windows (or normal + incognito) and go to http://localhost:5000.
2. In each window, enter a **Room ID** (e.g. `default` or `room1`) and optionally a name, then click **Join room**.
3. Draw in one window; strokes and cursor should appear in the other(s) in real time.
4. Use **Undo** / **Redo** in any window; they affect the shared canvas for all users in that room.
5. Try different **Brush**, **Eraser**, **Color**, and **Width**; other users see your strokes with your assigned user color for live strokes (committed strokes keep their draw color).

## Features

- **Drawing tools:** Brush, Eraser, multiple colors, adjustable stroke width
- **Real-time sync:** Strokes stream while drawing (stroke-points), not only when finished
- **User indicators:** Other users’ cursor positions and their assigned color
- **Conflict handling:** Multiple users can draw at once; strokes are appended in order (no pixel locking)
- **Global undo/redo:** Any user can undo/redo; last stroke is removed or re-applied for everyone
- **User list:** Sidebar shows online users with unique colors
- **Touch support:** Basic touch drawing on supported devices

## Known issues / limitations

- No persistent storage: refreshing the page clears server state for that room (new room = empty canvas).
- Cursors are throttled (~50 ms) to limit traffic; fast movement may look slightly choppy.
- Very large stroke point arrays may increase latency; consider batching or simplifying for production.
- No authentication; anyone with the room ID can join.

## Project structure

```
client/
  index.html    – UI and script tags
  style.css     – Layout and toolbar styles
  canvas.js     – Canvas drawing (raw Canvas API)
  websocket.js  – Socket.io client
  main.js       – Startup, toolbar, socket wiring
server/
  server.js     – Express + Socket.io, static client, events
  rooms.js      – Room and user management
  drawing-state.js – Stroke history and undo/redo
package.json, README.md, ARCHITECTURE.md
```

## Time spent

Approximate total: **1 day** (design, implementation, docs, testing).
