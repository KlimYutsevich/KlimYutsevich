import type { IncomingMessage } from "node:http";
import { Server } from "socket.io";
import type { Database } from "@finlad/database";
import { authenticate } from "./auth";

export function liveUpdates(
  db: Database,
  allowed: (req: IncomingMessage) => boolean,
) {
  const io = new Server({
    path: "/api/live",
    allowRequest: (req, done) => done(null, allowed(req)),
    transports: ["websocket"],
    maxHttpBufferSize: 4096,
  });
  io.use(async (socket, next) => {
    try {
      const session = await authenticate(
        db,
        "Bearer " + socket.handshake.auth.token,
      );
      socket.data.session = session;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });
  io.on("connection", (socket) => {
    const { personId, expires, digest } = socket.data.session;
    socket.join([personId, digest]);
    const timer = setTimeout(
      () => socket.disconnect(true),
      expires.getTime() - Date.now(),
    );
    socket.once("disconnect", () => clearTimeout(timer));
  });
  // Only invalidate the cache. Financial records always require a fresh authorized read.
  async function notify(spaceId: string, removed?: string) {
    const members = await db.membership.findMany({
      where: { spaceId },
      select: { personId: true },
    });
    const ids = members.map((member) => member.personId);
    if (removed) ids.push(removed);
    if (ids.length) io.to(ids).emit("refresh");
  }
  return { io, notify };
}
