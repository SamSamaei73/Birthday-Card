import { t, main, esc, get, put, copyLink, privateLink, resultsHTML, BASE } from "./app.js";
import { icon } from "./icons.js";
import { rpc, signIn, signOut } from "./api.js";

let session = null,
  record = null,
  busy = false,
  msg = "",
  batch = "",
  draft = {},
  group = "waiting",
  validating = false;
const states = { attending: "yes", declined: "no", waiting: null };
const fields = () => [...main.querySelectorAll("[data-field]")];
function capture() {
  for (const f of fields()) draft[f.id] = f.value;
}
function field(id, label, type = "text", max = "") {
  return (
    "<label>" +
    t()[label] +
    '<input data-field id="' +
    id +
    '" type="' +
    type +
    '" value="' +
    esc(draft[id]) +
    '" ' +
    (max ? 'maxlength="' + max + '"' : "") +
    (id === "email"
      ? ' autocomplete="username"'
      : id === "password"
        ? ' autocomplete="current-password"'
        : "") +
    "></label>"
  );
}
function resetAuth() {
  session = null;
  record = null;
  put("pp-host", "", sessionStorage);
  draft = {};
}
function syncEvent() {
  const e = record.event;
  Object.assign(draft, {
    person: e.person,
    when: e.local_time,
    zone: e.zone,
    address: e.venue,
  });
}
function loginView() {
  return (
    '<section class="panel login"><span class="section-icon">' +
    icon("lock") +
    "</span><h1>" +
    t().signin +
    '</h1><form id="login" novalidate>' +
    field("email", "email", "email") +
    field("password", "password", "password") +
    '<button class="primary">' +
    t().login +
    "</button></form></section>"
  );
}
function dashboard() {
  const guests = record.guests;
  const counts = Object.fromEntries(
    Object.entries(states).map(([k, v]) => [
      k,
      guests.filter((g) => g.answer === v).length,
    ]),
  );
  const filtered = guests
    .map((g, i) => ({ ...g, i }))
    .filter((g) => g.answer === states[group]);
  const going = guests
    .filter((g) => g.answer === "yes")
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  return (
    '<section class="panel"><div class="host-title"><h1>' +
    t().host +
    '</h1><button id="logout" class="text-btn">' +
    t().logout +
    "</button></div><p>" +
    t().hostIntro +
    '</p><button class="secondary" id="shared">' +
    icon("copy") +
    t().shared +
    '</button><div class="copy-log" role="status"></div></section>' +
    '<section class="panel"><h2>' +
    t().details +
    '</h2><form novalidate id="edit"><div class="form-grid">' +
    field("person", "person", "text", 80) +
    field("when", "when", "datetime-local") +
    field("zone", "zone", "text", 80) +
    field("address", "address", "text", 240) +
    '</div><button class="primary">' +
    t().save +
    "</button></form></section>" +
    '<section class="panel"><h2>' +
    t().add +
    '</h2><form id="add" novalidate><label>' +
    t().names +
    '<textarea id="names" data-field rows="3">' +
    esc(draft.names) +
    '</textarea></label><button class="primary">' +
    t().add +
    "</button></form></section>" +
    '<section class="panel results-panel">' +
    resultsHTML(going) +
    "</section>" +
    '<section class="panel"><div class="host-title"><h2>' +
    t().total +
    " · " +
    guests.length +
    '</h2><button id="refresh" class="text-btn">' +
    t().refresh +
    '</button></div><div class="tabs">' +
    Object.keys(states)
      .map(
        (k) =>
          '<button class="chip" aria-pressed="' +
          (group === k) +
          '" data-group="' +
          k +
          '">' +
          t()[k] +
          " · " +
          counts[k] +
          "</button>",
      )
      .join("") +
    '</div><ul class="roster">' +
    filtered
      .map(
        (g) =>
          '<li><div class="who"><strong>' +
          esc(g.name) +
          "</strong>" +
          (g.answer === "yes" && g.venue
            ? '<small class="vote">📍 ' +
              esc(t()[g.venue] + (g.venue === "other" && g.note ? ": " + g.note : "")) +
              "</small>"
            : "") +
          "</div>" +
          (g.invite
            ? '<button class="text-btn" data-invite="' +
              g.i +
              '">' +
              icon("copy") +
              t().personal +
              "</button>"
            : "") +
          "</li>",
      )
      .join("") +
    "</ul>" +
    (!filtered.length ? "<p>" + t().nobody + "</p>" : "") +
    '<div class="copy-log" role="status"></div></section>'
  );
}
function draw() {
  capture();
  main.className = "host";
  main.innerHTML =
    (validating
      ? '<section class="panel">' + t().loading + "</section>"
      : record
        ? dashboard()
        : loginView()) +
    '<div id="host-status" class="' +
    (msg || busy ? "toast" : "") +
    '" role="status">' +
    (busy ? t().saving : msg ? t()[msg] : "") +
    "</div>";
  fields().forEach(
    (f) =>
      (f.oninput = () => {
        draft[f.id] = f.value;
        if (f.id === "names") batch = "";
      }),
  );
  const on = (id, fn) => {
    const el = main.querySelector("#" + id);
    if (el) el.onclick = fn;
  };
  main.querySelectorAll("form").forEach(
    (form) =>
      (form.onsubmit = (e) => {
        e.preventDefault();
        perform(form.id);
      }),
  );
  main
    .querySelectorAll("button,input,textarea")
    .forEach((b) => (b.disabled = busy));
  on("logout", () => perform("logout"));
  on("refresh", () => perform("refresh"));
  on("shared", (e) =>
    copyLink(location.origin + BASE, e.currentTarget.nextElementSibling),
  );
  main.querySelectorAll("[data-group]").forEach(
    (b) =>
      (b.onclick = () => {
        group = b.dataset.group;
        draw();
      }),
  );
  main
    .querySelectorAll("[data-invite]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          copyLink(
            privateLink(record.guests[Number(b.dataset.invite)].invite),
            b.closest(".panel").querySelector(".copy-log"),
          )),
    );
}
async function perform(action) {
  if (busy) return;
  capture();
  busy = true;
  msg = "";
  draw();
  try {
    if (action === "login") {
      const result = await signIn(draft.email?.trim(), draft.password);
      session = result.access_token;
      record = await rpc("host", {}, session);
      put("pp-host", session, sessionStorage);
      draft = {};
      syncEvent();
    } else if (action === "logout") {
      try {
        await signOut(session);
      } finally {
        resetAuth();
      }
    } else if (action === "edit") {
      try {
        new Intl.DateTimeFormat("en", { timeZone: draft.zone }).format();
      } catch {
        throw new Error("zoneError");
      }
      record = await rpc(
        "edit",
        {
          p_person: draft.person,
          p_local_time: draft.when,
          p_zone: draft.zone,
          p_venue: draft.address,
        },
        session,
      );
      syncEvent();
      msg = "saved";
    } else if (action === "add") {
      const names = (draft.names || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (
        !names.length ||
        names.length > 250 ||
        names.some((s) => [...s].length > 60)
      )
        throw new Error("namesError");
      batch ||= crypto.randomUUID();
      record = await rpc("add", { p_names: names, p_batch: batch }, session);
      draft.names = "";
      batch = "";
      group = "waiting";
      msg = "added";
    } else {
      record = await rpc("host", {}, session);
      msg = "updated";
    }
  } catch (e) {
    if (action === "login" || e.status === 401 || e.status === 403) {
      resetAuth();
      msg = "authError";
    } else
      msg = ["namesError", "zoneError"].includes(e.message)
        ? e.message
        : "hostError";
  } finally {
    busy = false;
    main.replaceChildren();
    draw();
  }
}
async function start() {
  session = get("pp-host", sessionStorage);
  if (session) {
    validating = true;
    draw();
    try {
      record = await rpc("host", {}, session);
      syncEvent();
    } catch {
      resetAuth();
      msg = "authError";
    } finally {
      validating = false;
    }
  }
  draw();
}
// Keep the dashboard in step with replies arriving from other devices.
async function poll() {
  if (!record || busy || document.hidden) return;
  const typing = document.activeElement?.matches?.("input, textarea");
  try {
    const fresh = await rpc("host", {}, session);
    if (busy || !record) return;
    if (JSON.stringify(fresh.guests) !== JSON.stringify(record.guests)) {
      record = { ...record, guests: fresh.guests };
      if (!typing) draw();
    }
  } catch {}
}
setInterval(poll, 10000);
document.addEventListener("visibilitychange", poll);
export const hostPanel = { start, draw };
