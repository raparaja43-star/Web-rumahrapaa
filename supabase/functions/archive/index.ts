const corsHeaders = {
  "Access-Control-Allow-Origin": "https://raparaja43-star.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

const encoder = new TextEncoder();
const baseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const archivePin = Deno.env.get("ARCHIVE_PIN");
const sessionSecret = Deno.env.get("ARCHIVE_SESSION_SECRET");
const adminPassword = Deno.env.get("ADMIN_PASSWORD");
const videoCompressSecret = Deno.env.get("VIDEO_COMPRESS_SECRET");
const maxArchiveVideoSize = 50 * 1024 * 1024;
const maxSecretRoomVideoSize = 20 * 1024 * 1024;
const maxFunctionRequestSize = 10 * 1024 * 1024;
const allowedVideoTypes = new Set(["video/mp4", "video/webm", "video/quicktime", "video/3gpp"]);
const maxVideoCompressionInputSize = 150 * 1024 * 1024;
const allowedStoryThemes = new Set([
  "cerpen", "aurora", "sunset", "sakura", "ocean", "lavender",
  "emerald", "golden", "rose", "midnight", "celestial",
]);
const allowedPortfolioVisitors = new Map([
  ["rapa syahreza", { birthdate: "2009-02-09", displayName: "Rapa Syahreza" }],
  ["virnie media", { birthdate: "2007-06-10", displayName: "Virnie Media" }],
  ["ayu safitri", { birthdate: "1994-07-03", displayName: "Ayu Safitri" }],
  ["ines septiani", { birthdate: "1998-12-16", displayName: "Ines Septiani" }],
  ["clara guspita", { birthdate: "2009-08-15", displayName: "Clara Guspita" }],
  ["suryani", { birthdate: "1981-11-10", displayName: "Suryani" }],
]);

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function hmac(value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(sessionSecret!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

async function makeVideoCompressionToken(maxOutputBytes: number) {
  if (!videoCompressSecret || videoCompressSecret.length < 32) {
    throw new Error("Layanan kompresi video belum dikonfigurasi.");
  }
  if (maxOutputBytes !== maxArchiveVideoSize && maxOutputBytes !== maxSecretRoomVideoSize) {
    throw new Error("Batas ukuran kompresi tidak valid.");
  }
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify({
    expiresAt,
    maxInputBytes: maxVideoCompressionInputSize,
    maxOutputBytes,
    nonce: crypto.randomUUID(),
  })));
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(videoCompressSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = bytesToBase64Url(new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(payload)),
  ));
  return `${payload}.${signature}`;
}

async function hash(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function checkPin(pin: string) {
  return constantTimeEqual(await hash(pin), await hash(archivePin!));
}

async function makeSession() {
  const payload = `${Math.floor(Date.now() / 1000) + 3600}.${crypto.randomUUID()}`;
  return `${payload}.${await hmac(payload)}`;
}

async function makeAdminSession() {
  const payload = `${Math.floor(Date.now() / 1000) + 3600}.${crypto.randomUUID()}`;
  return `${payload}.${await hmac(`admin-session:${payload}`)}`;
}

async function isValidSession(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3 || !/^\d+$/.test(parts[0])) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  if (Number(parts[0]) < Math.floor(Date.now() / 1000)) return false;
  const expected = await hmac(payload);
  return constantTimeEqual(encoder.encode(expected), encoder.encode(parts[2]));
}

async function isValidAdminSession(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3 || !/^\d+$/.test(parts[0]) || !/^[0-9a-f-]{36}$/i.test(parts[1])) return false;
  if (Number(parts[0]) < Math.floor(Date.now() / 1000)) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = await hmac(`admin-session:${payload}`);
  return constantTimeEqual(encoder.encode(expected), encoder.encode(parts[2]));
}

function getRoomCredentials(roomNameValue: unknown, pinValue: unknown) {
  const roomName = typeof roomNameValue === "string" ? roomNameValue.trim().normalize("NFKC") : "";
  const pin = typeof pinValue === "string" ? pinValue.trim() : "";
  if (!roomName || Array.from(roomName).length > 60 || /[\u0000-\u001f\u007f]/.test(roomName)) {
    throw new Error("Nama ruang wajib diisi dan maksimal 60 karakter.");
  }
  if (!/^\d{6}$/.test(pin)) throw new Error("PIN ruang harus terdiri dari 6 digit.");
  return { roomName, normalizedName: roomName.toLowerCase().replace(/\s+/g, " "), pin };
}

function getPortfolioVisitorName(value: unknown) {
  const name = typeof value === "string" ? value.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ") : "";
  if (!name || Array.from(name).length > 60 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new Error("Masukkan nama lengkap yang valid.");
  }
  return name;
}

function getPortfolioVisitorBirthdate(value: unknown) {
  const birthdate = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) {
    throw new Error("Pilih tanggal lahir yang valid.");
  }
  return birthdate;
}

async function deriveRoomPinHash(pin: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 310_000, hash: "SHA-256" },
    key,
    256,
  );
  return bytesToBase64Url(new Uint8Array(bits));
}

function decodeBase64Url(value: string) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), (character) => character.charCodeAt(0));
}

async function makeSecretRoomSession(roomId: string) {
  const payload = `${roomId}.${Math.floor(Date.now() / 1000) + 3600}.${crypto.randomUUID()}`;
  return `${payload}.${await hmac(`secret-room-session:${payload}`)}`;
}

async function getSecretRoomId(token: string) {
  const parts = token.split(".");
  if (parts.length !== 4 || !/^[0-9a-f-]{36}$/i.test(parts[0]) || !/^\d+$/.test(parts[1])) return null;
  if (Number(parts[1]) < Math.floor(Date.now() / 1000)) return null;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = await hmac(`secret-room-session:${payload}`);
  return constantTimeEqual(encoder.encode(expected), encoder.encode(parts[3])) ? parts[0] : null;
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return { apikey: serviceKey!, Authorization: `Bearer ${serviceKey!}`, ...extra };
}

async function rest(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("apikey", serviceKey!);
  headers.set("Authorization", `Bearer ${serviceKey!}`);
  if (!headers.has("Content-Type") && init.body) headers.set("Content-Type", "application/json");
  const result = await fetch(`${baseUrl}/rest/v1/${path}`, { ...init, headers });
  if (!result.ok) {
    let message = "Penyimpanan arsip gagal memproses permintaan.";
    try {
      const error = await result.json();
      if (typeof error.message === "string") message = error.message;
    } catch {
      // Keep the generic storage error when the service response is not JSON.
    }
    throw new Error(message);
  }
  if (result.status === 204) return null;
  return await result.json();
}

async function storageSignedUrl(objectName: string) {
  const result = await fetch(`${baseUrl}/storage/v1/object/sign/kenangan/${encodeURIComponent(objectName)}`, {
    method: "POST",
    headers: serviceHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  if (!result.ok) throw new Error("Tidak dapat membuat tautan media privat.");
  const data = await result.json();
  const path = data.signedURL ?? data.signedUrl;
  if (typeof path !== "string") throw new Error("Tautan media tidak valid.");
  return path.startsWith("http") ? path : `${baseUrl}/storage/v1${path}`;
}

async function uploadStoryBackground(value: unknown): Promise<string | null> {
  if (value === undefined || value === null || value === "") return null;
  const encoded = typeof value === "string" ? value : "";
  if (!encoded || encoded.length > 4_900_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error("Gambar latar kosong atau terlalu besar.");
  }
  let image: Uint8Array;
  try {
    image = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  } catch {
    throw new Error("Format data gambar latar tidak valid.");
  }
  if (image.length > 3.5 * 1024 * 1024 || image.length < 3 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
    throw new Error("Gambar latar harus berupa JPEG dengan ukuran maksimal 3,5 MB setelah diproses.");
  }
  const objectName = `story-background-${crypto.randomUUID()}.jpg`;
  const uploaded = await fetch(
    `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(objectName)}`,
    {
      method: "POST",
      headers: serviceHeaders({ "Content-Type": "image/jpeg", "x-upsert": "false" }),
      body: image,
    },
  );
  if (!uploaded.ok) throw new Error(`Gagal menyimpan gambar latar (${uploaded.status}).`);
  return objectName;
}

async function deleteStoredObject(objectName: string) {
  const removed = await fetch(
    `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(objectName)}`,
    { method: "DELETE", headers: serviceHeaders() },
  );
  if (!removed.ok && removed.status !== 404) throw new Error("Gambar latar gagal dihapus dari penyimpanan.");
}

async function signStoryBackgrounds<T extends { background_object_name?: string | null }>(stories: T[]) {
  return await Promise.all(stories.map(async (story) => ({
    ...story,
    backgroundUrl: typeof story.background_object_name === "string"
      ? await storageSignedUrl(story.background_object_name)
      : null,
  })));
}

function validVideoSignature(video: Uint8Array, contentType: string) {
  if (contentType === "video/webm") {
    return video.length >= 4 && video[0] === 0x1a && video[1] === 0x45 && video[2] === 0xdf && video[3] === 0xa3;
  }
  if (contentType === "video/mp4" || contentType === "video/quicktime" || contentType === "video/3gpp") {
    return video.length >= 12
      && video[4] === 0x66 && video[5] === 0x74 && video[6] === 0x79 && video[7] === 0x70;
  }
  return false;
}

async function cleanupExpiredVideoReservations(roomId: string | null) {
  const table = roomId ? "secret_room_videos" : "archive_videos";
  const roomFilter = roomId ? `&room_id=eq.${encodeURIComponent(roomId)}` : "";
  const expired = await rest(
    `${table}?upload_expires_at=lt.${encodeURIComponent(new Date().toISOString())}${roomFilter}&select=id,object_name`,
  ) as { id: string; object_name: string }[];
  for (const reservation of expired) {
    const removed = await fetch(
      `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(reservation.object_name)}`,
      { method: "DELETE", headers: serviceHeaders() },
    );
    if (!removed.ok && removed.status !== 404) {
      throw new Error("Tidak dapat membersihkan upload video yang kedaluwarsa.");
    }
    await rest(
      `${table}?id=eq.${encodeURIComponent(reservation.id)}&upload_expires_at=not.is.null`,
      { method: "DELETE" },
    );
  }
}

async function uploadVideo(body: Record<string, unknown>, roomId: string | null = null) {
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  const contentType = typeof body.contentType === "string" ? body.contentType.toLowerCase() : "";
  const size = typeof body.size === "number" ? body.size : 0;
  const maxVideoSize = roomId ? maxSecretRoomVideoSize : maxArchiveVideoSize;
  if (caption.length > 200) return response({ error: "Caption video maksimal 200 karakter." }, 400);
  if (!allowedVideoTypes.has(contentType)) return response({ error: "Format video harus MP4, WebM, MOV, atau 3GP." }, 415);
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxVideoSize) {
    return response({ error: `Ukuran video harus lebih dari 0 dan maksimal ${maxVideoSize / (1024 * 1024)} MB.` }, 400);
  }

  await cleanupExpiredVideoReservations(roomId);
  let reservations: { id: string; object_name: string }[];
  try {
    reservations = roomId
      ? await rest("rpc/archive_reserve_secret_room_video", {
        method: "POST",
        body: JSON.stringify({ p_room_id: roomId, p_caption: caption, p_content_type: contentType }),
      })
      : await rest("rpc/archive_reserve_video", {
        method: "POST",
        body: JSON.stringify({ p_caption: caption, p_content_type: contentType }),
      });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes("maksimal 2 video") || error.message.includes("maksimal 1 video")
    )) {
      return response({ error: error.message }, 409);
    }
    throw error;
  }
  const reservation = reservations[0];
  if (!reservation) throw new Error("Tidak dapat menyiapkan penyimpanan video.");
  const table = roomId ? "secret_room_videos" : "archive_videos";

  try {
    const signed = await fetch(
      `${baseUrl}/storage/v1/object/upload/sign/kenangan/${encodeURIComponent(reservation.object_name)}`,
      {
        method: "POST",
        headers: serviceHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ upsert: false }),
      },
    );
    if (!signed.ok) throw new Error(`Tidak dapat menyiapkan upload video (${signed.status}).`);
    const signedData = await signed.json();
    if (typeof signedData.token !== "string" || !signedData.token) {
      throw new Error("Supabase tidak mengembalikan token upload yang valid.");
    }
    return response({
      ok: true,
      upload: {
        id: reservation.id,
        objectName: reservation.object_name,
        token: signedData.token,
      },
    });
  } catch (error) {
    await rest(`${table}?id=eq.${encodeURIComponent(reservation.id)}`, { method: "DELETE" });
    throw error;
  }
}

async function verifyStoredVideo(objectName: string, contentType: string, maxVideoSize: number) {
  const encodedName = encodeURIComponent(objectName);
  const infoResponse = await fetch(`${baseUrl}/storage/v1/object/info/kenangan/${encodedName}`, {
    headers: serviceHeaders(),
  });
  if (!infoResponse.ok) throw new Error("Video belum ditemukan di penyimpanan.");
  const info = await infoResponse.json();
  const metadata = info.metadata ?? {};
  const sizeValue = metadata.size ?? metadata.contentLength ?? info.size ?? info.contentLength;
  const size = Number(sizeValue);
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new Error("Ukuran video di penyimpanan tidak dapat diverifikasi.");
  }
  if (size > maxVideoSize) {
    throw new Error(`Ukuran video melebihi batas ${maxVideoSize / (1024 * 1024)} MB.`);
  }

  const storedType = String(
    metadata.mimetype ?? metadata.contentType ?? info.mimetype ?? info.contentType ?? "",
  ).split(";")[0].trim().toLowerCase();
  if (storedType && storedType !== contentType) {
    throw new Error("Format video di penyimpanan tidak sesuai dengan format yang dipilih.");
  }

  const sampleResponse = await fetch(`${baseUrl}/storage/v1/object/kenangan/${encodedName}`, {
    headers: serviceHeaders({ Range: "bytes=0-11" }),
  });
  if (!sampleResponse.ok || !sampleResponse.body) throw new Error("Tidak dapat memeriksa format video.");
  const reader = sampleResponse.body.getReader();
  const sample = new Uint8Array(12);
  let length = 0;
  try {
    while (length < sample.length) {
      const { value, done } = await reader.read();
      if (done) break;
      const amount = Math.min(value.length, sample.length - length);
      sample.set(value.subarray(0, amount), length);
      length += amount;
    }
  } finally {
    await reader.cancel();
  }
  if (!validVideoSignature(sample.subarray(0, length), contentType)) {
    throw new Error("Isi file tidak sesuai dengan format video yang dipilih.");
  }
  return size;
}

async function completeVideoUpload(body: Record<string, unknown>, roomId: string | null = null) {
  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID upload video tidak valid." }, 400);
  const table = roomId ? "secret_room_videos" : "archive_videos";
  const maxVideoSize = roomId ? maxSecretRoomVideoSize : maxArchiveVideoSize;
  const roomFilter = roomId ? `&room_id=eq.${encodeURIComponent(roomId)}` : "";
  const rows = await rest(
    `${table}?id=eq.${encodeURIComponent(id)}&upload_expires_at=gt.${encodeURIComponent(new Date().toISOString())}${roomFilter}&select=id,object_name,caption,content_type`,
  ) as { id: string; object_name: string; caption: string; content_type: string }[];
  const reservation = rows[0];
  if (!reservation) return response({ error: "Upload video tidak ditemukan atau sudah kedaluwarsa." }, 404);

  try {
    await verifyStoredVideo(reservation.object_name, reservation.content_type, maxVideoSize);
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : "Video yang diunggah tidak valid." }, 400);
  }
  const videoUrl = await storageSignedUrl(reservation.object_name);
  await rest(
    roomId ? "rpc/archive_confirm_secret_room_video_upload" : "rpc/archive_confirm_video_upload",
    {
      method: "POST",
      body: JSON.stringify(roomId
        ? { p_video_id: id, p_room_id: roomId }
        : { p_video_id: id }),
    },
  );
  return response({
    ok: true,
    video: {
      id: reservation.id,
      object_name: reservation.object_name,
      caption: reservation.caption,
      content_type: reservation.content_type,
      videoUrl,
    },
  });
}

async function abortVideoUpload(body: Record<string, unknown>, roomId: string | null = null) {
  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID upload video tidak valid." }, 400);
  const table = roomId ? "secret_room_videos" : "archive_videos";
  const roomFilter = roomId ? `&room_id=eq.${encodeURIComponent(roomId)}` : "";
  const rows = await rest(
    `${table}?id=eq.${encodeURIComponent(id)}&upload_expires_at=not.is.null${roomFilter}&select=object_name`,
  ) as { object_name: string }[];
  if (!rows.length) return response({ ok: true });

  const removed = await fetch(
    `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
    { method: "DELETE", headers: serviceHeaders() },
  );
  if (!removed.ok && removed.status !== 404) throw new Error("Upload video gagal dibersihkan dari penyimpanan.");
  await rest(
    `${table}?id=eq.${encodeURIComponent(id)}&upload_expires_at=not.is.null${roomFilter}`,
    { method: "DELETE" },
  );
  return response({ ok: true });
}

async function updateMediaCaption(body: Record<string, unknown>, table: string, roomId: string | null = null) {
  const id = typeof body.id === "string" ? body.id : "";
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID media tidak valid." }, 400);
  if (caption.length > 200) return response({ error: "Caption maksimal 200 karakter." }, 400);
  const roomFilter = roomId ? `&room_id=eq.${encodeURIComponent(roomId)}` : "";
  const rows = await rest(
    `${table}?id=eq.${encodeURIComponent(id)}${roomFilter}&select=id,caption`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ caption }),
    },
  ) as { id: string; caption: string }[];
  if (!rows.length) return response({ error: "Media tidak ditemukan di ruang ini." }, 404);
  return response({ caption: rows[0].caption });
}

function getIp(request: Request) {
  return request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
    || "unknown";
}

async function getIpHash(request: Request) {
  return bytesToBase64Url(await hmac(`archive-ip:${getIp(request)}`));
}

async function getAdminIpHash(request: Request) {
  return bytesToBase64Url(await hmac(`admin-ip:${getIp(request)}`));
}

async function handleAdminLogin(request: Request, body: Record<string, unknown>) {
  if (!adminPassword || adminPassword.length < 16 || adminPassword.length > 128) {
    return response({ error: "Login admin belum dikonfigurasi dengan aman. Atur ADMIN_PASSWORD minimal 16 karakter." }, 503);
  }
  const username = typeof body.username === "string" ? body.username.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ") : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 16 || password.length > 128) {
    return response({ error: "Kata sandi admin harus terdiri dari 16 hingga 128 karakter." }, 400);
  }
  const ipHash = await getAdminIpHash(request);
  const blocked = await rest("rpc/admin_login_ip_is_blocked", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  if (blocked === true) return response({ error: "Terlalu banyak percobaan login admin. Coba lagi setelah 15 menit." }, 429);

  const passwordMatches = constantTimeEqual(await hash(password), await hash(adminPassword));
  if (username !== "rapa syahreza" || !passwordMatches) {
    await rest("rpc/admin_record_login_failure", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    return response({ error: "Identitas atau kata sandi admin salah." }, 401);
  }

  await rest("rpc/admin_clear_login_failures", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  return response({ session: await makeAdminSession(), expiresIn: 3600 });
}

async function listHomepagePhotos() {
  const photos = await rest(
    "admin_homepage_photos?select=id,object_name,caption,created_at&order=created_at.desc&limit=100",
  ) as { id: string; object_name: string; caption: string; created_at: string }[];
  return await Promise.all(photos.map(async (photo) => ({
    id: photo.id,
    caption: photo.caption,
    created_at: photo.created_at,
    photoUrl: await storageSignedUrl(photo.object_name),
  })));
}

async function handleAdminPhotoUpload(body: Record<string, unknown>) {
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  const image = body.image instanceof Uint8Array ? body.image : null;
  if (!image || image.length < 3 || image.length > 3.5 * 1024 * 1024
    || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
    return response({ error: "Foto harus berupa JPEG maksimal 3,5 MB setelah diproses." }, 400);
  }
  if (!caption || caption.length > 200) return response({ error: "Caption wajib diisi dan maksimal 200 karakter." }, 400);

  const existing = await rest("admin_homepage_photos?select=id&limit=100") as { id: string }[];
  if (existing.length >= 100) return response({ error: "Galeri halaman depan sudah mencapai 100 foto." }, 409);

  const objectName = `homepage-${crypto.randomUUID()}.jpg`;
  const uploaded = await fetch(`${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(objectName)}`, {
    method: "POST",
    headers: serviceHeaders({ "Content-Type": "image/jpeg", "x-upsert": "false" }),
    body: image,
  });
  if (!uploaded.ok) throw new Error(`Gagal mengunggah foto halaman depan (${uploaded.status}).`);

  let rows: { id: string; object_name: string; caption: string; created_at: string }[];
  try {
    rows = await rest("admin_homepage_photos?select=id,object_name,caption,created_at", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ object_name: objectName, caption }),
    });
  } catch (error) {
    try {
      await deleteStoredObject(objectName);
    } catch (cleanupError) {
      console.error("Homepage photo cleanup failed", cleanupError);
      throw new Error("Foto gagal disimpan dan file unggahan tidak dapat dibersihkan.");
    }
    throw error;
  }
  if (!rows[0]) throw new Error("Foto halaman depan gagal disimpan.");
  return response({
    photo: {
      id: rows[0].id,
      caption: rows[0].caption,
      created_at: rows[0].created_at,
      photoUrl: await storageSignedUrl(objectName),
    },
  }, 201);
}

async function handleAdmin(request: Request, body: Record<string, unknown>) {
  if (body.action === "admin_login") return await handleAdminLogin(request, body);
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!await isValidAdminSession(token)) return response({ error: "Sesi admin berakhir. Silakan masuk kembali." }, 401);

  switch (body.action) {
    case "admin_dashboard": {
      const locations = await rest(
        "location_shares?select=id,latitude,longitude,accuracy_meters,device_type,device_model,platform,browser_name,battery_level,battery_charging,screen_width,screen_height,network_type,created_at,expires_at&order=created_at.desc&limit=500",
      );
      return response({ locations, photos: await listHomepagePhotos() });
    }
    case "admin_photo_upload":
      return await handleAdminPhotoUpload(body);
    case "admin_photo_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID foto tidak valid." }, 400);
      const rows = await rest(
        `admin_homepage_photos?id=eq.${encodeURIComponent(id)}&select=id,object_name`,
      ) as { id: string; object_name: string }[];
      if (!rows[0]) return response({ error: "Foto halaman depan tidak ditemukan." }, 404);
      await deleteStoredObject(rows[0].object_name);
      await rest(`admin_homepage_photos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return response({ ok: true });
    }
    default:
      return response({ error: "Permintaan admin tidak dikenal." }, 400);
  }
}

async function unlock(request: Request, body: Record<string, unknown>) {
  const pin = typeof body.pin === "string" ? body.pin : "";
  if (!/^\d{6}$/.test(pin)) return response({ error: "PIN harus terdiri dari 6 angka." }, 400);
  const ipHash = await getIpHash(request);
  const blocked = await rest("rpc/archive_ip_is_blocked", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  if (blocked === true) return response({ error: "Terlalu banyak percobaan. Coba lagi setelah 15 menit." }, 429);

  if (!await checkPin(pin)) {
    await rest("rpc/archive_record_pin_failure", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    return response({ error: "PIN tidak cocok." }, 401);
  }

  await rest("rpc/archive_clear_pin_failures", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  return response({ session: await makeSession() });
}

async function handleSecretRoom(request: Request, body: Record<string, unknown>) {
  if (body.action === "secret_room_create") {
    let credentials: ReturnType<typeof getRoomCredentials>;
    try {
      credentials = getRoomCredentials(body.roomName, body.pin);
    } catch (error) {
      return response({ error: error instanceof Error ? error.message : "Nama ruang atau PIN tidak valid." }, 400);
    }
    if (credentials.normalizedName === "__portfolio__") {
      return response({ error: "Nama ruang tersebut tidak tersedia." }, 400);
    }

    const identity = JSON.stringify([credentials.normalizedName, credentials.pin]);
    const passwordKey = await hmac(`secret-room-identity:${identity}`);
    const existing = await rest(`secret_rooms?password_key=eq.${encodeURIComponent(passwordKey)}&select=id`);
    if (existing.length) {
      return response({ error: "Ruang dengan nama dan PIN tersebut sudah ada. Gunakan Buka ruang untuk masuk." }, 409);
    }

    const salt = crypto.getRandomValues(new Uint8Array(16));
    let rows: { id: string }[];
    try {
      rows = await rest("secret_rooms?select=id", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          password_key: passwordKey,
          password_salt: bytesToBase64Url(salt),
          password_hash: await deriveRoomPinHash(credentials.pin, salt),
          room_name: credentials.roomName,
        }),
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("duplicate key")) {
        return response({ error: "Ruang dengan nama dan PIN tersebut sudah ada. Gunakan Buka ruang untuk masuk." }, 409);
      }
      throw error;
    }
    const room = rows[0] as { id: string } | undefined;
    if (!room) throw new Error("Ruang rahasia gagal dibuat.");
    return response({ session: await makeSecretRoomSession(room.id) }, 201);
  }

  if (body.action === "secret_room_unlock") {
    let credentials: ReturnType<typeof getRoomCredentials>;
    try {
      credentials = getRoomCredentials(body.roomName, body.pin);
    } catch (error) {
      return response({ error: error instanceof Error ? error.message : "Nama ruang atau PIN tidak valid." }, 400);
    }

    const ipHash = await getIpHash(request);
    const blocked = await rest("rpc/archive_ip_is_blocked", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    if (blocked === true) return response({ error: "Terlalu banyak percobaan. Coba lagi setelah 15 menit." }, 429);

    const identity = JSON.stringify([credentials.normalizedName, credentials.pin]);
    const passwordKey = await hmac(`secret-room-identity:${identity}`);
    const rows = await rest(
      `secret_rooms?password_key=eq.${encodeURIComponent(passwordKey)}&select=id,password_salt,password_hash`,
    );
    const room = rows[0] as { id: string; password_salt: string; password_hash: string } | undefined;
    const derivedHash = await deriveRoomPinHash(
      credentials.pin,
      room ? decodeBase64Url(room.password_salt) : new Uint8Array(16),
    );
    const matches = Boolean(room && constantTimeEqual(encoder.encode(derivedHash), encoder.encode(room.password_hash)));
    if (!matches || !room) {
      await rest("rpc/archive_record_pin_failure", {
        method: "POST",
        body: JSON.stringify({ p_ip_hash: ipHash }),
      });
      return response({ error: "Ruang tidak ditemukan atau sandi salah." }, 401);
    }

    await rest("rpc/archive_clear_pin_failures", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    return response({ session: await makeSecretRoomSession(room.id) });
  }

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const roomId = await getSecretRoomId(token);
  if (!roomId) return response({ error: "Sesi ruang rahasia berakhir. Masukkan sandi lagi." }, 401);
  const roomMetadata = await rest(`secret_rooms?id=eq.${encodeURIComponent(roomId)}&select=is_portfolio`);
  const isPortfolio = roomMetadata[0]?.is_portfolio === true;
  const action = typeof body.action === "string" ? body.action : "";
  if (isPortfolio && action.startsWith("secret_room_photo_")) {
    return response({ error: "Unggah foto tidak tersedia di portofolio ini." }, 403);
  }

  switch (body.action) {
    case "secret_room_video_compress_token":
      return response({ token: await makeVideoCompressionToken(maxSecretRoomVideoSize) });
    case "secret_room_list": {
      const stories = await rest(
        `secret_room_stories?room_id=eq.${roomId}&select=id,title,body,theme,background_object_name,created_at&order=created_at.desc`,
      );
      const photos = await rest(
        `secret_room_photos?room_id=eq.${roomId}&select=id,object_name,caption,created_at&order=created_at.desc`,
      );
      const videos = await rest(
        `secret_room_videos?room_id=eq.${roomId}&upload_expires_at=is.null&select=id,object_name,caption,content_type,created_at&order=created_at.desc`,
      );
      const signedPhotos = await Promise.all(photos.map(async (photo: {
        id: string;
        object_name: string;
        caption: string;
        created_at: string;
      }) => ({ ...photo, photoUrl: await storageSignedUrl(photo.object_name) })));
      const signedVideos = await Promise.all(videos.map(async (video: {
        id: string;
        object_name: string;
        caption: string;
        content_type: string;
        created_at: string;
      }) => ({ ...video, videoUrl: await storageSignedUrl(video.object_name) })));
      return response({ stories: await signStoryBackgrounds(stories), photos: signedPhotos, videos: signedVideos });
    }
    case "secret_room_story_create": {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const story = typeof body.body === "string" ? body.body.trim() : "";
      const theme = typeof body.theme === "string" ? body.theme : "";
      if (!title || title.length > 100 || !story || story.length > 5000) {
        return response({ error: "Judul wajib diisi (maks. 100 karakter) dan cerita maksimal 5.000 karakter." }, 400);
      }
      if (!allowedStoryThemes.has(theme)) return response({ error: "Tema cerita tidak valid." }, 400);
      const backgroundObjectName = await uploadStoryBackground(body.backgroundImage);
      let rows: { id: string; title: string; body: string; theme: string; background_object_name: string | null; created_at: string }[];
      try {
        rows = isPortfolio
          ? await rest("rpc/archive_reserve_portfolio_story", {
            method: "POST",
            body: JSON.stringify({
              p_room_id: roomId,
              p_title: title,
              p_body: story,
              p_theme: theme,
              p_background_object_name: backgroundObjectName,
            }),
          })
          : await rest("secret_room_stories?select=id,title,body,theme,background_object_name,created_at", {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({ room_id: roomId, title, body: story, theme, background_object_name: backgroundObjectName }),
          });
      } catch (error) {
        if (backgroundObjectName) {
          try {
            await deleteStoredObject(backgroundObjectName);
          } catch (cleanupError) {
            console.error("Story background cleanup failed", cleanupError);
            throw new Error("Cerita gagal disimpan dan gambar latarnya tidak dapat dibersihkan.");
          }
        }
        if (error instanceof Error && error.message.includes("maksimal 2 cerita")) {
          return response({ error: error.message }, 409);
        }
        throw error;
      }
      const storyRow = rows[0];
      if (!storyRow) throw new Error("Cerita gagal disimpan.");
      return response({ story: (await signStoryBackgrounds([storyRow]))[0] }, 201);
    }
    case "secret_room_story_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID cerita tidak valid." }, 400);
      const rows = await rest(
        `secret_room_stories?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}&select=background_object_name`,
      ) as { background_object_name: string | null }[];
      if (rows[0]?.background_object_name) await deleteStoredObject(rows[0].background_object_name);
      await rest(
        `secret_room_stories?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}`,
        { method: "DELETE" },
      );
      return response({ ok: true });
    }
    case "secret_room_photo_caption_update":
      return await updateMediaCaption(body, "secret_room_photos", roomId);
    case "secret_room_photo_upload": {
      const caption = typeof body.caption === "string" ? body.caption.trim() : "";
      if (caption.length > 200) return response({ error: "Caption foto maksimal 200 karakter." }, 400);
      const image = body.image instanceof Uint8Array ? body.image : new Uint8Array();
      if (image.length > 8 * 1024 * 1024 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
        return response({ error: "Pilih foto JPEG dengan ukuran maksimal 8 MB." }, 400);
      }
      let reservations: { id: string; object_name: string }[];
      try {
        reservations = await rest("rpc/archive_reserve_secret_room_photo", {
          method: "POST",
          body: JSON.stringify({ p_room_id: roomId, p_caption: caption }),
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("maksimal 20 foto")) {
          return response({ error: error.message }, 409);
        }
        throw error;
      }
      const reservation = reservations[0] as { id: string; object_name: string } | undefined;
      if (!reservation) throw new Error("Tidak dapat menyiapkan penyimpanan foto.");
      try {
        const uploaded = await fetch(
          `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(reservation.object_name)}`,
          {
            method: "POST",
            headers: serviceHeaders({ "Content-Type": "image/jpeg", "x-upsert": "false" }),
            body: image,
          },
        );
        if (!uploaded.ok) throw new Error(`Upload foto privat gagal (${uploaded.status}).`);
      } catch (error) {
        await rest(`secret_room_photos?id=eq.${encodeURIComponent(reservation.id)}`, { method: "DELETE" });
        throw error;
      }
      return response({
        ok: true,
        photo: {
          id: reservation.id,
          object_name: reservation.object_name,
          caption,
          photoUrl: await storageSignedUrl(reservation.object_name),
        },
      });
    }
    case "secret_room_photo_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID foto tidak valid." }, 400);
      const rows = await rest(
        `secret_room_photos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}&select=object_name`,
      );
      if (!rows.length) return response({ error: "Foto tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Foto gagal dihapus dari penyimpanan.");
      await rest(
        `secret_room_photos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}`,
        { method: "DELETE" },
      );
      return response({ ok: true });
    }
    case "secret_room_video_upload":
      return await uploadVideo(body, roomId);
    case "secret_room_video_caption_update":
      return await updateMediaCaption(body, "secret_room_videos", roomId);
    case "secret_room_video_upload_complete":
      return await completeVideoUpload(body, roomId);
    case "secret_room_video_upload_abort":
      return await abortVideoUpload(body, roomId);
    case "secret_room_video_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID video tidak valid." }, 400);
      const rows = await rest(
        `secret_room_videos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}&select=object_name`,
      );
      if (!rows.length) return response({ error: "Video tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Video gagal dihapus dari penyimpanan.");
      await rest(
        `secret_room_videos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}`,
        { method: "DELETE" },
      );
      return response({ ok: true });
    }
    default:
      return response({ error: "Permintaan ruang rahasia tidak dikenal." }, 400);
  }
}

async function handlePortfolioUnlock(request: Request, body: Record<string, unknown>) {
  let visitorName: string;
  let visitorBirthdate: string;
  try {
    visitorName = getPortfolioVisitorName(body.name);
    visitorBirthdate = getPortfolioVisitorBirthdate(body.birthdate);
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : "Nama atau tanggal lahir tidak valid." }, 400);
  }

  const ipHash = await getIpHash(request);
  const blocked = await rest("rpc/archive_ip_is_blocked", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  if (blocked === true) return response({ error: "Terlalu banyak percobaan. Coba lagi setelah 15 menit." }, 429);

  const visitor = allowedPortfolioVisitors.get(visitorName);
  if (!visitor || visitor.birthdate !== visitorBirthdate) {
    await rest("rpc/archive_record_pin_failure", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    return response({ error: "Nama tidak terdaftar untuk membuka portofolio ini." }, 401);
  }

  const rooms = await rest("secret_rooms?is_portfolio=eq.true&select=id&limit=1");
  const room = rooms[0] as { id: string } | undefined;
  if (!room) throw new Error("Ruang portofolio belum disiapkan. Jalankan pembaruan schema Supabase.");

  await rest("rpc/archive_clear_pin_failures", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  return response({ session: await makeSecretRoomSession(room.id), visitorName: visitor.displayName });
}

async function handleAuthorized(request: Request, body: Record<string, unknown>) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!await isValidSession(token)) return response({ error: "Sesi arsip berakhir. Masukkan PIN lagi." }, 401);

  switch (body.action) {
    case "video_compress_token":
      return response({ token: await makeVideoCompressionToken(maxArchiveVideoSize) });
    case "list": {
      const stories = await rest("archive_stories?select=id,title,body,theme,background_object_name,created_at&order=created_at.desc");
      const photos = await rest("archive_photos?select=id,object_name,caption,created_at&order=created_at.desc");
      const videos = await rest("archive_videos?upload_expires_at=is.null&select=id,object_name,caption,content_type,created_at&order=created_at.desc");
      const signedPhotos = await Promise.all(photos.map(async (photo: {
        id: string;
        object_name: string;
        caption: string;
        created_at: string;
      }) => ({ ...photo, photoUrl: await storageSignedUrl(photo.object_name) })));
      const signedVideos = await Promise.all(videos.map(async (video: {
        id: string;
        object_name: string;
        caption: string;
        content_type: string;
        created_at: string;
      }) => ({ ...video, videoUrl: await storageSignedUrl(video.object_name) })));
      return response({ stories: await signStoryBackgrounds(stories), photos: signedPhotos, videos: signedVideos });
    }
    case "create": {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const story = typeof body.body === "string" ? body.body.trim() : "";
      const theme = typeof body.theme === "string" ? body.theme : "";
      if (!title || title.length > 100 || !story || story.length > 5000) {
        return response({ error: "Judul wajib diisi (maks. 100 karakter) dan cerita maksimal 5.000 karakter." }, 400);
      }
      if (!allowedStoryThemes.has(theme)) return response({ error: "Tema cerita tidak valid." }, 400);
      const backgroundObjectName = await uploadStoryBackground(body.backgroundImage);
      let rows: { id: string; title: string; body: string; theme: string; background_object_name: string | null; created_at: string }[];
      try {
        rows = await rest("archive_stories?select=id,title,body,theme,background_object_name,created_at", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ title, body: story, theme, background_object_name: backgroundObjectName }),
        });
      } catch (error) {
        if (backgroundObjectName) {
          try {
            await deleteStoredObject(backgroundObjectName);
          } catch (cleanupError) {
            console.error("Story background cleanup failed", cleanupError);
            throw new Error("Cerita gagal disimpan dan gambar latarnya tidak dapat dibersihkan.");
          }
        }
        throw error;
      }
      if (!rows[0]) throw new Error("Cerita gagal disimpan.");
      return response({ story: (await signStoryBackgrounds(rows))[0] }, 201);
    }
    case "delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID cerita tidak valid." }, 400);
      const rows = await rest(`archive_stories?id=eq.${encodeURIComponent(id)}&select=background_object_name`) as { background_object_name: string | null }[];
      if (rows[0]?.background_object_name) await deleteStoredObject(rows[0].background_object_name);
      await rest(`archive_stories?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return response({ ok: true });
    }
    case "delete_photo": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID foto tidak valid." }, 400);
      const rows = await rest(`archive_photos?id=eq.${encodeURIComponent(id)}&select=object_name`);
      if (!rows.length) return response({ error: "Foto tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Foto gagal dihapus dari penyimpanan.");
      await rest(`archive_photos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return response({ ok: true });
    }
    case "video_upload":
      return await uploadVideo(body);
    case "video_upload_complete":
      return await completeVideoUpload(body);
    case "video_upload_abort":
      return await abortVideoUpload(body);
    case "video_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID video tidak valid." }, 400);
      const rows = await rest(`archive_videos?id=eq.${encodeURIComponent(id)}&select=object_name`);
      if (!rows.length) return response({ error: "Video tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Video gagal dihapus dari penyimpanan.");
      await rest(`archive_videos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return response({ ok: true });
    }
    case "photo_caption_update":
      return await updateMediaCaption(body, "archive_photos");
    case "video_caption_update":
      return await updateMediaCaption(body, "archive_videos");
    case "upload": {
      const caption = typeof body.caption === "string" ? body.caption.trim() : "";
      if (caption.length > 200) return response({ error: "Caption foto maksimal 200 karakter." }, 400);
      let image: Uint8Array;
      if (body.image instanceof Uint8Array) {
        image = body.image;
      } else {
        const encoded = typeof body.image === "string" ? body.image : "";
        if (!encoded || encoded.length > 11_200_000) return response({ error: "Foto kosong atau lebih besar dari 8 MB." }, 400);
        try {
          image = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
        } catch {
          return response({ error: "Format data foto tidak valid." }, 400);
        }
      }
      if (image.length > 8 * 1024 * 1024 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
        return response({ error: "Pilih foto JPEG dengan ukuran maksimal 8 MB." }, 400);
      }
      let reservations: { id: string; object_name: string }[];
      try {
        reservations = await rest("rpc/archive_reserve_photo", {
          method: "POST",
          body: JSON.stringify({ p_caption: caption }),
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("batas maksimal 20 foto")) {
          return response({ error: error.message }, 409);
        }
        throw error;
      }
      const reservation = reservations[0];
      if (!reservation) throw new Error("Tidak dapat menyiapkan penyimpanan foto.");
      try {
        const uploaded = await fetch(`${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(reservation.object_name)}`, {
          method: "POST",
          headers: serviceHeaders({ "Content-Type": "image/jpeg", "x-upsert": "false" }),
          body: image,
        });
        if (!uploaded.ok) {
          let detail = "";
          try {
            const uploadedError = await uploaded.json();
            detail = typeof uploadedError.message === "string" ? ` ${uploadedError.message}` : "";
          } catch {
            // Keep the storage error generic if Supabase returns a non-JSON response.
          }
          throw new Error(`Upload foto privat gagal (${uploaded.status}).${detail}`);
        }
      } catch (error) {
        await rest(`archive_photos?id=eq.${encodeURIComponent(reservation.id)}`, { method: "DELETE" });
        throw error;
      }
      return response({
        ok: true,
        photo: {
          id: reservation.id,
          object_name: reservation.object_name,
          caption,
          photoUrl: await storageSignedUrl(reservation.object_name),
        },
      });
    }
    default:
      return response({ error: "Permintaan arsip tidak dikenal." }, 400);
  }
}

async function handleLocationShare(body: Record<string, unknown>) {
  const { latitude, longitude, accuracyMeters } = body;
  if (body.consent !== true || body.consentVersion !== "location-share-v1") {
    return response({ error: "Persetujuan berbagi lokasi diperlukan." }, 400);
  }
  if (
    typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    || typeof accuracyMeters !== "number" || !Number.isFinite(accuracyMeters)
    || accuracyMeters < 0 || accuracyMeters > 1_000_000
  ) {
    return response({ error: "Koordinat atau akurasi lokasi tidak valid." }, 400);
  }

  const optionalText = (value: unknown, maxLength: number) =>
    typeof value === "string" && value.trim()
      ? value.trim().slice(0, maxLength)
      : null;
  const batteryLevel = typeof body.batteryLevel === "number" && Number.isFinite(body.batteryLevel)
    ? Math.round(Math.min(100, Math.max(0, body.batteryLevel)))
    : null;
  const screenWidth = typeof body.screenWidth === "number" && Number.isFinite(body.screenWidth)
    ? Math.round(Math.min(10000, Math.max(0, body.screenWidth)))
    : null;
  const screenHeight = typeof body.screenHeight === "number" && Number.isFinite(body.screenHeight)
    ? Math.round(Math.min(10000, Math.max(0, body.screenHeight)))
    : null;

  await rest("location_shares?select=id", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      latitude,
      longitude,
      accuracy_meters: accuracyMeters,
      consent_version: body.consentVersion,
      device_type: optionalText(body.deviceType, 30),
      device_model: optionalText(body.deviceModel, 120),
      platform: optionalText(body.platform, 120),
      browser_name: optionalText(body.browserName, 30),
      battery_level: batteryLevel,
      battery_charging: typeof body.batteryCharging === "boolean" ? body.batteryCharging : null,
      screen_width: screenWidth,
      screen_height: screenHeight,
      network_type: optionalText(body.networkType, 30),
    }),
  });
  return response({ ok: true }, 201);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.headers.get("origin") && request.headers.get("origin") !== corsHeaders["Access-Control-Allow-Origin"]) {
    return response({ error: "Origin tidak diizinkan." }, 403);
  }
  if (request.method !== "POST") return response({ error: "Metode tidak diizinkan." }, 405);
  if (!baseUrl || !serviceKey || !archivePin || !sessionSecret || sessionSecret.length < 32) {
    return response({ error: "Layanan arsip belum dikonfigurasi." }, 503);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxFunctionRequestSize) return response({ error: "Permintaan terlalu besar." }, 413);

  let body: Record<string, unknown>;
  try {
    const action = new URL(request.url).searchParams.get("action");
    if (action === "upload" || action === "secret_room_photo_upload" || action === "admin_photo_upload") {
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "image/jpeg") {
        return response({ error: "Format unggahan harus JPEG." }, 415);
      }
      body = {
        action,
        caption: new URL(request.url).searchParams.get("caption") ?? "",
        image: new Uint8Array(await request.arrayBuffer()),
      };
    } else if (action === "video_upload" || action === "secret_room_video_upload") {
      const contentType = new URL(request.url).searchParams.get("contentType")?.toLowerCase() ?? "";
      if (!allowedVideoTypes.has(contentType) || request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== contentType) {
        return response({ error: "Format video harus MP4, WebM, MOV, atau 3GP." }, 415);
      }
      body = {
        action,
        caption: new URL(request.url).searchParams.get("caption") ?? "",
        contentType,
        video: new Uint8Array(await request.arrayBuffer()),
      };
    } else {
      body = await request.json();
    }
  } catch {
    return response({ error: "Format permintaan tidak valid." }, 400);
  }

  try {
    if (body.action === "admin_login" || (typeof body.action === "string" && body.action.startsWith("admin_"))) {
      return await handleAdmin(request, body);
    }
    if (body.action === "homepage_photos_list") return response({ photos: await listHomepagePhotos() });
    if (body.action === "location_share") return await handleLocationShare(body);
    if (body.action === "unlock") return await unlock(request, body);
    if (body.action === "portfolio_unlock") return await handlePortfolioUnlock(request, body);
    if (typeof body.action === "string" && body.action.startsWith("secret_room_")) {
      return await handleSecretRoom(request, body);
    }
    return await handleAuthorized(request, body);
  } catch (error) {
    console.error("Archive request failed", error);
    return response({ error: error instanceof Error ? error.message : "Permintaan arsip gagal." }, 500);
  }
});
