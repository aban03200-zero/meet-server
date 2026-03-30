const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

// Static files
app.use(express.static(path.join(__dirname, "public")));

// Room management
const rooms = new Map(); // roomId -> Set of { socketId, username, peerId }

// Generate room ID
app.get("/create-room", (req, res) => {
  const roomId = uuidv4().slice(0, 8);
  res.json({ roomId });
});

// Serve index for all routes
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ──────────────────────────────────────────
// Socket.io Signaling
// ──────────────────────────────────────────
io.on("connection", (socket) => {
  console.log(`[+] Socket connected: ${socket.id}`);

  // ── Join Room ──
  socket.on("join-room", ({ roomId, username }) => {
    socket.join(roomId);

    if (!rooms.has(roomId)) rooms.set(roomId, new Map());
    const room = rooms.get(roomId);

    // Get existing participants before adding self
    const existingUsers = Array.from(room.values());

    // Add self to room
    room.set(socket.id, { socketId: socket.id, username });

    console.log(`[Room ${roomId}] ${username} joined (${room.size} total)`);

    // Tell the new user about existing participants
    socket.emit("room-users", existingUsers);

    // Tell existing users about new participant
    socket.to(roomId).emit("user-joined", {
      socketId: socket.id,
      username,
    });

    // Store context on socket
    socket.roomId = roomId;
    socket.username = username;
  });

  // ── WebRTC Signaling Relay ──
  socket.on("offer", ({ to, offer }) => {
    io.to(to).emit("offer", {
      from: socket.id,
      username: socket.username,
      offer,
    });
  });

  socket.on("answer", ({ to, answer }) => {
    io.to(to).emit("answer", {
      from: socket.id,
      answer,
    });
  });

  socket.on("ice-candidate", ({ to, candidate }) => {
    io.to(to).emit("ice-candidate", {
      from: socket.id,
      candidate,
    });
  });

  // ── Chat Messages ──
  socket.on("chat-message", ({ roomId, message }) => {
    io.to(roomId).emit("chat-message", {
      socketId: socket.id,
      username: socket.username,
      message,
      timestamp: new Date().toISOString(),
    });
  });

  // ── Media State Changes ──
  socket.on("media-state", ({ roomId, video, audio }) => {
    socket.to(roomId).emit("peer-media-state", {
      socketId: socket.id,
      video,
      audio,
    });
  });

  // ── Disconnect ──
  socket.on("disconnect", () => {
    const { roomId, username } = socket;
    if (roomId && rooms.has(roomId)) {
      const room = rooms.get(roomId);
      room.delete(socket.id);
      if (room.size === 0) rooms.delete(roomId);
      console.log(`[-] ${username} left room ${roomId}`);
    }
    io.to(roomId).emit("user-left", { socketId: socket.id });
    console.log(`[-] Socket disconnected: ${socket.id}`);
  });
});

// ──────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🎥 Video Chat Server running at http://localhost:${PORT}\n`);
});
