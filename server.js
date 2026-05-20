import { createServer } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { extname, join, normalize, relative, resolve } from "node:path";
import { randomUUID } from "node:crypto";

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "0.0.0.0";
const rootDir = process.cwd();
const publicDir = resolve(rootDir, "public");
const giftsPath = resolve(rootDir, "data", "gifts.json");
const reservationsDir = resolve(process.env.RESERVATIONS_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || join(rootDir, "data"));
const reservationsPath = resolve(reservationsDir, "reservations.json");

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon"
};

let reservationQueue = Promise.resolve();

const sendJson = (res, status, payload) => {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
};

const readJson = async (path, fallback) => {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
};

const writeJson = async (path, value) => {
  const tempPath = `${path}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(tempPath, path);
};

const parseBody = (req) =>
  new Promise((resolveBody, rejectBody) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        rejectBody(new Error("El cuerpo de la solicitud es demasiado grande."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolveBody(body ? JSON.parse(body) : {});
      } catch {
        rejectBody(new Error("JSON inválido."));
      }
    });
    req.on("error", rejectBody);
  });

const getAvailableGifts = async () => {
  const gifts = await readJson(giftsPath, []);
  const reservations = await readJson(reservationsPath, []);
  const reservedByGift = reservations.reduce((totals, reservation) => {
    totals[reservation.giftId] = (totals[reservation.giftId] || 0) + Number(reservation.quantity || 0);
    return totals;
  }, {});

  return gifts
    .map((gift) => ({
      ...gift,
      remaining: Math.max(0, Number(gift.quantity || 0) - (reservedByGift[gift.id] || 0))
    }))
    .filter((gift) => gift.remaining > 0);
};

const withReservationLock = (operation) => {
  const next = reservationQueue.then(operation, operation);
  reservationQueue = next.catch(() => {});
  return next;
};

const handleReserve = async (req, res) => {
  try {
    const payload = await parseBody(req);
    const guestName = String(payload.guestName || "").trim().slice(0, 80);
    const giftId = String(payload.giftId || "").trim();
    const quantity = 1;

    if (!guestName) {
      sendJson(res, 400, { message: "Ingresa tu nombre para separar un regalo." });
      return;
    }

    if (!giftId) {
      sendJson(res, 400, { message: "Selecciona un regalo." });
      return;
    }

    await withReservationLock(async () => {
      const gifts = await readJson(giftsPath, []);
      const reservations = await readJson(reservationsPath, []);
      const gift = gifts.find((item) => item.id === giftId);

      if (!gift) {
        sendJson(res, 404, { message: "Ese regalo no existe." });
        return;
      }

      const alreadyReserved = reservations
        .filter((reservation) => reservation.giftId === giftId)
        .reduce((total, reservation) => total + Number(reservation.quantity || 0), 0);
      const remaining = Math.max(0, Number(gift.quantity || 0) - alreadyReserved);

      if (remaining <= 0) {
        sendJson(res, 409, { message: "Ese regalo ya fue separado." });
        return;
      }

      if (quantity > remaining) {
        sendJson(res, 409, { message: `Solo quedan ${remaining} disponibles.` });
        return;
      }

      reservations.push({
        id: randomUUID(),
        giftId,
        giftName: gift.name,
        guestName,
        quantity,
        createdAt: new Date().toISOString()
      });

      await writeJson(reservationsPath, reservations);
      sendJson(res, 201, {
        message: "Regalo separado.",
        gift: {
          ...gift,
          remaining: remaining - quantity
        }
      });
    });
  } catch (error) {
    sendJson(res, 500, { message: error.message || "No se pudo separar el regalo." });
  }
};

const sendStatic = async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = normalize(join(publicDir, requestPath));

  if (relative(publicDir, filePath).startsWith("..")) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  const stream = createReadStream(filePath);
  stream.on("open", () => {
    res.writeHead(200, {
      "Content-Type": contentTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    stream.pipe(res);
  });
  stream.on("error", () => {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("No encontrado");
  });
};

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url?.startsWith("/api/gifts")) {
    sendJson(res, 200, { gifts: await getAvailableGifts() });
    return;
  }

  if (req.method === "POST" && req.url === "/api/reserve") {
    await handleReserve(req, res);
    return;
  }

  if (req.method === "GET" || req.method === "HEAD") {
    await sendStatic(req, res);
    return;
  }

  sendJson(res, 405, { message: "Método no permitido." });
});

await mkdir(reservationsDir, { recursive: true });

server.listen(port, host, () => {
  console.log(`Baby Shower Gabriel disponible en http://${host}:${port}`);
});
