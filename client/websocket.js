/**
 * WebSocket client using Socket.io.
 * Connects to same-origin server. Socket.io script must be loaded via <script src="/socket.io/socket.io.js">.
 * Chosen for: fallback transports, room support, automatic reconnect, same API on server.
 */

(function (global) {
  "use strict";

  /** Server URL: same origin if port 5000, else backend on port 5000 (for Live Server / other ports) */
  function getServerUrl() {
    const loc = global.location;
    if (loc.port === "5000" && loc.hostname) return loc.origin;
    const protocol = (loc.protocol === "https:") ? "https:" : "http:";
    const host = loc.hostname || "localhost";
    return protocol + "//" + host + ":5000";
  }

  /** @type {import("socket.io-client").Socket|null} */
  let socket = null;

  /**
   * Connect and join a room. Call once at app startup.
   * @param {string} [roomId] - Room id (default "default")
   * @param {string} [userName] - Optional display name
   * @returns {Promise<{ socket: import("socket.io-client").Socket, roomId: string, userColor: string }>}
   */
  function connect(roomId, userName) {
    return new Promise((resolve, reject) => {
      if (socket && socket.connected) {
        socket.emit("join-room", roomId || "default", userName || "", (res) => {
          resolve({ socket, roomId: res.roomId, userColor: res.userColor });
        });
        return;
      }
      const io = global.io;
      if (!io) {
        reject(new Error("Socket.io not loaded. Wait for the page to load or open from http://localhost:5000 after npm start."));
        return;
      }
      const url = getServerUrl();
      socket = io(url, {
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        timeout: 20000,
      });

      function doJoin() {
        socket.emit("join-room", roomId || "default", userName || "", (res) => {
          resolve({ socket, roomId: res.roomId, userColor: res.userColor });
        });
      }

      socket.on("connect", () => {
        doJoin();
      });

      socket.on("connect_error", (err) => {
        reject(err);
      });

      // If already connected (e.g. fast localhost), join immediately
      if (socket.connected) {
        doJoin();
      }
    });
  }

  function getSocket() {
    return socket;
  }

  global.CollabSocket = { connect, getSocket };
})(typeof window !== "undefined" ? window : this);
