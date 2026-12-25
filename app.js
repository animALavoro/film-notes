"use strict";
// The director's page: notes on points and ranges of a film. Video, audio and
// notes never leave the device; «Send the notes» writes one file.

const TEXT = {
  it: { name: "Il tuo nome", loadVideo: "Carica il video", otherVideo: "Altro video", newAudio: "Carica audio nuovo", openNotes: "Apri note salvate",
    send: "Manda le note", private: "Video, audio e note restano su questo dispositivo.", timecode: "Timecode", startTc: "Il video comincia a", fps: "Fotogrammi al secondo",
    draw: "✎ Disegna", talk: "🎤 Parla", stop: "■ Ferma", clear: "Annulla", add: "Metti nota", save: "Salva la modifica", savedApart: "La nota era cambiata o tolta altrove: la modifica è salvata come nota nuova.", edit: "Modifica", todo: "Solo da fare", print: "Stampa", everyone: "Tutti", hidden: "Nessuna nota con questo filtro.", newSound: "Audio: nuovo", oldSound: "Audio: originale", write: "Scrivi una nota…", notes: "Note ({n})", none: "Ancora nessuna nota.",
    voice: "voce", drawing: "disegno", show: "Mostra il disegno", remove: "Togli", removeAsk: "Togliere questa nota?", done: "✓ fatta", needName: "Scrivi prima il tuo nome.",
    empty: "Scrivi, parla o disegna qualcosa.", noMic: "Il microfono non è disponibile.", badVideo: "Questo video non si può leggere qui: chiedi il file preparato per te (.mp4).",
    badAudio: "Questo audio non si può leggere.", audioOn: "Audio nuovo: {name}", badNotes: "Questo non è un file di note.", loaded: "Note nuove aperte: {n}.", nowDone: "Note segnate come fatte: {n}.",
    saved: "File delle note salvato: {name}. Mandalo al montatore del suono.", noStore: "Su questo dispositivo le note non si conservano da sole: salva il file prima di chiudere.",
    fromVideo: "Prima carica il video.", dropAsk: "C'è una nota non ancora inviata: buttarla via?", addFirst: "C'è una nota non finita: premi «Metti nota» o «Annulla», poi mandale.",
    otherFilm: "Queste note sono di «{name}», non di questo video. Aggiungerle lo stesso?", badTc: "Scrivi il timecode così: 01:00:00:00." },
  en: { name: "Your name", loadVideo: "Load the video", otherVideo: "Another video", newAudio: "Load new audio", openNotes: "Open saved notes",
    send: "Send the notes", private: "Video, audio and notes stay on this device.", timecode: "Timecode", startTc: "The video starts at", fps: "Frames per second",
    draw: "✎ Draw", talk: "🎤 Talk", stop: "■ Stop", clear: "Cancel", add: "Add note", save: "Save the change", savedApart: "The note was changed or removed elsewhere: your change is saved as a new note.", edit: "Edit", todo: "To do only", print: "Print", everyone: "Everyone", hidden: "No note with this filter.", newSound: "Audio: new", oldSound: "Audio: original", write: "Write a note…", notes: "Notes ({n})", none: "No notes yet.",
    voice: "voice", drawing: "drawing", show: "Show the drawing", remove: "Remove", removeAsk: "Remove this note?", done: "✓ done", needName: "Write your name first.",
    empty: "Write, talk or draw something.", noMic: "The microphone is not available.", badVideo: "This video cannot be read here: ask for the file prepared for you (.mp4).",
    badAudio: "This audio cannot be read.", audioOn: "New audio: {name}", badNotes: "This is not a file of notes.", loaded: "New notes opened: {n}.", nowDone: "Notes marked as done: {n}.",
    saved: "Notes file saved: {name}. Send it to the sound editor.", noStore: "On this device the notes are not kept by themselves: save the file before closing.",
    fromVideo: "Load the video first.", dropAsk: "A note is not added yet: throw it away?", addFirst: "A note is not finished: press «Add note» or «Cancel», then send.",
    otherFilm: "These notes are of «{name}», not of this video. Add them anyway?", badTc: "Write the timecode like this: 01:00:00:00." },
};
const MAX_NOTES = 2000, MAX_DATA = 8e6; // one voice or drawing, as text

const $ = (id) => document.getElementById(id);
const video = $("video"), ink = $("ink"), pen = ink.getContext("2d"), timeline = $("timeline");
const audio = new Audio();
let lang = (navigator.language || "it").startsWith("it") ? "it" : "en";
let film = "", notes = [], range = null, drawing = false, strokes = false, color = "#f08080", voice = "", recorder = null, audioURL = "", videoURL = "";

const t = (key, v) => TEXT[lang][key].replace(/\{(\w+)\}/g, (_, k) => v[k]);
let messageTimer = 0;
function say(text) {
  $("message").textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $("message").textContent = ""; }, 6000);
}

// ---------- kept on the device ----------
const store = {
  get(key) { try { return localStorage.getItem(key); } catch (_) { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } },
};
let key = "", removed = new Set(), revived = new Set(), unsaved = false;
const openDB = () => new Promise((ok, no) => {
  const q = indexedDB.open("film-notes", 1);
  q.onupgradeneeded = () => q.result.createObjectStore("films");
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
});
// keep joins what is on the device (perhaps written by another tab) with what
// is here, and writes the union. It opens the database each time: a phone may
// drop the connection in the background.
async function keep() {
  const forKey = key, mine = notes, gone = removed;
  if (!forKey) return;
  try {
    const db = await openDB();
    await new Promise((ok, no) => {
      const tx = db.transaction("films", "readwrite"), films = tx.objectStore("films");
      const q = films.get(forKey);
      q.onsuccess = () => {
        const old = q.result || {};
        for (const id of old.removed || []) if (!revived.has(id)) gone.add(id);
        const have = new Map(mine.map((n) => [n.id, n]));
        for (const n of (old.notes || []).map(clean)) {
          if (!n) continue;
          const here = have.get(n.id);
          if (!here) mine.push(n);
          else take(here, n);
        }
        for (let i = mine.length - 1; i >= 0; i--) if (gone.has(mine[i].id)) mine.splice(i, 1);
        mine.sort((a, b) => a.in - b.in);
        films.put({ notes: mine, removed: [...gone] }, forKey);
      };
      tx.oncomplete = () => { for (const n of mine) revived.delete(n.id); ok(); };
      tx.onerror = tx.onabort = () => no(tx.error);
    });
    db.close();
    unsaved = false;
    if (forKey === key) list();
  } catch (_) {
    unsaved = true;
    say(t("noStore"));
  }
}

// ---------- time ----------
const fps = () => Number($("fps").value) || 25;
function startFrames() {
  const p = $("startTc").value.trim().split(/[:;.\-]/).map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0)) return 0;
  return ((p[0] * 3600 + p[1] * 60 + p[2]) * fps()) + p[3];
}
function timecode(seconds) {
  const f = fps(), all = startFrames() + Math.floor(seconds * f + 1e-6), s = Math.floor(all / f);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, all % f].map((n) => String(n).padStart(2, "0")).join(":");
}
const span = (n) => n.out > n.in ? timecode(n.in) + " → " + timecode(n.out) : timecode(n.in);
const length = () => Number.isFinite(video.duration) ? video.duration : 0;
const percent = (s) => length() ? Math.min(100, 100 * s / length()) + "%" : "0%";

// ---------- video and audio together ----------
let muted = false, useNew = true;
// With a new audio one of the two is heard: both run, to compare at once.
function sound() {
  video.muted = muted || (!!audioURL && useNew);
  audio.muted = muted || !useNew;
  $("which").hidden = !audioURL;
  $("which").textContent = t(useNew ? "newSound" : "oldSound");
  $("sound").textContent = muted ? "🔇" : "🔊";
  $("sound").setAttribute("aria-pressed", String(muted));
}
// The default rate too: loading another file goes back to it.
function speed(rate) {
  for (const m of [video, audio]) m.defaultPlaybackRate = m.playbackRate = rate;
  $("speed").textContent = rate + "×";
}
function follow() {
  if (!audioURL) return;
  if (Math.abs(audio.currentTime - video.currentTime) > 0.12 * Math.max(1, video.playbackRate)) audio.currentTime = video.currentTime;
}
function play() {
  if (video.paused) {
    if (audioURL) { audio.currentTime = video.currentTime; audio.play().catch(() => {}); }
    video.play().catch(() => {});
  } else video.pause();
}
video.addEventListener("pause", () => { audio.pause(); $("play").textContent = "▶"; });
video.addEventListener("play", () => { $("play").textContent = "❚❚"; stopDrawing(true); });
video.addEventListener("waiting", () => audio.pause());
video.addEventListener("playing", () => { if (audioURL) { follow(); audio.play().catch(() => {}); } });
video.addEventListener("seeked", () => { if (audioURL) audio.currentTime = video.currentTime; update(); });
video.addEventListener("timeupdate", () => { if (!video.paused) follow(); update(); });
video.addEventListener("loadedmetadata", () => {
  ink.width = video.videoWidth || 1280;
  ink.height = video.videoHeight || 720;
  update();
  list();
});
video.addEventListener("error", () => { if (videoURL) say(t("badVideo")); });
audio.addEventListener("error", () => { if (audioURL) { say(t("badAudio")); audioURL = ""; sound(); } });

function seek(s) { video.currentTime = Math.max(0, Math.min(length(), s)); }

function update() {
  const now = video.currentTime || 0;
  $("burn").textContent = timecode(now);
  $("clock").textContent = timecode(now) + " / " + timecode(length());
  $("head").style.left = percent(now);
  $("when").textContent = range ? span(range) : editing && !retimed ? span(editing) : timecode(now);
  $("range").hidden = !range;
  if (range) {
    $("range").style.left = percent(range.in);
    $("range").style.width = "calc(" + percent(range.out) + " - " + percent(range.in) + ")";
  }
  timeline.setAttribute("aria-valuetext", timecode(now));
}

// ---------- timeline: a click moves, a drag makes a range ----------
let drag = null;
const at = (e) => {
  const r = timeline.getBoundingClientRect();
  return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * length();
};
timeline.addEventListener("pointerdown", (e) => {
  if (!length() || e.target.closest("#marks button")) return;
  video.pause();
  const end = e.target.dataset.end;
  const fixed = end !== undefined && range ? (end === "0" ? range.out : range.in) : at(e);
  drag = { fixed, x: e.clientX, moved: end !== undefined };
  timeline.setPointerCapture(e.pointerId);
  if (!drag.moved) seek(fixed);
});
timeline.addEventListener("pointermove", (e) => {
  if (!drag) return;
  if (!drag.moved && Math.abs(e.clientX - drag.x) < 6) return;
  drag.moved = true;
  retimed = true;
  const p = at(e);
  range = { in: Math.min(drag.fixed, p), out: Math.max(drag.fixed, p) };
  seek(p);
  update();
});
const release = () => {
  if (!drag) return;
  if (!drag.moved) {
    retimed = false;
    range = editing && editing.out > editing.in ? { in: editing.in, out: editing.out } : null;
  } else if (range) seek(range.in);
  drag = null;
  update();
};
timeline.addEventListener("pointerup", release);
timeline.addEventListener("pointercancel", release);

// ---------- drawing on the frame ----------
function stopDrawing(erase) {
  drawing = false;
  ink.classList.remove("on");
  $("draw").setAttribute("aria-pressed", "false");
  $("colors").hidden = true;
  if (erase && !strokes) pen.clearRect(0, 0, ink.width, ink.height);
}
function toggleDrawing() {
  if (drawing) return stopDrawing(false);
  video.pause();
  if (!strokes) {
    pen.clearRect(0, 0, ink.width, ink.height);
    if (editing && editing.drawing) showDrawing(editing); // new lines go on top
  }
  drawing = true;
  ink.classList.add("on");
  $("draw").setAttribute("aria-pressed", "true");
  $("colors").hidden = false;
}
function point(e) {
  const r = ink.getBoundingClientRect();
  const k = Math.min(r.width / ink.width, r.height / ink.height);
  return [(e.clientX - r.left - (r.width - ink.width * k) / 2) / k, (e.clientY - r.top - (r.height - ink.height * k) / 2) / k];
}
let line = false;
ink.addEventListener("pointerdown", (e) => {
  line = true;
  ink.setPointerCapture(e.pointerId);
  pen.strokeStyle = color;
  pen.lineWidth = Math.max(3, ink.width / 200);
  pen.lineCap = pen.lineJoin = "round";
  pen.beginPath();
  pen.moveTo(...point(e));
});
ink.addEventListener("pointermove", (e) => { if (line) { if (!strokes) strokeAt = video.currentTime; pen.lineTo(...point(e)); pen.stroke(); strokes = true; } });
ink.addEventListener("pointerup", () => { line = false; });
ink.addEventListener("pointercancel", () => { line = false; });

// ---------- voice ----------
const asData = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
let asking = false, discard = false; // «Cancel» throws the recording away
async function talk() {
  if (recorder) return recorder.stop();
  if (asking) return;
  video.pause();
  let stream;
  asking = true;
  discard = false;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (_) { return say(t("noMic")); } finally { asking = false; }
  if (discard) return stream.getTracks().forEach((x) => x.stop()); // cancelled while asking
  const parts = [];
  try { recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48000 }); } catch (_) { stream.getTracks().forEach((x) => x.stop()); return say(t("noMic")); }
  const stopAfter = setTimeout(() => recorder && recorder.stop(), 180000);
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.onstop = async () => {
    clearTimeout(stopAfter);
    stream.getTracks().forEach((x) => x.stop());
    const type = (recorder.mimeType || "audio/webm").split(";")[0];
    recorder = null;
    voice = discard ? "" : await asData(new Blob(parts, { type }));
    $("mic").textContent = t("talk");
    $("mic").setAttribute("aria-pressed", "false");
    $("pending").textContent = voice ? "🎤 ✓" : "";
    if (addAfter) { addAfter = false; add(); }
  };
  recorder.start();
  $("mic").textContent = t("stop");
  $("mic").setAttribute("aria-pressed", "true");
}

// ---------- notes ----------
let strokeAt = 0, addAfter = false, editing = null, retimed = false, openedStamp = "", saving = false;
const draft = () => !!(editing || $("text").value.trim() || voice || strokes || recorder);
function addLabel() {
  $("add").dataset.t = editing ? "save" : "add";
  $("add").textContent = t($("add").dataset.t);
}
// take brings in another copy of a note: a later edit replaces it whole, the
// same version only adds «done».
function take(here, other) {
  const a = other.edited || "", b = here.edited || "";
  if (a > b) {
    for (const k of Object.keys(here)) delete here[k];
    Object.assign(here, other);
  } else if (a === b && other.done) here.done = true;
}
// drop asks before something not yet added is thrown away.
const drop = () => !draft() || confirm(t("dropAsk"));
function throwAway() {
  discard = true;
  addAfter = false;
  if (recorder) recorder.stop();
  reset();
}
function reset() {
  $("text").value = "";
  voice = "";
  range = null;
  strokes = false;
  editing = null;
  retimed = false;
  addLabel();
  stopDrawing(true);
  $("pending").textContent = "";
  update();
}
async function add() {
  if (recorder) { addAfter = true; return recorder.stop(); }
  if (saving) return;
  let name = $("name").value.trim();
  if (!name) {
    name = (prompt(t("name")) || "").trim().slice(0, 40);
    if (!name) return say(t("needName"));
    $("name").value = name;
    store.set("name", name);
  }
  const old = editing, text = $("text").value.trim(), sound_ = voice || (old && old.audio) || "";
  const picture = strokes ? ink.toDataURL("image/png") : (old && old.drawing) || "";
  if (!text && !sound_ && !picture) return say(t("empty"));
  // Edited, a note keeps its time unless a new range was dragged, or it is a
  // point that had no drawing and gets one on another frame.
  let time = range;
  if (old && !retimed) time = strokes && !old.drawing && !(old.out > old.in) ? null : old;
  const now = strokes ? strokeAt : video.currentTime;
  const newID = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const n = { id: newID(), author: name, in: time ? time.in : now, out: time ? time.out : now, text, created: new Date().toISOString() };
  if (sound_) n.audio = sound_;
  if (picture) n.drawing = picture;
  let apart = false;
  if (old) {
    saving = true;
    await keep(); // what another tab did in the meantime
    saving = false;
    // Removed or changed elsewhere: both are kept, this one as a new note.
    apart = !notes.includes(old) || (old.edited || "") !== openedStamp;
    Object.assign(n, { author: old.author, edited: new Date().toISOString() });
    if (!apart) {
      Object.assign(n, { id: old.id, created: old.created });
      for (const k of ["done", "audio", "drawing"]) delete old[k];
      Object.assign(old, n);
    }
  }
  if (!old || apart) notes.push(n);
  // What was just written is seen, whatever the filter.
  $("who").value = "";
  $("todo").checked = false;
  notes.sort((a, b) => a.in - b.in);
  keep();
  reset();
  list();
  if (apart) say(t("savedApart"));
}
function edit(n) {
  if (!drop()) return;
  throwAway();
  open(n);
  editing = n;
  openedStamp = n.edited || "";
  $("text").value = n.text;
  $("pending").textContent = n.audio ? "🎤 ✓" : "";
  addLabel();
  $("text").focus();
  update();
}
function showDrawing(n) {
  const img = new Image();
  img.onload = () => { pen.clearRect(0, 0, ink.width, ink.height); pen.drawImage(img, 0, 0, ink.width, ink.height); };
  img.src = n.drawing;
}
function open(n) {
  video.pause();
  // Going to another note would move the one being edited.
  if (editing && editing !== n) {
    if (!drop()) return;
    throwAway();
  } else if (strokes && !confirm(t("dropAsk"))) return;
  strokes = false;
  stopDrawing(true);
  pen.clearRect(0, 0, ink.width, ink.height);
  retimed = false;
  range = n.out > n.in ? { in: n.in, out: n.out } : null;
  seek(n.in);
  if (n.drawing) showDrawing(n);
  for (const li of $("list").children) li.classList.toggle("on", li.dataset.id === n.id);
  update();
}
const make = (tag, props, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
// The names in the filter follow the notes; the choice stays.
function filtered() {
  const chosen = $("who").value, names = [...new Set(notes.map((n) => n.author))].sort();
  $("who").replaceChildren(make("option", { value: "" }, t("everyone")), ...names.map((a) => make("option", { value: a }, a)));
  $("who").value = names.includes(chosen) ? chosen : "";
  return notes.filter((n) => (!$("who").value || n.author === $("who").value) && !($("todo").checked && n.done));
}
function list() {
  const shown = filtered();
  $("filters").hidden = !notes.length;
  $("count").textContent = t("notes", { n: notes.length });
  $("send").hidden = !notes.length || $("work").hidden;
  $("list").replaceChildren(...shown.map((n) => {
    const i = notes.indexOf(n); // the number does not change with the filter
    const body = make("div", { className: "body" }, make("b", {}, n.author), make("span", { className: "dim" }, " #" + (i + 1) + (n.done ? " · " + t("done") : "")),
      make("br", {}), make("button", { className: "tc", onclick: () => open(n) }, span(n)));
    if (n.text) body.append(make("p", {}, n.text));
    if (n.audio) body.append(make("audio", { controls: true, src: n.audio, preload: "none", ariaLabel: t("voice") }));
    if (n.audio) body.append(make("p", { className: "print" }, "🎤 " + t("voice")));
    if (n.drawing) body.append(make("img", { className: "print", src: n.drawing, alt: t("drawing") }),
      make("button", { className: "small", onclick: () => open(n) }, "✎ " + t("show")), " ");
    body.append(make("button", { className: "small", onclick: () => edit(n) }, t("edit")), " ");
    body.append(make("button", { className: "small", onclick: () => {
      if (!confirm(t("removeAsk"))) return;
      if (editing === n) throwAway();
      removed.add(n.id);
      revived.delete(n.id);
      notes.splice(notes.indexOf(n), 1);
      keep();
      list();
    } }, t("remove")));
    const li = make("li", {}, make("span", { className: "av" }, (n.author[0] || "?").toUpperCase()), body);
    li.dataset.id = n.id;
    return li;
  }));
  if (!shown.length) $("list").append(make("li", { className: "dim" }, t(notes.length ? "hidden" : "none")));
  $("marks").replaceChildren(...(length() ? shown : []).map((n) => {
    const b = make("button", { title: span(n), onclick: () => open(n) }, (n.author[0] || "?").toUpperCase());
    b.style.left = percent(n.in);
    return b;
  }));
}

// ---------- files ----------
// A file of notes comes from somewhere else: only the fields we know, checked.
function clean(n) {
  const num = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e6;
  const str = (x) => typeof x === "string" ? x : "";
  if (!n || typeof n.id !== "string" || !/^[\w-]{1,64}$/.test(n.id) || !num(n.in) || !num(n.out) || n.out < n.in) return null;
  const out = { id: n.id, author: str(n.author).slice(0, 40) || "?", in: n.in, out: n.out, text: str(n.text).slice(0, 2000), created: str(n.created).slice(0, 30) };
  const data = (x, re) => typeof x === "string" && x.length < MAX_DATA && re.test(x);
  if (data(n.audio, /^data:audio\/[\w.+-]+(;codecs=[\w."', -]+)?;base64,[A-Za-z0-9+/=]*$/)) out.audio = n.audio;
  if (data(n.drawing, /^data:image\/png;base64,[A-Za-z0-9+/=]*$/)) out.drawing = n.drawing;
  if (n.done === true) out.done = true;
  if (str(n.edited)) out.edited = n.edited.slice(0, 30);
  return out;
}
// merge adds what is new; of a note already here a later edit or «done».
function merge(incoming) {
  const have = new Map(notes.map((n) => [n.id, n]));
  let added = 0;
  for (const raw of incoming.slice(0, MAX_NOTES)) {
    const n = clean(raw);
    if (!n) continue;
    const old = have.get(n.id);
    if (old) { take(old, n); continue; }
    removed.delete(n.id); // opened on purpose: it comes back
    revived.add(n.id);
    notes.push(n);
    have.set(n.id, n);
    added++;
  }
  notes.sort((a, b) => a.in - b.in);
  return added;
}
async function openFile(file) {
  let doc;
  try {
    if (file.size > 100e6) throw new Error("size");
    doc = JSON.parse(await file.text());
    if (doc.format !== "reaper-collab-notes" || doc.version !== 1 || !Array.isArray(doc.notes)) throw new Error("format");
  } catch (_) { return say(t("badNotes")); }
  if (!film) {
    pendingFile = doc;
    return say(t("fromVideo"));
  }
  apply(doc);
}
let pendingFile = null;
function apply(doc) {
  if (doc.film !== film && !confirm(t("otherFilm", { name: String(doc.film).slice(0, 200) }))) return;
  if (typeof doc.start === "string" && /^\d\d:\d\d:\d\d:\d\d$/.test(doc.start)) $("startTc").value = doc.start;
  if ([24, 25, 30].includes(doc.fps)) $("fps").value = String(doc.fps);
  const count = () => notes.filter((x) => x.done).length, before = count();
  const n = merge(doc.notes), done = count() - before;
  keep();
  list();
  update();
  say(!n && done > 0 ? t("nowDone", { n: done }) : t("loaded", { n }));
}
async function send() {
  if (draft()) return say(t("addFirst"));
  const name = film.replace(/\.[^.]*$/, "") + " - " + (($("name").value.trim() || "notes").replace(/[^\p{L}\p{N} _-]/gu, "")) + ".notes.json";
  const body = JSON.stringify({ format: "reaper-collab-notes", version: 1, film, fps: fps(), start: $("startTc").value.trim(), notes });
  const file = new File([body], name, { type: "application/json" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(file);
  make("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  say(t("saved", { name }));
}
async function loadVideo(file) {
  if (!drop()) return;
  throwAway();
  if (videoURL) URL.revokeObjectURL(videoURL);
  video.pause();
  audio.pause();
  audio.removeAttribute("src");
  audioURL = "";
  sound();
  videoURL = URL.createObjectURL(file);
  film = file.name.slice(0, 200);
  // Kept by size: a phone may rename the file, a new cut changes its size.
  key = "video:" + file.size;
  notes = [];
  removed = new Set();
  revived = new Set();
  video.src = videoURL;
  $("film").textContent = film;
  // A prepared video says where it starts: «name_TC01-00-00-00_25fps.mp4».
  const m = film.match(/_TC(\d\d)-(\d\d)-(\d\d)-(\d\d)_(24|25|30)fps/i);
  if (m) { $("startTc").value = m.slice(1, 5).join(":"); $("fps").value = m[5]; }
  else { $("startTc").value = store.get("tc:" + film) || "01:00:00:00"; $("fps").value = store.get("fps:" + film) || "25"; }
  for (const id of ["work", "newAudio", "otherVideo", "moreNotes"]) $(id).hidden = false;
  $("start").hidden = true;
  list();
  await keep(); // reads what was kept for this video
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (pendingFile) { const doc = pendingFile; pendingFile = null; apply(doc); }
}
function loadAudio(file) {
  if (audioURL) URL.revokeObjectURL(audioURL);
  video.pause();
  audioURL = URL.createObjectURL(file);
  useNew = true;
  audio.src = audioURL;
  sound();
  say(t("audioOn", { name: file.name }));
}

// ---------- wiring ----------
function words() {
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll("[data-t]")) e.textContent = t(e.dataset.t);
  $("lang").textContent = lang === "it" ? "EN" : "IT";
  $("text").placeholder = t("write");
  sound();
  list();
}
const picker = (input, use) => $(input).addEventListener("change", (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) use(f);
});
picker("videoFile", loadVideo);
picker("audioFile", loadAudio);
picker("notesFile", openFile);
const click = (id, f) => $(id).addEventListener("click", f);
click("pickVideo", () => $("videoFile").click());
click("otherVideo", () => $("videoFile").click());
click("newAudio", () => $("audioFile").click());
click("openNotes", () => $("notesFile").click());
click("moreNotes", () => $("notesFile").click());
click("send", send);
click("lang", () => { lang = lang === "it" ? "en" : "it"; words(); });
click("play", play);
click("speed", () => speed({ 1: 1.5, 1.5: 2, 2: 0.5 }[video.playbackRate] || 1));
click("sound", () => { muted = !muted; sound(); });
click("which", () => { useNew = !useNew; sound(); });
// An iPhone has no full screen for a part of a page: no button there.
$("full").hidden = !document.fullscreenEnabled;
// Out of the button: space and arrows keep working in full screen.
click("full", (e) => { e.currentTarget.blur(); $("stage").requestFullscreen().catch(() => {}); });
click("back", () => seek(video.currentTime - 5));
click("fwd", () => seek(video.currentTime + 5));
click("prevFrame", () => { video.pause(); seek(video.currentTime - 1 / fps()); });
click("nextFrame", () => { video.pause(); seek(video.currentTime + 1 / fps()); });
click("draw", toggleDrawing);
click("mic", talk);
click("add", add);
click("print", () => print());
for (const id of ["who", "todo"]) $(id).addEventListener("change", list);
click("clear", () => { if (drop()) throwAway(); });
video.addEventListener("click", play);
$("name").value = store.get("name") || "";
$("name").addEventListener("change", () => store.set("name", $("name").value.trim()));
for (const id of ["startTc", "fps"]) $(id).addEventListener("change", () => {
  if (!/^\d\d:\d\d:\d\d:\d\d$/.test($("startTc").value.trim())) say(t("badTc"));
  store.set("tc:" + film, $("startTc").value);
  store.set("fps:" + film, $("fps").value);
  update();
  list();
});
for (const c of ["#f08080", "#e2b93b", "#4fbf80"]) {
  const b = make("button", { type: "button", ariaLabel: c, onclick: () => {
    color = c;
    for (const x of $("colors").children) x.setAttribute("aria-pressed", String(x === b));
  } });
  b.dataset.c = c;
  b.setAttribute("aria-pressed", String(c === color));
  $("colors").append(b);
}
document.addEventListener("keydown", (e) => {
  if ($("work").hidden || e.target.closest("input, textarea, select, button, summary, audio") || e.ctrlKey || e.metaKey) return;
  if (e.key === " ") play();
  else if (e.key === "ArrowLeft") seek(video.currentTime - (e.shiftKey ? 5 : 1 / fps()));
  else if (e.key === "ArrowRight") seek(video.currentTime + (e.shiftKey ? 5 : 1 / fps()));
  else if (e.key.toLowerCase() === "n") $("text").focus();
  else return;
  e.preventDefault();
});
addEventListener("beforeunload", (e) => { if (draft() || unsaved) e.preventDefault(); });
words();
