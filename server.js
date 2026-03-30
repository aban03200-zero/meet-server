const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { v4: uuidv4 } = require("uuid");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

// ── CORS: Vercel 등 외부 도메인 요청 허용 ──
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

// 서버 상태 확인
app.get("/", (req, res) => {
  res.json({ status: "ok", rooms: rooms.size });
});

// Room management
const rooms = new Map();

// 방 ID 생성
app.get("/create-room", (req, res) => {
  const roomId = uuidv4().slice(0, 8);
  res.json({ roomId });
});

// ──────────────────────────────────────────
// Socket.io 시그널링
// ──────────────────────────────────────────
io.on("connection", (socket) => {
  console.log(`[+] 연결됨: ${socket.id}`);

  socket.on("join-room", ({ roomId, username }) => {
    socket.join(roomId);

    if (!rooms.has(roomId)) rooms.set(roomId, new Map());
    const room = rooms.get(roomId);
    const existingUsers = Array.from(room.values());

    room.set(socket.id, { socketId: socket.id, username });
    console.log(`[방 ${roomId}] ${username} 입장 (${room.size}명)`);

    socket.emit("room-users", existingUsers);
    socket.to(roomId).emit("user-joined", { socketId: socket.id, username });

    socket.roomId = roomId;
    socket.username = username;
  });

  socket.on("offer", ({ to, offer }) => {
    io.to(to).emit("offer", { from: socket.id, username: socket.username, offer });
  });

  socket.on("answer", ({ to, answer }) => {
    io.to(to).emit("answer", { from: socket.id, answer });
  });

  socket.on("ice-candidate", ({ to, candidate }) => {
    io.to(to).emit("ice-candidate", { from: socket.id, candidate });
  });

  socket.on("chat-message", ({ roomId, message }) => {
    io.to(roomId).emit("chat-message", {
      socketId: socket.id,
      username: socket.username,
      message,
      timestamp: new Date().toISOString(),
    });
  });

  socket.on("media-state", ({ roomId, video, audio }) => {
    socket.to(roomId).emit("peer-media-state", { socketId: socket.id, video, audio });
  });

  socket.on("disconnect", () => {
    const { roomId, username } = socket;
    if (roomId && rooms.has(roomId)) {
      const room = rooms.get(roomId);
      room.delete(socket.id);
      if (room.size === 0) rooms.delete(roomId);
    }
    if (roomId) io.to(roomId).emit("user-left", { socketId: socket.id });
    console.log(`[-] 연결 종료: ${socket.id}`);
  });
});

// ──────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎥 서버 실행 중: http://localhost:${PORT}`);
});
