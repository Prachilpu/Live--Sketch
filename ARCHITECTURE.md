# Architecture – Collaborative Canvas

## Data flow diagram

```
User A (browser)                    Server (Node.js)                    User B (browser)
      |                                    |                                    |
      |  join-room(roomId)                 |                                    |
      |----------------------------------->|                                    |
      |  full-state(strokes)              |  join-room(roomId)                  |
      |<-----------------------------------|----------------------------------->|
      |  user-list, user-color             |  full-state(strokes)               |
      |                                    |  user-list, user-color             |
      |  stroke-start(id,tool,color,width) |                                    |
      |----------------------------------->|  stroke-start(...)                 |
      |                                    |----------------------------------->|
      |  stroke-points(id, points[])       |                                    |
      |----------------------------------->|  stroke-points(...)                |
      |  (repeat while drawing)            |----------------------------------->|
      |  stroke-end(id, points)            |                                    |
      |----------------------------------->|  stroke-end(stroke)                |
      |  addStroke(); broadcast stroke-end |----------------------------------->|
      |<-----------------------------------|                                    |
      |  cursor(x,y) (throttled)           |  cursor(userId,x,y)                |
      |----------------------------------->|----------------------------------->|
      |  undo()                            |                                    |
      |----------------------------------->|  undo(); broadcast undo(strokeId)  |
      |  undo(strokeId)                    |----------------------------------->|
      |<-----------------------------------|                                    |
```

- **Drawing data** flows: client → server (stroke-start, stroke-points, stroke-end); server stores completed strokes and broadcasts to other clients so everyone sees the same history and live strokes.
- **Cursors** are broadcast server-side (throttled) so clients can draw other users’ pointers.
- **Undo/redo** is server-authoritative: server maintains history and redo stack; one client sends undo/redo; server updates state and broadcasts so all clients stay in sync.

## WebSocket protocol (Socket.io)

All events use Socket.io (over WebSocket or polling fallback).

### Client → Server

| Event           | Payload | Description |
|----------------|---------|-------------|
| `join-room`    | `(roomId, userName?, callback)` | Join a room; callback receives `{ roomId, userColor }`. |
| `stroke-start` | `{ strokeId, tool, color, width, points }` | Begin a new stroke (tool: `brush` \| `eraser`). |
| `stroke-points`| `{ strokeId, points }` | Append points to current stroke (sent while drawing). |
| `stroke-end`   | `{ strokeId, tool, color, width, points }` | End stroke; server adds to history and broadcasts. |
| `cursor`       | `(x, y)` | Current pointer position (throttled on server). |
| `undo`         | – | Request global undo (last stroke removed). |
| `redo`         | – | Request global redo (last undone stroke re-applied). |

### Server → Client

| Event         | Payload | Description |
|---------------|---------|-------------|
| `full-state`  | `Stroke[]` | Full history for the room (on join). |
| `user-list`   | `{ id, color, name }[]` | Current users in room. |
| `user-color`  | `string` | This client’s assigned color. |
| `user-joined` | `{ id, color, name }` | Another user joined. |
| `user-left`   | `userId` | Another user left. |
| `stroke-start`| `{ ...payload, userId, userColor }` | Another user started a stroke. |
| `stroke-points`| `{ strokeId, points, userId }` | Another user’s stroke points (live). |
| `stroke-end`  | `Stroke` | Completed stroke (all clients, including sender). |
| `cursor`      | `{ userId, userColor, x, y }` | Another user’s cursor. |
| `undo`        | `{ strokeId }` | Last stroke was undone globally. |
| `redo`        | `Stroke` | A stroke was redone globally. |

**Stroke shape:** `{ id, userId, userColor, tool, color, width, points: [{ x, y }, ...] }`.

## Undo / redo strategy

- **Single source of truth:** Server keeps `history` (ordered list of strokes) and `redoStack` (stack of undone strokes).
- **Undo:** Client sends `undo`. Server pops last stroke from `history`, pushes it to `redoStack`, and broadcasts `undo(strokeId)`. All clients remove that stroke from their local committed list and redraw.
- **Redo:** Client sends `redo`. Server pops from `redoStack`, pushes back to `history`, and broadcasts `redo(stroke)`. All clients append that stroke and redraw.
- **Global:** Any user can undo/redo; the effect is the same for everyone. Redo stack is shared (one redo stack per room).
- **New joiners** receive `full-state` (current `history` only; redo stack is not sent), so they see the current canvas after all undos/redos.

## Performance decisions

1. **Layered canvases:** Three layers (committed, in-progress + cursors, current user). Committed layer is redrawn only when history changes (full-state, stroke-end, undo, redo). Live layer is redrawn on stroke-points and cursor updates. This avoids redrawing the full history on every cursor move.
2. **Cursor throttling:** Server throttles cursor broadcasts (~50 ms per socket) to limit message rate.
3. **Stroke streaming:** Sending `stroke-points` while drawing (instead of only stroke-end) gives real-time feedback; we accept more messages for better UX.
4. **No client-side prediction for others:** We don’t predict other users’ strokes; we just render what the server sends. This keeps logic simple and avoids reconciliation. Our own stroke is drawn locally immediately (no prediction layer).
5. **Raw Canvas API:** Only the native Canvas 2D API is used (no external drawing libs), with `lineTo`/paths and one redraw per layer when its data changes.

## Conflict handling

- **Simultaneous drawing:** There is no pixel-level locking. Two users can draw over the same area at the same time. Each stroke is stored as a separate object and appended to `history` when it ends (order: by `stroke-end` arrival). Both strokes remain; no overwrite.
- **Undo/redo ordering:** Undo always removes the last stroke in `history`; redo always re-applies the last undone stroke. No merge or OT; strict order is enough for the required behavior.
- **Late or duplicate messages:** Clients replace their committed list on `full-state` and apply `stroke-end`/`undo`/`redo` in order. No explicit conflict resolution for out-of-order messages; in practice Socket.io gives ordered delivery per room.
