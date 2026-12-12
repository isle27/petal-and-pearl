export const uid = () => crypto.randomUUID();
export const presets = [
  "Lily Nocturne",
  "Rosewater",
  "Love Letters",
  "Afterglow",
].map((title, i) => ({
  id: String(i),
  title,
  artist: "Velvet Ensemble",
  cover: [3, 1, 0, 2][i],
  tracks: [
    title,
    ["Moonlit Lace", "Crystal Bloom", "Postscript", "Soft Focus"][i],
  ].map((name, j) => ({ name, tone: i * 2 + j })),
}));
// Original electric piano miniatures, rendered locally to PCM
export function piece(seed) {
  const rate = 16000,
    n = rate * 64,
    buf = new ArrayBuffer(44 + n * 2),
    v = new DataView(buf);
  [..."RIFF    WAVEfmt                     data"].forEach((c, i) =>
    v.setUint8(i, c.charCodeAt()),
  );
  [
    [4, n * 2 + 36],
    [16, 16],
    [20, 65537],
    [24, rate],
    [28, rate * 2],
    [32, 1048578],
    [40, n * 2],
  ].forEach(([i, x]) => v.setUint32(i, x, true));
  const mix = new Float32Array(n),
    samples = new Map();
  for (let beat = 0; beat < 128; beat++) {
    const root = [0, -3, -5, -7][(Math.floor(beat / 8) + seed) % 4];
    const notes =
      beat % 8
        ? [
            [12, 19, 16, 23, 19, 24, 28, 19][
              (beat * ((seed % 3) + 1) + seed) % 8
            ],
          ]
        : [-12, 0, 7, 16];
    for (const note of notes) {
      const key = root + note + "-" + (note < 10);
      if (!samples.has(key)) {
        const sample = new Float32Array(rate * 4);
        const f = 2 * Math.PI * 196 * 2 ** ((root + note + seed) / 12);
        for (let k = 0; k < sample.length; k++) {
          const t = k / rate;
          sample[k] =
            0.135 *
            Math.min(1, t * 45) *
            Math.exp(-t * (note < 10 ? 1 : 1.9)) *
            (Math.sin(f * t) + 0.22 * Math.sin(2.002 * f * t));
        }
        samples.set(key, sample);
      }
      const voice = samples.get(key);
      for (let k = 0, k0 = beat * 8000; k < voice.length && k + k0 < n; k++)
        mix[k + k0] += voice[k];
    }
  }
  mix.forEach((x, i) =>
    v.setInt16(
      44 + i * 2,
      Math.tanh(x) * 32000 * Math.min(1, (n - i) / rate / 3),
      true,
    ),
  );
  return new Blob([buf], { type: "audio/wav" });
}
const db = new Promise((resolve, reject) => {
  const r = indexedDB.open("velvet-frequency", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("files");
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function transaction(fn) {
  const d = await db;
  return new Promise((resolve, reject) => {
    const tx = d.transaction("files", "readwrite"),
      request = fn(tx.objectStore("files"));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const read = (id) => transaction((s) => s.get(id));
export async function put(blob) {
  const id = uid();
  await transaction((s) => s.put(blob, id));
  return id;
}
const refs = (albums) =>
  new Set(
    albums
      .flatMap((a) => [a.art, ...a.tracks.map((t) => t.file)])
      .filter(Boolean),
  );
export async function clean(old, next) {
  const keep = refs(next);
  await transaction((s) => {
    for (const key of refs(old)) if (!keep.has(key)) s.delete(key);
  });
}
export async function backup(albums) {
  const files = {};
  for (const key of refs(albums)) {
    const blob = await read(key);
    files[key] = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ velvet: 1, albums, files })], {
      type: "application/json",
    }),
  );
  a.download = "Velvet Frequency.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function restore(file) {
  const { velvet, albums, files } = JSON.parse(await file.text());
  const str = (x) => typeof x === "string";
  if (
    velvet !== 1 ||
    !Array.isArray(albums) ||
    new Set(albums.map((a) => a.id)).size !== albums.length ||
    !albums.every(
      (a) =>
        str(a.id) &&
        str(a.title) &&
        str(a.artist) &&
        (!a.sticker || str(a.sticker)) &&
        (!a.label || str(a.label)) &&
        Array.isArray(a.tracks) &&
        a.tracks.length &&
        a.tracks.every(
          (t) =>
            str(t.name) &&
            (str(t.file) ||
              (Number.isInteger(t.tone) && t.tone >= 0 && t.tone < 8)),
        ),
    )
  )
    throw Error();
  const map = new Map();
  for (const key of refs(albums)) {
    if (!str(key) || !/^data:[^,]*;base64,/.test(files[key])) throw Error();
    const [type, raw] = files[key].split(",");
    map.set(
      key,
      await put(
        new Blob([Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))], {
          type: type.slice(5, -7),
        }),
      ),
    );
  }
  return albums.map((a) => ({
    ...a,
    art: map.get(a.art),
    tracks: a.tracks.map((t) => ({ ...t, file: map.get(t.file) })),
  }));
}
