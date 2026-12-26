const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, game: "Neon Snack Showdown Online" }));

const waiting = [];
const rooms = new Map();
const playerRoom = new Map();
const WIDTH = 1000, HEIGHT = 600, MATCH_SECONDS = 60;

function makePlayer(id, side) {
  return { id, side, x: side === 0 ? 245 : 755, score: 0, lives: 3, direction: 0, connected: true };
}
function cleanWaiting() {
  for (let i = waiting.length - 1; i >= 0; i--) {
    const s = io.sockets.sockets.get(waiting[i]);
    if (!s || playerRoom.has(waiting[i])) waiting.splice(i, 1);
  }
}
function publicState(room) {
  return {
    roomId: room.id, status: room.status, timeLeft: Math.max(0, Math.ceil(room.timeLeft)),
    players: room.players.map(p => ({ id: p.id, side: p.side, x: p.x, score: p.score, lives: p.lives })),
    items: room.items.map(o => ({ id: o.id, x: o.x, y: o.y, type: o.type })),
    winner: room.winner || null
  };
}
function emitRoom(room) { io.to(room.id).emit("state", publicState(room)); }

function pairPlayers(aId, bId) {
  const a = io.sockets.sockets.get(aId), b = io.sockets.sockets.get(bId);
  if (!a || !b) { if (a) waiting.unshift(aId); if (b) waiting.unshift(bId); return; }
  const id = "arena-" + Math.random().toString(36).slice(2, 9);
  const room = {
    id, status: "countdown", players: [makePlayer(aId, 0), makePlayer(bId, 1)],
    items: [], nextItem: 0, timeLeft: MATCH_SECONDS, countdown: 3,
    lastTick: Date.now(), nextSpawn: 0, winner: null
  };
  rooms.set(id, room); playerRoom.set(aId, id); playerRoom.set(bId, id);
  a.join(id); b.join(id);
  a.emit("matched", { roomId: id, side: 0, opponent: b.id });
  b.emit("matched", { roomId: id, side: 1, opponent: a.id });
  emitRoom(room);
}

io.on("connection", socket => {
  socket.emit("hello", { message: "Connected to Neon Snack Showdown Online" });

  socket.on("find_match", () => {
    if (playerRoom.has(socket.id)) return;
    cleanWaiting();
    if (waiting.includes(socket.id)) return;
    const opponent = waiting.shift();
    if (opponent && io.sockets.sockets.has(opponent)) pairPlayers(opponent, socket.id);
    else {
      waiting.push(socket.id);
      socket.emit("queue", { position: waiting.length });
    }
  });

  socket.on("cancel_match", () => {
    const i = waiting.indexOf(socket.id);
    if (i >= 0) waiting.splice(i, 1);
    socket.emit("queue_cancelled");
  });

  socket.on("input", data => {
    const rid = playerRoom.get(socket.id), room = rooms.get(rid);
    if (!room || room.status !== "playing") return;
    const p = room.players.find(x => x.id === socket.id);
    if (!p) return;
    p.direction = Math.max(-1, Math.min(1, Number(data && data.direction) || 0));
  });

  socket.on("disconnect", () => {
    const i = waiting.indexOf(socket.id);
    if (i >= 0) waiting.splice(i, 1);
    const rid = playerRoom.get(socket.id), room = rooms.get(rid);
    if (room) {
      room.status = "finished";
      room.winner = room.players.find(p => p.id !== socket.id)?.id || null;
      io.to(room.id).emit("opponent_left", { message: "Your opponent disconnected. You win this round!" });
      room.players.forEach(p => playerRoom.delete(p.id));
      setTimeout(() => rooms.delete(rid), 10000);
    }
  });
});

function finish(room) {
  if (room.status === "finished") return;
  room.status = "finished";
  const [a, b] = room.players;
  room.winner = a.score === b.score ? "draw" : (a.score > b.score ? a.id : b.id);
  emitRoom(room);
  io.to(room.id).emit("game_over", {
    winner: room.winner,
    scores: room.players.map(p => ({ id: p.id, score: p.score }))
  });
  room.players.forEach(p => playerRoom.delete(p.id));
  setTimeout(() => rooms.delete(room.id), 15000);
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.status === "countdown") {
      room.countdown -= 0.1;
      if (room.countdown <= 0) { room.status = "playing"; room.lastTick = now; }
      emitRoom(room);
      continue;
    }
    if (room.status !== "playing") continue;
    const dt = Math.min(0.05, (now - room.lastTick) / 1000);
    room.lastTick = now;
    room.timeLeft -= dt;
    room.players.forEach(p => {
      const min = p.side === 0 ? 35 : WIDTH / 2 + 15;
      const max = p.side === 0 ? WIDTH / 2 - 15 : WIDTH - 35;
      p.x = Math.max(min, Math.min(max, p.x + p.direction * 430 * dt));
    });
    room.nextSpawn -= dt;
    if (room.nextSpawn <= 0) {
      const side = Math.random() < 0.5 ? 0 : 1;
      const min = side === 0 ? 45 : WIDTH / 2 + 30;
      const max = side === 0 ? WIDTH / 2 - 30 : WIDTH - 45;
      const roll = Math.random();
      room.items.push({
        id: ++room.nextItem, side, x: min + Math.random() * (max - min), y: -25,
        type: roll < 0.18 ? "bomb" : roll < 0.29 ? "gem" : "star",
        vy: 165 + Math.random() * 80
      });
      room.nextSpawn = Math.max(0.28, 0.72 - (MATCH_SECONDS - room.timeLeft) / 150);
    }
    room.items.forEach(o => {
      o.y += o.vy * dt;
      if (o.y > HEIGHT + 30) o.dead = true;
      const p = room.players[o.side];
      if (!o.dead && Math.abs(o.x - p.x) < 38 && Math.abs(o.y - 535) < 28) {
        o.dead = true;
        if (o.type === "bomb") p.lives = Math.max(0, p.lives - 1);
        else p.score += o.type === "gem" ? 25 : 10;
      }
    });
    room.items = room.items.filter(o => !o.dead);
    if (room.timeLeft <= 0 || room.players.some(p => p.lives <= 0)) finish(room);
    else emitRoom(room);
  }
}, 50);

server.listen(PORT, "0.0.0.0", () => console.log(`Neon Snack Showdown running on port ${PORT}`));
