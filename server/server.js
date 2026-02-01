/**
 * Express + Socket.io server for collaborative canvas.
 * Serves client static files and handles real-time drawing, undo/redo, cursors, users.
 */

const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { getOrCreateRoom, addUser, removeUser, getUsers } = require("./rooms");

const app = express();
const PORT = process.env.PORT || 5000;

// Serve client as static files so opening http://localhost:5000 loads the app
app.use(express.static(path.join(__dirname, "..", "client")));

app.get("/health", (req, res) => {
  res.send("OK");
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
  pingTimeout: 60000,
  pingInterval: 25000,
});

// Throttle cursor broadcasts per socket to avoid flooding
const cursorThrottle = new Map();
const CURSOR_THROTTLE_MS = 50;

io.on("connection", (socket) => {
  let currentRoomId = null;

  socket.on("join-room", (roomId, userName, cb) => {
    const rid = (roomId && String(roomId).trim()) || "default";
    socket.leave(currentRoomId);
    currentRoomId = rid;
    socket.join(rid);

    const room = getOrCreateRoom(rid);
    const user = addUser(rid, socket.id, userName);
    cursorThrottle.set(socket.id, 0);

    // Send full drawing state to this client
    const state = room.drawing.getState();
    socket.emit("full-state", state);
    socket.emit("user-list", getUsers(rid));
    socket.emit("user-color", user.color);

    socket.to(rid).emit("user-joined", { id: socket.id, color: user.color, name: user.name });
    if (typeof cb === "function") cb({ roomId: rid, userColor: user.color });

    socket.on("stroke-start", (payload) => {
      socket.to(rid).emit("stroke-start", { ...payload, userId: socket.id, userColor: user.color });
    });

    socket.on("stroke-points", (payload) => {
      socket.to(rid).emit("stroke-points", { ...payload, userId: socket.id });
    });

    socket.on("stroke-end", (payload) => {
      const stroke = {
        id: payload.strokeId,
        userId: socket.id,
        userColor: user.color,
        tool: payload.tool,
        color: payload.color,
        width: payload.width,
        points: payload.points || [],
      };
      room.drawing.addStroke(stroke);
      io.to(rid).emit("stroke-end", stroke);
    });

    socket.on("cursor", (x, y) => {
      const now = Date.now();
      const last = cursorThrottle.get(socket.id) || 0;
      if (now - last < CURSOR_THROTTLE_MS) return;
      cursorThrottle.set(socket.id, now);
      socket.to(rid).emit("cursor", { userId: socket.id, userColor: user.color, x, y });
    });

    socket.on("undo", () => {
      const undone = room.drawing.undo();
      if (undone) {
        io.to(rid).emit("undo", { strokeId: undone.id });
      }
    });

    socket.on("redo", () => {
      const redone = room.drawing.redo();
      if (redone) {
        io.to(rid).emit("redo", redone);
      }
    });
  });

  socket.on("disconnect", () => {
    if (currentRoomId) {
      removeUser(currentRoomId, socket.id);
      socket.to(currentRoomId).emit("user-left", socket.id);
      socket.to(currentRoomId).emit("user-list", getUsers(currentRoomId));
      cursorThrottle.delete(socket.id);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server started on http://localhost:${PORT}`);
});
