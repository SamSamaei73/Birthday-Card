import "./fonts.css";
import "./style.css";
import { languages, copy, flagEmoji } from "./languages.js";
import { icon } from "./icons.js";
import { flags } from "./flags.js";
import { rpc } from "./api.js";
import { hostPanel } from "./host.js";

export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
export const get = (key, store = localStorage) => {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
};
export const put = (key, v, store = localStorage) => {
  try {
    store.setItem(key, v);
  } catch {}
};
// The site may live under a sub-path (GitHub Pages: /Birthday-Card/).
export const BASE = import.meta.env.BASE_URL;
const isHost =
  location.pathname.slice(BASE.length - 1).replace(/\/$/, "") === "/host";
const browserLang =
  (navigator.languages || [navigator.language])
    .map((x) => String(x).split("-")[0].toLowerCase())
    .find((x) => Object.hasOwn(languages, x)) || "en";
// New guests start on the language chooser, worded in the browser's
// language; the host and returning guests keep their saved language.
const saved = get("pp-language");
let lang = browserLang;
export const t = () => copy[lang];
export const main = document.querySelector("#main");
const hashToken = new URLSearchParams(location.hash.slice(1)).get("r");
const valid = (x) => /^[sp][a-f0-9]{64}$/.test(x || "");
const mint = () =>
  "s" +
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
// Identity lives only on this device (localStorage). The shared link is
// generic: the only token honoured from a URL is a personal link the host
// issued (p…). A self-made reply token (s…) in the URL is a copied address
// bar, so it is never adopted, and it is removed from the address bar.
const provided =
  !isHost && valid(hashToken) && hashToken[0] === "p" ? hashToken : null;
if (hashToken && !provided && !isHost)
  history.replaceState(null, "", location.pathname + location.search);
// Identities cached during testing used "pp-response"; that key is retired
// so no browser carries an old test identity into the real invitation.
const KEY = "pp-guest";
try {
  localStorage.removeItem("pp-response");
} catch {}
const stored = get(KEY);
let token = provided ?? (valid(stored) ? stored : mint());
if (!provided && !isHost) put(KEY, token);
// A browser that already holds a token may have replied before: ask the
// database before showing anything, then resume or show the results.
const returning = !isHost && (!!provided || valid(stored));
if ((isHost || returning) && Object.hasOwn(languages, saved)) lang = saved;
// Guest flow: one step at a time.
// lang -> invite -> ask -> name -> (yes) yay -> venue -> results
//                               -> (no)  sad
let step = isHost ? null : returning ? "wait" : "lang",
  justSaved = false,
  sealed = true,
  data = null,
  loadFailed = false,
  saving = false,
  error = "",
  draft = "",
  pending = "",
  venue = "",
  note = "",
  synced = false,
  busyLoad = false,
  revision = 0,
  timer = 0;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const later = (fn, ms) => {
  clearTimeout(timer);
  timer = setTimeout(fn, calm() ? Math.min(ms, 900) : ms);
};
if (!isHost) new Image().src = BASE + "art/portrait-cupcake.webp";

function card(inner, cls = "") {
  return (
    '<div class="postal"><div class="stripe"></div>' +
    '<div class="step-body ' +
    cls +
    '">' +
    inner +
    "</div></div>"
  );
}
function portrait({ sad = false, dance = false, envelope = false } = {}) {
  const src = envelope ? "portrait-envelope" : "portrait-cupcake";
  const alt = envelope ? t().mascot : sad ? t().mascotSad : t().mascotOpen;
  return (
    '<div class="scene' +
    (dance ? " dance" : "") +
    (sad ? " droop" : "") +
    '">' +
    decor() +
    (envelope
      ? '<button class="art tap" data-open aria-label="' + esc(t().open) + '">'
      : '<div class="art' + (sad ? " sad" : "") + '">') +
    '<img class="mascot" src="' + BASE + 'art/' +
    src +
    '.webp" alt="' +
    esc(alt) +
    '" fetchpriority="high">' +
    (envelope ? '<span class="envelope-heart" aria-hidden="true">♥</span></button>' : "") +
    (sad
      ? '<span class="sad-bubble" aria-hidden="true">🥺<i class="tear"></i></span></div>'
      : envelope
        ? ""
        : "</div>") +
    "</div>"
  );
}
function facts() {
  const e = data?.event || {};
  const instant = e.starts_at && new Date(e.starts_at);
  const fmt = (opts) =>
    new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, {
      timeZone: e.zone,
      ...opts,
    }).format(instant);
  return [
    [
      "calendar",
      t().date,
      instant
        ? fmt({ weekday: "short", year: "numeric", month: "short", day: "numeric" })
        : t().dateTbd,
    ],
    [
      "clock",
      t().time,
      instant ? fmt({ hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : t().timeTbd,
    ],
    ["pin", t().venue, e.venue || t().venueTbd],
  ]
    .map(
      ([i, label, value]) =>
        "<div><dt>" +
        icon(i) +
        '<span class="sr">' +
        label +
        "</span></dt><dd>" +
        esc(value) +
        "</dd></div>",
    )
    .join("");
}
const heading = (text, tag = "h1") =>
  "<" + tag + ' tabindex="-1" class="step-title">' + esc(text) + "</" + tag + ">";
const loadState = () =>
  loadFailed
    ? '<p class="feedback" role="alert">' +
      t().loadError +
      '</p><button class="secondary cta" id="reload">' +
      t().retry +
      "</button>"
    : '<p class="feedback" role="status">' + t().loading + "</p>";
const feedback = () =>
  '<p class="feedback" id="step-msg" role="alert">' + (error ? t()[error] : "") + "</p>";
const badLink = () =>
  provided && (!valid(provided) || (data && !data.guest && provided[0] === "p"));

const steps = {
  wait() {
    return card(loadState());
  },
  invite() {
    if (sealed)
      return card(
        portrait({ envelope: true }) +
          '<div class="eyebrow"><i></i>' +
          t().special +
          "</div>",
        "sealed",
      );
    return card(
      portrait() +
        '<div class="eyebrow"><i></i>' +
        esc(t().birthday(data?.event?.person)) +
        "</div>" +
        heading(t().invited) +
        '<p class="note">' +
        t().message +
        "</p>" +
        (data ? "<dl>" + facts() + "</dl>" : loadState()) +
        '<button class="primary cta" data-next' +
        (data ? "" : " disabled") +
        ">" +
        t().go +
        "</button>",
      "reveal",
    );
  },
  ask() {
    if (badLink()) return card('<p role="alert">' + t().badLink + "</p>");
    const g = data?.guest;
    return card(
      heading(t().question) +
        (!data
          ? loadState()
          : '<div class="answers">' +
            ["yes", "no"]
              .map(
                (a) =>
                  '<button class="' +
                  (a === "yes" ? "primary" : "secondary") +
                  '" data-answer="' +
                  a +
                  '" aria-pressed="' +
                  (g?.answer === a) +
                  '">' +
                  t()[a] +
                  "</button>",
              )
              .join("") +
            "</div>"),
      "ask",
    );
  },
  name() {
    return card(
      heading(t().nameQ) +
        '<input id="name" maxlength="60" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-label="' +
        esc(t().name) +
        '" aria-describedby="step-msg" value="' +
        esc(draft) +
        '"' +
        (saving ? " disabled" : "") +
        ">" +
        feedback() +
        '<button class="primary cta" id="send"' +
        (saving ? " disabled" : "") +
        ">" +
        (saving ? t().saving : pending === "yes" ? t().confirmGo : t().sendNo) +
        "</button>",
      "form",
    );
  },
  yay() {
    return card(portrait({ dance: true }) + heading(t().yay), "react");
  },
  sad() {
    return card(
      portrait({ sad: true }) +
        heading(t().sad) +
        '<p class="saved-pill">' +
        t().done +
        "</p>",
      "react",
    );
  },
  venue() {
    return card(
      heading(t().venueQ) +
        '<fieldset class="venue-pick"' +
        (saving ? " disabled" : "") +
        '><legend class="sr">' +
        t().venueQ +
        '</legend><div class="venue-options">' +
        ["club", "pub", "other"]
          .map(
            (v) =>
              '<label class="venue-option"><input type="radio" name="venue" value="' +
              v +
              '"' +
              (venue === v ? " checked" : "") +
              "><span>" +
              t()[v] +
              "</span></label>",
          )
          .join("") +
        "</div>" +
        (venue === "other"
          ? '<label class="other-note">' +
            t().otherQ +
            '<input id="note" maxlength="120" enterkeyhint="done" value="' +
            esc(note) +
            '"></label>'
          : "") +
        "</fieldset>" +
        feedback() +
        '<button class="primary cta" id="finish"' +
        (saving ? " disabled" : "") +
        ">" +
        (saving ? t().saving : t().finish) +
        "</button>",
      "form",
    );
  },
  results() {
    return card(
      (justSaved ? '<p class="saved-pill">' + t().done + "</p>" : "") +
        '<div id="results">' +
        resultsHTML(data?.crew || []) +
        "</div>",
      "results",
    );
  },
};
// Shared results (guests and host): computed from the saved records.
export function resultsHTML(list) {
  const venueText = (g) =>
    g.venue
      ? esc(g.venue === "other" ? g.note || t().other : t()[g.venue])
      : '<span class="muted">' + t().notSel + "</span>";
  const votes = [
    ["club", t().club],
    ["pub", t().pub],
    ["other", t().otherPl],
    [null, t().notSel],
  ].map(([v, label]) => [label, list.filter((g) => (g.venue || null) === v).length]);
  return (
    '<div class="total"><strong>' +
    list.length +
    "</strong><span>" +
    esc(t().count) +
    "</span></div>" +
    '<h2 class="table-title">' +
    t().crew +
    "</h2>" +
    (list.length
      ? '<table class="results-table guests"><thead><tr><th scope="col">' +
        t().colGuest +
        '</th><th scope="col">' +
        t().colVenue +
        "</th></tr></thead><tbody>" +
        list
          .map(
            (g) =>
              "<tr" +
              (g.mine ? ' class="mine"' : "") +
              '><th scope="row">' +
              esc(g.name) +
              "</th><td>" +
              venueText(g) +
              "</td></tr>",
          )
          .join("") +
        "</tbody></table>"
      : '<p class="muted">' + t().empty + "</p>") +
    '<h2 class="table-title">' +
    t().votesT +
    '</h2><table class="results-table votes"><thead><tr><th scope="col">' +
    t().colOption +
    '</th><th scope="col">' +
    t().colVotes +
    "</th></tr></thead><tbody>" +
    votes
      .map(([label, n]) => '<tr><th scope="row">' + esc(label) + "</th><td>" + n + "</td></tr>")
      .join("") +
    "</tbody></table>"
  );
}
function render(animate) {
  if (isHost) return;
  if (step === "lang") return renderChooser();
  main.innerHTML =
    '<section class="step step-' + step + (animate ? " entering" : "") + '">' + steps[step]() + "</section>";
  bind();
}
function focusStep() {
  main.querySelector(".step-title")?.focus({ preventScroll: true });
}
// Replace the current step with the next one.
function go(next) {
  clearTimeout(timer);
  const cur = main.querySelector(".step, .chooser");
  const swap = () => {
    step = next;
    error = "";
    shell();
    render(true);
    scrollTo({ top: 0 });
    focusStep();
    enter();
  };
  if (!cur || calm()) return swap();
  cur.classList.add("leaving");
  setTimeout(swap, 280);
}
function enter() {
  if (step === "invite" && sealed) later(openEnvelope, 1400);
  if (step === "name") main.querySelector("#name")?.focus({ preventScroll: true });
  if (step === "yay") {
    confetti();
    later(() => go("venue"), 2900);
  }
}
function openEnvelope() {
  if (step !== "invite" || !sealed) return;
  clearTimeout(timer);
  const art = main.querySelector(".art.tap");
  const reveal = () => {
    sealed = false;
    render(false);
  };
  if (!art || calm()) return reveal();
  art.classList.add("opening");
  setTimeout(reveal, 420);
}
function keepVisible(el) {
  // Keep a focused field clear of the on-screen keyboard.
  el.addEventListener("focus", () =>
    setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300),
  );
}
function bind() {
  const $ = (q) => main.querySelector(q);
  main.querySelectorAll("[data-open]").forEach((b) => (b.onclick = openEnvelope));
  const next = $("[data-next]");
  if (next) next.onclick = () => go("ask");
  const reload = $("#reload");
  if (reload) reload.onclick = () => load();
  const name = $("#name");
  if (name) {
    name.oninput = () => (draft = name.value);
    name.onkeydown = (e) => {
      if (e.key === "Enter") send?.click();
    };
    keepVisible(name);
  }
  main.querySelectorAll("[data-answer]").forEach(
    (b) =>
      (b.onclick = () => {
        pending = b.dataset.answer;
        go("name");
      }),
  );
  const send = $("#send");
  // "No" ends the flow, so it is final at once; "yes" is final after the venue poll.
  if (send) send.onclick = () => save(pending, pending === "yes" ? "yay" : "sad", pending === "no");
  main.querySelectorAll("[name=venue]").forEach(
    (r) =>
      (r.onclick = () => {
        // Tapping the selected option again clears it: the preference is optional.
        venue = venue === r.value ? "" : r.value;
        render(false);
        $(venue === "other" ? "#note" : '[name=venue][value="' + r.value + '"]')?.focus();
      }),
  );
  const noteField = $("#note");
  if (noteField) {
    noteField.oninput = () => (note = noteField.value);
    noteField.onkeydown = (e) => e.key === "Enter" && noteField.blur();
    keepVisible(noteField);
  }
  const finish = $("#finish");
  if (finish) finish.onclick = () => save("yes", "results", true);
}

async function save(answer, next, final) {
  if (saving) return;
  error = "";
  if (!draft.trim()) {
    error = "nameNeeded";
    render(false);
    main.querySelector("#name")?.focus();
    return;
  }
  // A different name on a device that already replied is a different guest:
  // give them a fresh identity instead of overwriting the earlier reply.
  const same = (a, b) =>
    a.trim().toLocaleLowerCase().replace(/\s+/g, " ") ===
    b.trim().toLocaleLowerCase().replace(/\s+/g, " ");
  if (!provided && data?.guest?.name && !same(data.guest.name, draft)) {
    token = mint();
    put(KEY, token);
    data = {
      ...data,
      guest: null,
      crew: (data.crew || []).map((g) => ({ ...g, mine: false })),
    };
  }
  saving = answer;
  revision++;
  render(false);
  try {
    const yes = answer === "yes";
    data = await rpc("reply", {
      p_token: token,
      p_name: draft.trim(),
      p_answer: answer,
      p_venue: yes ? venue || null : null,
      p_note: yes && venue === "other" ? note.trim() || null : null,
      p_final: final,
    });
    if (!provided) put(KEY, token);
    saving = false;
    justSaved = next === "results";
    go(next);
  } catch {
    // A reply already finalized (e.g. in another tab) is read-only: show results.
    try {
      const fresh = await rpc("invitation", { p_token: token });
      if (fresh.guest?.final) {
        data = fresh;
        saving = false;
        justSaved = false;
        return go("results");
      }
    } catch {}
    // Success is only shown once the database has the reply.
    saving = false;
    error = "failure";
    render(false);
  }
}
async function load(quiet = false) {
  if (busyLoad || saving) return;
  busyLoad = true;
  const version = revision;
  const had = !!data;
  try {
    const fresh = await rpc("invitation", { p_token: valid(token) ? token : null });
    if (version !== revision || saving) return;
    const changed = JSON.stringify(fresh) !== JSON.stringify(data) || loadFailed;
    data = fresh;
    loadFailed = false;
    if (!synced) {
      synced = true;
      venue = data.guest?.venue || "";
      note = data.guest?.note || "";
      // The name field is never pre-filled: every guest types their own name.
    }
    if (step === "wait") return resume();
    if (!changed) return;
    if (step === "results") {
      const box = main.querySelector("#results");
      if (box) box.innerHTML = resultsHTML(data.crew);
    } else if (!had && (step === "ask" || (step === "invite" && !sealed))) render(false);
  } catch {
    if (step === "wait") {
      // Cannot check a previous reply: show the retry prompt.
      loadFailed = true;
      return render(false);
    }
    if (!quiet && version === revision) {
      loadFailed = true;
      if (step === "ask" || step === "invite") render(false);
    }
  } finally {
    busyLoad = false;
  }
}
// Returning guest: a completed reply only sees the live results; an
// unfinished "yes" continues at the venue poll with the same record.
function resume() {
  const g = data?.guest;
  step = "lang";
  if (g?.final) step = "results";
  else if (g?.answer === "yes") {
    draft = g.name;
    pending = "yes";
    step = "venue";
  } else if (g?.answer === "no") step = "sad";
  justSaved = false;
  shell();
  render(false);
}
export function privateLink(token) {
  return location.origin + BASE + "#r=" + encodeURIComponent(token);
}
export async function copyLink(url, container) {
  container.replaceChildren();
  try {
    await navigator.clipboard.writeText(url);
    container.textContent = t().copied;
  } catch {
    const field = document.createElement("input");
    field.readOnly = true;
    field.value = url;
    field.setAttribute("aria-label", t().copyFail);
    container.append(t().copyFail, field);
    field.select();
  }
}
function shell() {
  document.documentElement.lang = lang;
  document.body.classList.toggle("choosing", step === "lang");
  document.body.classList.toggle("guest", !isHost);
  document.title = (isHost ? t().host : t().special) + " · Party Post";
  document.querySelector("#mast").innerHTML =
    '<div class="mast-inner"><a class="wordmark" href="' +
    (isHost ? BASE : esc(location.pathname + location.hash)) +
    '"><img src="' + BASE + 'stamp.svg" alt=""><span class="wordmark-text">Party Post<span class="wordmark-dot">.</span></span></a><label class="language">' +
    icon("globe") +
    '<select id="lang" aria-label="' +
    t().language +
    '">' +
    Object.entries(languages)
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (k === lang ? "selected" : "") +
          ">" +
          flagEmoji[k] +
          " " +
          v +
          "</option>",
      )
      .join("") +
    "</select>" +
    icon("down") +
    "</label></div>";
  document.querySelector("#lang").onchange = (e) => {
    lang = e.target.value;
    put("pp-language", lang);
    shell();
    if (isHost) hostPanel.draw();
    else render(false);
  };
  // Guests see only the current step; the footer belongs to the host page.
  document.querySelector("#foot").innerHTML = !isHost
    ? ""
    :
    '<div class="footer-inner"><span>' +
    icon("heart") +
    esc(t().post) +
    '</span><a href="' +
    (isHost ? BASE : BASE + "host/") +
    '">' +
    icon(isHost ? "mail" : "lock") +
    esc(isHost ? t().guest : t().host) +
    "</a></div>";
}
function decor() {
  return '<div aria-hidden="true" class="decor"><b class="spark a">✦</b><b class="spark b">✦</b><b class="spark c">✧</b><i class="sprinkle pink"></i><i class="sprinkle peach"></i><i class="sprinkle violet"></i><i class="balloon balloon1"></i><i class="balloon balloon2"></i></div>';
}
function stamp() {
  return (
    '<div aria-hidden="true" class="postmark"><div class="waves"><i></i><i></i><i></i></div><div class="stamp-circle">' +
    icon("cake") +
    "<div>★ · ★</div></div></div>"
  );
}
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const bin = document.querySelector("#confetti");
  for (let i = 0; i < 28; i++) {
    const p = document.createElement("i");
    p.style.cssText =
      "left:" +
      Math.random() * 100 +
      "%;--dx:" +
      (Math.random() * 150 - 75) +
      "px;--delay:" +
      Math.random() * 0.35 +
      "s;background:" +
      ["#e38a86", "#efa83e", "#9c8bc2", "#95c4a6"][i % 4];
    bin.append(p);
    setTimeout(() => p.remove(), 2500);
  }
}
function renderChooser() {
  main.innerHTML =
    '<section class="chooser"><h1 lang="' +
    lang +
    '">' +
    esc(t().choose) +
    '</h1><ul class="lang-grid">' +
    Object.entries(languages)
      .map(
        ([k, v], i) =>
          '<li><button class="lang-card" data-lang="' +
          k +
          '" lang="' +
          k +
          '" style="--i:' +
          i +
          '"><span class="flag">' +
          flags[k] +
          '</span><span class="lang-name">' +
          esc(v) +
          "</span></button></li>",
      )
      .join("") +
    "</ul></section>";
  const section = main.querySelector(".chooser");
  main.querySelectorAll("[data-lang]").forEach(
    (b) =>
      (b.onclick = () => {
        if (section.classList.contains("leaving")) return;
        lang = b.dataset.lang;
        put("pp-language", lang);
        b.classList.add("picked");
        go("invite");
      }),
  );
}
shell();
if (isHost) {
  hostPanel.start();
} else {
  render(false);
  load();
  setInterval(() => {
    if (!document.hidden) load(true);
  }, 10000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load(true);
  });
}
