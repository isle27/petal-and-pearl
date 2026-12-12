import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  presets,
  uid,
  read,
  put,
  clean,
  piece,
  backup,
  restore,
} from "./library";
import "./style.css";

const paths = {
  Player:
    "M12 2a10 10 0 1 0 .01 0 M12 9a3 3 0 1 0 .01 0 M5 12a7 7 0 0 1 7-7 M19 12a7 7 0 0 1-7 7",
  Collection: "M3 4h4v16H3z M10 4h3v16h-3z M15 5l4-1 3 15-4 1z",
  "Mixtape Studio":
    "M2 5h20v14H2z M8 9a2 2 0 1 0 .01 0h8a2 2 0 1 1-.01 0 M6 19l2-4h8l2 4",
  Settings:
    "M4 7h9m4 0h3M4 17h3m4 0h9M15 5a2 2 0 1 0 .01 0M9 15a2 2 0 1 0 .01 0",
  Ambience: "M10 3Q10 12 2 13Q10 13 10 22Q11 13 18 13Q10 12 10 3M19 2v6m-3-3h6",
  Repeat: "M17 2l4 4-4 4M21 6H7q-4 0-4 5M7 22l-4-4 4-4M3 18h14q4 0 4-5",
  Volume: "M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12",
  Play: "M6 4l14 8-14 8z",
  Pause: "M6 5h4v14H6zM14 5h4v14h-4z",
  Next: "M4 5l11 7-11 7zM17 5h2v14h-2z",
  Previous: "M20 5L9 12l11 7zM5 5h2v14H5z",
  Open: "M4 14l8-10 8 10zM4 18h16v2H4z",
  Add: "M5 12h14M12 5v14",
  Close: "M5 5l14 14M19 5L5 19",
  List: "M4 6h16M4 12h16M4 18h16",
};
function Icon({ n }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={
        ["Play", "Pause", "Next", "Previous", "Open"].includes(n)
          ? "currentColor"
          : "none"
      }
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[n]} />
    </svg>
  );
}
function Key({ n, children, ...p }) {
  return (
    <button title={n} aria-label={n} {...p}>
      <Icon n={n} />
      {children}
    </button>
  );
}
function Art({ a }) {
  const [url, set] = useState();
  useEffect(() => {
    let u,
      alive = true;
    set(null);
    if (a.art)
      read(a.art).then((b) => {
        if (alive && b) set((u = URL.createObjectURL(b)));
      });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [a.art]);
  return (
    <span
      className="art"
      style={
        url
          ? {
              backgroundImage: "url(" + url + ")",
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : {
              backgroundPosition:
                (a.cover % 2) * 100 + "% " + (a.cover > 1 ? 100 : 0) + "%",
            }
      }
    >
      <i>{a.sticker}</i>
      {a.label && <em>{a.label}</em>}
    </span>
  );
}
function Case({ a }) {
  return (
    <span className="case">
      <span className="mini">
        <Art a={a} />
      </span>
      <span className="front">
        <Art a={a} />
      </span>
    </span>
  );
}
function Upload({ audio, on, children }) {
  const ref = useRef();
  return (
    <>
      <button className="pill" onClick={() => ref.current.click()}>
        <Icon n="Add" />
        {children}
      </button>
      <input
        hidden
        ref={ref}
        type="file"
        multiple={audio}
        accept={audio ? "audio/*" : "image/*"}
        onChange={(e) => {
          on([...e.target.files]);
          e.target.value = "";
        }}
      />
    </>
  );
}
const time = (t) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
const get = (k, d) =>
  JSON.parse(localStorage.getItem("vf-" + k) ?? "null") ?? d;
function usePreference(k, d) {
  const [v, set] = useState(() => get(k, d));
  return [
    v,
    (x) => {
      localStorage.setItem("vf-" + k, JSON.stringify(x));
      set(x);
    },
  ];
}
function App() {
  const [albums, save] = usePreference("albums", presets),
    [id, select] = usePreference("disc", "0"),
    [vol, volume] = usePreference("volume", 0.7),
    [ambient, toggle] = usePreference(
      "ambient",
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [loop, repeat] = usePreference("repeat", false);
  const [ix, index] = useState(0),
    [playing, play] = useState(false),
    [pos, seek] = useState(0),
    [len, duration] = useState(0),
    [open, lid] = useState(false),
    [mix, studio] = useState(false),
    [page, nav] = useState("Player"),
    [modal, show] = useState(""),
    [draft, edit] = useState(null),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [changing, change] = useState(false);
  const pending = useRef([]);
  async function stage(f) {
    const file = await put(f);
    pending.current.push({ file });
    return file;
  }
  useEffect(() => {
    if (!modal && pending.current.length) {
      clean([{ tracks: pending.current }], albums).catch(fail);
      pending.current = [];
    }
  }, [modal, albums]);
  const audio = useRef(),
    dialog = useRef(),
    auto = useRef(false),
    drag = useRef(),
    timer = useRef(),
    restoreInput = useRef();
  const a = albums.find((x) => x.id === id) || albums[0],
    track = a?.tracks[ix],
    list = albums.filter((x) => !!x.mix === mix);
  const fail = () =>
    warn(
      "Could not complete that action. Check the file format and available browser storage.",
    );
  async function run(fn) {
    wait(true);
    try {
      await fn();
    } catch {
      fail();
    } finally {
      wait(false);
    }
  }
  function start() {
    audio.current.play().catch((e) => {
      if (e.name !== "AbortError")
        warn(
          "Playback unavailable. Try another audio file or press play again.",
        );
    });
  }
  useEffect(() => {
    audio.current.volume = vol;
  }, [vol]);
  useEffect(() => {
    const el = audio.current;
    let alive = true,
      url;
    seek(0);
    duration(0);
    play(false);
    if (track)
      (async () => {
        const b = track.file ? await read(track.file) : piece(track.tone);
        if (!alive) return;
        el.src = url = URL.createObjectURL(b);
        if (auto.current) {
          auto.current = false;
          start();
        }
      })().catch(fail);
    return () => {
      alive = false;
      el.pause();
      el.removeAttribute("src");
      el.load();
      if (url) URL.revokeObjectURL(url);
    };
  }, [track, ix]);
  useEffect(() => {
    if (modal) dialog.current.showModal();
    else dialog.current.close();
  }, [modal]);
  function go(name) {
    nav(name);
    if (name !== "Player") studio(name === "Mixtape Studio");
    document
      .getElementById(name === "Player" ? "player" : "shelf")
      .scrollIntoView();
  }
  function load(x, i = 0) {
    show("");
    go("Player");
    audio.current.pause();
    auto.current = false;
    change(true);
    lid(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      select(x.id);
      index(i);
      lid(false);
      if (x.tracks[i] === track && ix === i) {
        audio.current.currentTime = 0;
        start();
      } else auto.current = true;
      change(false);
    }, 650);
  }
  function step(n, end = false) {
    if (!a) return;
    const next = (ix + n + a.tracks.length) % a.tracks.length;
    if (end && !next && !loop) {
      audio.current.currentTime = 0;
      return;
    }
    if (next === ix) {
      audio.current.currentTime = 0;
      start();
    } else {
      auto.current = true;
      index(next);
    }
  }
  function create() {
    edit({
      id: uid(),
      mix,
      title: "",
      artist: "",
      cover: mix ? 1 : 3,
      tracks: [],
      label: "",
    });
    show("Edit");
  }
  function commit(next) {
    if (!next.includes(a)) {
      index(0);
      auto.current = false;
    }
    save(next);
    clean(albums, next).catch(fail);
    show("");
    lid(false);
  }
  function patch(p) {
    edit({ ...draft, ...p });
  }
  function move(i, j) {
    if (j < 0 || j >= draft.tracks.length) return;
    const t = [...draft.tracks];
    t.splice(j, 0, ...t.splice(i, 1));
    patch({ tracks: t });
  }
  const onPlay = () => {
    if (!a) {
      go("Collection");
      createAlbum();
      return;
    }
    lid(false);
    if (playing) audio.current.pause();
    else start();
  };
  function createAlbum() {
    edit({
      id: uid(),
      mix: false,
      title: "",
      artist: "",
      cover: 3,
      tracks: [],
    });
    show("Edit");
  }
  return (
    <main>
      <audio
        ref={audio}
        onTimeUpdate={(e) => seek(e.target.currentTime)}
        onLoadedMetadata={(e) => duration(e.target.duration)}
        onPlay={() => play(true)}
        onPause={() => play(false)}
        onEnded={() => step(1, true)}
        onError={(e) => {
          if (e.target.hasAttribute("src")) fail();
        }}
      />
      <div className="scene">
        {ambient && (
          <div className="petals">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i
                key={i}
                style={{
                  left: [3, 62, 92, 32, 76, 12][i] + "%",
                  animationDelay: -i * 5 + "s",
                }}
              />
            ))}
          </div>
        )}
        <header id="player">
          <div className="logo">
            <Icon n="Player" />
            Velvet Frequency
          </div>
          <nav>
            {["Player", "Collection", "Mixtape Studio"].map((n) => (
              <Key
                key={n}
                n={n}
                className={page === n ? "active" : ""}
                onClick={() => go(n)}
              >
                {n}
              </Key>
            ))}
          </nav>
          <aside>
            <Key
              n="Ambience"
              aria-pressed={ambient}
              onClick={() => toggle(!ambient)}
            >
              Ambience
            </Key>
            <Key n="Settings" onClick={() => show("Settings")} />
          </aside>
        </header>
        <section className="room">
          <div className="eyebrow">✧　 The listening room　 ✧</div>
          <h1>
            Velvet <i>Frequency</i>
          </h1>
          <div
            className={
              "deck " + (open ? "open " : "") + (playing ? "playing" : "")
            }
          >
            <div className="well">
              <div className="disc">
                {(a?.art || a?.mix || a?.label || a?.sticker) && <Art a={a} />}
              </div>
            </div>
            <button
              className="lid"
              aria-label="CD compartment"
              disabled={changing}
              onClick={() => {
                audio.current.pause();
                lid(!open);
              }}
            />
            <div className="panel">
              <div className="brand">
                Velvet <small>✦</small> <span>VF–01</span>
              </div>
              <div className="lcd">
                <div>
                  <span>
                    {playing ? "▶" : "Ⅱ"}　TRK{" "}
                    {String(a ? ix + 1 : 0).padStart(2, "0")}
                  </span>
                  <span>
                    {time(pos)} / {time(len)}
                  </span>
                </div>
                <strong>{open ? "Lid open" : track?.name || "No disc"}</strong>
                <small>{a?.artist || a?.title || "Add an album"}</small>
                <input
                  aria-label="Seek"
                  type="range"
                  step=".1"
                  max={len || 1}
                  value={pos}
                  onChange={(e) =>
                    (audio.current.currentTime = Number(e.target.value))
                  }
                />
              </div>
              <div className="keys">
                <Key
                  n="Previous"
                  disabled={!a || changing || open}
                  onClick={() => step(-1)}
                />
                <Key
                  n={playing ? "Pause" : "Play"}
                  disabled={changing}
                  onClick={onPlay}
                />
                <Key
                  n="Next"
                  disabled={!a || changing || open}
                  onClick={() => step(1)}
                />
                <Key
                  n="Repeat"
                  aria-pressed={loop}
                  onClick={() => repeat(!loop)}
                />
                <Key
                  n="Open"
                  title={open ? "Close lid" : "Open lid"}
                  disabled={changing}
                  onClick={() => {
                    audio.current.pause();
                    lid(!open);
                  }}
                />
              </div>
              <div className="volume">
                <Icon n="Volume" />
                <input
                  aria-label="Volume"
                  type="range"
                  min="0"
                  max="1"
                  step=".01"
                  value={vol}
                  onChange={(e) => volume(+e.target.value)}
                />
                <Key
                  n="List"
                  disabled={!a}
                  onClick={() => {
                    edit(a);
                    show("Case");
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      </div>
      <section id="shelf">
        <div className="heading">
          <h2>{mix ? "Mixtape Studio" : "CD Collection"}</h2>
          <span />
          <button className="pill" onClick={create}>
            <Icon n="Add" />
            {mix ? "New mixtape" : "Add album"}
          </button>
        </div>
        <div className="grid">
          {list.map((x) => (
            <button
              key={x.id}
              onClick={() => {
                edit(x);
                show("Case");
              }}
            >
              <Case a={x} />
              <b>{x.title}</b>
              {x.artist || "Personal disc"}
            </button>
          ))}
        </div>
        {!list.length && (
          <p>
            {mix
              ? "Make a mixtape from your collection or import your own songs."
              : "Add your first album to the shelf."}
          </p>
        )}
        <button className="back" onClick={() => go("Player")}>
          ↑　Back to player
        </button>
      </section>

      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) show("");
        }}
      >
        <Key n="Close" disabled={busy} onClick={() => show("")} />
        {modal === "Settings" && (
          <>
            <h2>Room settings</h2>
            <button className="pill" onClick={() => toggle(!ambient)}>
              Ambience {ambient ? "on" : "off"}
            </button>
            <p>
              Music and artwork are stored in this browser. Save a copy before
              clearing browser data.
            </p>
            <button
              className="pill"
              disabled={busy}
              onClick={() => run(() => backup(albums))}
            >
              Back up collection
            </button>
            <button
              className="pill"
              disabled={busy}
              onClick={() => show("Restore")}
            >
              Restore backup
            </button>
          </>
        )}
        {modal === "Restore" && (
          <>
            <h2>Replace collection?</h2>
            <p>
              Choosing a valid backup will replace all albums and mixtapes in
              this browser.
            </p>
            <input
              hidden
              type="file"
              accept=".json"
              ref={restoreInput}
              onChange={(e) => {
                const f = e.target.files[0];
                if (f) run(async () => commit(await restore(f)));
              }}
            />
            <button
              className="pill"
              disabled={busy}
              onClick={() => restoreInput.current.click()}
            >
              Choose backup
            </button>
          </>
        )}
        {modal === "Case" && (
          <>
            <div className="opened">
              <Case a={draft} />
            </div>
            <h2>{draft.title}</h2>
            {draft.artist}
            {draft.tracks.map((t, i) => (
              <button className="song" key={i} onClick={() => load(draft, i)}>
                {i + 1}　{t.name}
                <Icon n="Play" />
              </button>
            ))}
            <button className="pill primary" onClick={() => load(draft)}>
              Insert & play
            </button>
            <button className="pill" onClick={() => show("Edit")}>
              Edit
            </button>
            <button className="link" onClick={() => show("Delete")}>
              Delete
            </button>
          </>
        )}
        {modal === "Delete" && (
          <>
            <h2>Delete {draft.title}?</h2>
            <p>Tracks on other discs will be kept.</p>
            <button
              className="pill primary"
              onClick={() =>
                run(() => commit(albums.filter((x) => x.id !== draft.id)))
              }
            >
              Delete disc
            </button>
          </>
        )}
        {modal === "Edit" && (
          <fieldset disabled={busy}>
            <h2>{draft.mix ? "Mixtape" : "Album"} studio</h2>
            <div className="details">
              <Case a={draft} />
              <div>
                {["title", "artist", "label"].map((k, i) => (
                  <input
                    key={k}
                    aria-label={k}
                    placeholder={["Title", "Artist", "Handwritten label"][i]}
                    maxLength={i === 2 ? 22 : 90}
                    value={draft[k] || ""}
                    onChange={(e) => patch({ [k]: e.target.value })}
                  />
                ))}
              </div>
            </div>
            <Upload
              on={([f]) =>
                f &&
                run(async () => {
                  const img = await createImageBitmap(f);
                  img.close();
                  patch({ art: await stage(f) });
                })
              }
            >
              Artwork
            </Upload>
            {["♡", "🌸", "🎀", "✨", ""].map((s) => (
              <button
                key={s}
                className="sticker"
                title={s || "Clear sticker"}
                onClick={() => patch({ sticker: s })}
              >
                {s || "×"}
              </button>
            ))}
            <h3>Tracks</h3>
            {draft.tracks.map((t, i) => (
              <div
                className="row"
                key={i}
                draggable
                onDragStart={(e) => {
                  drag.current = i;
                  e.dataTransfer.setData("text/plain", i);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag.current != null) move(drag.current, i);
                }}
                onDragEnd={() => (drag.current = null)}
              >
                ⠿
                <input
                  aria-label={"Track " + (i + 1)}
                  value={t.name}
                  onChange={(e) =>
                    patch({
                      tracks: draft.tracks.map((x, j) =>
                        i === j ? { ...x, name: e.target.value } : x,
                      ),
                    })
                  }
                />
                <button aria-label="Move up" onClick={() => move(i, i - 1)}>
                  ↑
                </button>
                <button aria-label="Move down" onClick={() => move(i, i + 1)}>
                  ↓
                </button>
                <button
                  aria-label="Remove track"
                  onClick={() =>
                    patch({ tracks: draft.tracks.filter((_, j) => i !== j) })
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <Upload
              audio
              on={(fs) =>
                run(async () =>
                  patch({
                    tracks: [
                      ...draft.tracks,
                      ...(await Promise.all(
                        fs.map(async (f) => ({
                          name: f.name.replace(/\.[^.]+$/, ""),
                          file: await stage(f),
                        })),
                      )),
                    ],
                  }),
                )
              }
            >
              Import audio
            </Upload>
            {draft.mix && (
              <details>
                <summary>Choose from collection</summary>
                {albums
                  .filter((x) => !x.mix)
                  .map((x) => (
                    <div key={x.id}>
                      <h3>{x.title}</h3>
                      {x.tracks.map((t, i) => (
                        <button
                          className="song"
                          key={i}
                          onClick={() =>
                            patch({ tracks: [...draft.tracks, t] })
                          }
                        >
                          ＋ {t.name}
                        </button>
                      ))}
                    </div>
                  ))}
              </details>
            )}
            <p>Enter a title and add at least one track to save.</p>
            <button
              className="pill primary"
              disabled={
                !draft.title.trim() ||
                !draft.tracks.length ||
                draft.tracks.some((t) => !t.name.trim())
              }
              onClick={() =>
                run(() =>
                  commit([...albums.filter((x) => x.id !== draft.id), draft]),
                )
              }
            >
              Save {draft.mix ? "mixtape" : "album"}
            </button>
          </fieldset>
        )}
        {busy && <p role="status">Working…</p>}
        {error && (
          <button role="alert" onClick={() => warn("")}>
            {error} ×
          </button>
        )}
      </dialog>
      {!modal && error && (
        <button className="toast" onClick={() => warn("")}>
          {error} ×
        </button>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
