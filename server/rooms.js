/**
 * Room handling: one room per canvas. Each room has drawing state and user list.
 */

const { createDrawingState } = require("./drawing-state");

/** Palette for assigning unique colors to users */
const USER_COLORS = [
  "#e6194b", "#3cb44b", "#ffe119", "#4363d8", "#f58231",
  "#911eb4", "#46f0f0", "#f032e6", "#bcf60c", "#fabebe",
  "#008080", "#e6beff", "#9a6324", "#fffac8", "#800000",
  "#aaffc3", "#808000", "#ffd8b1", "#000075", "#808080",
];

/** @type {Map<string, { drawing: ReturnType<typeof createDrawingState>, users: Map<string, { id: string, color: string, name?: string }> }>} */
const rooms = new Map();
let nextColorIndex = 0;

/**
 * Get or create a room.
 * @param {string} roomId
 * @returns {{ drawing: ReturnType<typeof createDrawingState>, users: Map<string, { id: string, color: string, name?: string }> }}
 */
function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      drawing: createDrawingState(),
      users: new Map(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

/**
 * Add user to room and assign a unique color.
 * @param {string} roomId
 * @param {string} userId - socket id
 * @param {string} [name] - optional display name
 * @returns {{ id: string, color: string }}
 */
function addUser(roomId, userId, name) {
  const room = getOrCreateRoom(roomId);
  const color = USER_COLORS[nextColorIndex % USER_COLORS.length];
  nextColorIndex += 1;
  room.users.set(userId, { id: userId, color, name: name || `User ${room.users.size + 1}` });
  return room.users.get(userId);
}

/**
 * Remove user from room.
 * @param {string} roomId
 * @param {string} userId
 */
function removeUser(roomId, userId) {
  const room = rooms.get(roomId);
  if (room) {
    room.users.delete(userId);
    if (room.users.size === 0) {
      rooms.delete(roomId);
    }
  }
}

/**
 * Get list of users in room for UI.
 * @param {string} roomId
 * @returns {Array<{ id: string, color: string, name?: string }>}
 */
function getUsers(roomId) {
  const room = rooms.get(roomId);
  if (!room) return [];
  return Array.from(room.users.values());
}

module.exports = { getOrCreateRoom, addUser, removeUser, getUsers };
