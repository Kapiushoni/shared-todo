import { firebaseConfig } from "./config.js";

const app = document.getElementById("app");
const STORE_KEY = "todo.projects";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const CODE_LEN = 6;
const PRIORITIES = ["low", "med", "high", "crit"];
const DEFAULT_PRIO = 1;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- tiny DOM helper ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const title = (text) => h("h1", { class: "glitch", "data-text": text }, text);

function typed(text, cls = "muted") {
  const el = h("p", { class: `${cls} typed` });
  const cursor = h("span", { class: "cursor" }, "█");
  if (reducedMotion) { el.append(text, cursor); return el; }
  let i = 0;
  const node = document.createTextNode("");
  el.append(node, cursor);
  const tick = () => {
    node.data = text.slice(0, ++i);
    if (i < text.length) setTimeout(tick, 18 + Math.random() * 30);
  };
  setTimeout(tick, 150);
  return el;
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2200);
}

// ---------- matrix rain background ----------
(function rain() {
  if (reducedMotion) return;
  const c = document.getElementById("rain");
  const ctx = c.getContext("2d");
  const glyphs = "アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF<>/{}[]#$";
  const size = 16;
  let cols = [];
  const resize = () => {
    c.width = innerWidth;
    c.height = innerHeight;
    cols = Array.from({ length: Math.ceil(c.width / size) }, () => Math.random() * -50);
  };
  resize();
  addEventListener("resize", resize);
  let last = 0;
  const draw = (t) => {
    requestAnimationFrame(draw);
    if (t - last < 55 || document.hidden) return;
    last = t;
    ctx.fillStyle = "rgba(5, 8, 6, 0.12)";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = `${size - 2}px JetBrains Mono, monospace`;
    cols.forEach((y, i) => {
      const ch = glyphs[(Math.random() * glyphs.length) | 0];
      ctx.fillStyle = Math.random() > 0.97 ? "#d6ffe6" : "#00ff88";
      ctx.fillText(ch, i * size, y * size);
      cols[i] = y * size > c.height && Math.random() > 0.975 ? 0 : y + 1;
    });
  };
  requestAnimationFrame(draw);
})();

// ---------- local list of joined projects ----------
const loadProjects = () => {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch { return []; }
};
const saveProjects = (list) => localStorage.setItem(STORE_KEY, JSON.stringify(list));
function rememberProject(code, name) {
  const list = loadProjects().filter((p) => p.code !== code);
  list.unshift({ code, name });
  saveProjects(list);
}
function forgetProject(code) {
  saveProjects(loadProjects().filter((p) => p.code !== code));
}

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
const normCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

function prioPicker(initial, onChange) {
  let value = initial;
  const btns = PRIORITIES.map((p, i) =>
    h("button", {
      type: "button",
      class: `p${i}` + (i === value ? " on" : ""),
      onClick: () => {
        value = i;
        btns.forEach((b, j) => b.classList.toggle("on", j === i));
        onChange(i);
      },
    }, p));
  return h("div", { class: "prio-picker" }, btns);
}

// ---------- setup screen when config is empty ----------
if (!firebaseConfig.projectId) {
  app.replaceChildren(
    h("div", { class: "setup" },
      title("setup_required"),
      typed("Сайту нужна база данных Firebase, чтобы проекты были общими."),
      h("p", {}, "Заполните ", h("code", {}, "config.js"), " конфигом веб-приложения из Firebase Console."),
    ),
  );
} else {
  start();
}

async function start() {
  const V = "11.0.2";
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const fs = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);
  const db = fs.getFirestore(initializeApp(firebaseConfig));

  let unsubscribe = null;

  window.addEventListener("hashchange", route);
  route();

  function route() {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    const m = location.hash.match(/^#\/p\/([A-Za-z0-9]+)/);
    if (m) openProject(normCode(m[1]));
    else renderHome();
  }

  // ---------- home ----------
  function renderHome() {
    const projects = loadProjects();

    const createInput = h("input", { type: "text", placeholder: "название проекта", maxlength: "100" });
    const createBtn = h("button", { type: "submit", class: "primary" }, "init");
    const createForm = h("form", {
      class: "row",
      onSubmit: async (e) => {
        e.preventDefault();
        const name = createInput.value.trim();
        if (!name) return createInput.focus();
        createBtn.disabled = true;
        try {
          const code = await createProject(name);
          rememberProject(code, name);
          location.hash = `#/p/${code}`;
        } catch (err) {
          console.error(err);
          toast("Не удалось создать проект");
          createBtn.disabled = false;
        }
      },
    }, h("label", { class: "prompt" }, createInput), createBtn);

    const joinInput = h("input", { type: "text", class: "code", placeholder: "код", maxlength: "12" });
    const joinForm = h("form", {
      class: "row",
      onSubmit: (e) => {
        e.preventDefault();
        const code = normCode(joinInput.value);
        if (!code) return joinInput.focus();
        location.hash = `#/p/${code}`;
      },
    }, h("label", { class: "prompt" }, joinInput), h("button", { type: "submit", class: "ghost" }, "connect"));

    app.replaceChildren(
      title("todo://"),
      typed("Общие списки задач. Создай проект, отдай код, работайте вместе."),
      h("h2", {}, "new_project"),
      createForm,
      h("h2", {}, "join --code"),
      joinForm,
      projects.length ? h("h2", {}, "ls ~/projects") : null,
      projects.length
        ? h("ul", { class: "list" }, projects.map((p, i) =>
            h("li", {
              class: "project-item",
              style: `animation-delay:${i * 40}ms`,
              onClick: () => (location.hash = `#/p/${p.code}`),
            },
              h("span", { class: "name" }, p.name),
              h("span", { class: "code-tag" }, p.code),
            )))
        : null,
    );
    createInput.focus();
  }

  async function createProject(name) {
    for (let i = 0; i < 5; i++) {
      const code = randomCode();
      const ref = fs.doc(db, "projects", code);
      const snap = await fs.getDoc(ref);
      if (snap.exists()) continue;
      await fs.setDoc(ref, { name, createdAt: fs.serverTimestamp() });
      return code;
    }
    throw new Error("Could not generate a free code");
  }

  // ---------- project ----------
  async function openProject(code) {
    app.replaceChildren(h("p", { class: "muted" }, `> connecting ${code}`, h("span", { class: "cursor" }, "█")));
    let snap;
    try {
      snap = await fs.getDoc(fs.doc(db, "projects", code));
    } catch (err) {
      console.error(err);
      app.replaceChildren(backLink(), title("connection_error"), typed("Ошибка соединения с базой."));
      return;
    }
    if (!snap.exists()) {
      forgetProject(code);
      app.replaceChildren(backLink(), title("404"), typed(`Проекта с кодом ${code} нет.`));
      return;
    }
    const name = snap.data().name;
    rememberProject(code, name);
    renderProject(code, name);
  }

  function backLink() {
    return h("button", { class: "link back", onClick: () => (location.hash = "") }, "← cd ..");
  }

  function renderProject(code, name) {
    const inviteUrl = `${location.origin}${location.pathname}#/p/${code}`;
    const list = h("ul", { class: "list" }, h("li", { class: "empty" }, "loading…"));
    const statsText = h("span", {}, "0/0");
    const barFill = h("i", { style: "width:0%" });

    // composer
    let prio = DEFAULT_PRIO;
    const input = h("input", { type: "text", placeholder: "новая задача", maxlength: "500" });
    const descArea = h("textarea", { placeholder: "описание (необязательно)", maxlength: "5000", rows: "3" });
    descArea.hidden = true;
    const descToggle = h("button", {
      type: "button",
      class: "link small",
      onClick: () => {
        descArea.hidden = !descArea.hidden;
        descToggle.textContent = descArea.hidden ? "+ описание" : "− описание";
        if (!descArea.hidden) descArea.focus();
      },
    }, "+ описание");

    const form = h("form", {
      class: "composer",
      onSubmit: async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return input.focus();
        const desc = descArea.value.trim();
        input.value = "";
        descArea.value = "";
        input.focus();
        try {
          await fs.addDoc(fs.collection(db, "projects", code, "todos"), {
            text, desc, priority: prio, done: false, createdAt: fs.serverTimestamp(),
          });
        } catch (err) {
          console.error(err);
          toast("Не удалось добавить");
        }
      },
    },
      h("div", { class: "field" }, h("label", { class: "prompt" }, input), h("button", { type: "submit", class: "primary" }, "push")),
      descArea,
      h("div", { class: "meta" }, prioPicker(prio, (v) => (prio = v)), descToggle),
    );
    // Ctrl/Cmd+Enter in description submits
    descArea.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) form.requestSubmit();
    });

    const copy = async (text, msg) => {
      try { await navigator.clipboard.writeText(text); toast(msg); }
      catch { prompt("Скопируйте:", text); }
    };

    app.replaceChildren(
      backLink(),
      h("div", { class: "header" },
        title(name),
        h("button", {
          class: "link small",
          onClick: () => {
            if (confirm("Убрать проект из вашего списка? Сам проект и задачи останутся у других участников.")) {
              forgetProject(code);
              location.hash = "";
            }
          },
        }, "exit"),
      ),
      h("div", { class: "invite" },
        h("span", { class: "muted" }, "invite_code:"),
        h("span", { class: "code-big" }, code),
        h("button", { class: "link", onClick: () => copy(code, "Код скопирован") }, "[copy code]"),
        h("button", { class: "link", onClick: () => copy(inviteUrl, "Ссылка скопирована") }, "[copy link]"),
      ),
      form,
      h("div", { class: "stats" }, statsText, h("div", { class: "bar" }, barFill)),
      list,
    );
    input.focus();

    // ----- live list -----
    const open = new Set();      // expanded todo ids
    const seen = new Set();      // ids already rendered (to animate only new ones)
    const prevDone = new Map();  // id -> done, to animate the strike-through
    let latest = null;
    let first = true;

    const editing = () => list.contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA";
    list.addEventListener("focusout", () => setTimeout(() => { if (latest && !editing()) render(latest); }));

    function render(todos) {
      latest = todos;
      if (editing()) return; // don't wipe a description that is being typed

      const done = todos.filter((t) => t.done).length;
      statsText.textContent = `${done}/${todos.length} done`;
      barFill.style.width = todos.length ? `${(done / todos.length) * 100}%` : "0%";

      if (!todos.length) {
        list.replaceChildren(h("li", { class: "empty" }, "задач пока нет"));
        return;
      }
      const items = todos.map((t) => {
        const isNew = !first && !seen.has(t.id);
        const justDone = prevDone.get(t.id) === false && t.done;
        seen.add(t.id);
        prevDone.set(t.id, t.done);
        return todoItem(code, t, { isNew, justDone, open });
      });
      list.replaceChildren(...items);
      first = false;
    }

    const q = fs.collection(db, "projects", code, "todos");
    unsubscribe = fs.onSnapshot(q, (s) => {
      const todos = s.docs.map((d) => {
        const data = d.data({ serverTimestamps: "estimate" });
        return {
          id: d.id,
          text: data.text,
          desc: data.desc || "",
          priority: Number.isInteger(data.priority) ? data.priority : DEFAULT_PRIO,
          done: !!data.done,
          t: data.createdAt?.toMillis?.() ?? Date.now(),
        };
      });
      // open first; within each group: higher priority first, then oldest first
      todos.sort((a, b) => (a.done - b.done) || (b.priority - a.priority) || (a.t - b.t));
      render(todos);
    }, (err) => {
      console.error(err);
      list.replaceChildren(h("li", { class: "empty" }, "ошибка загрузки задач"));
    });
  }

  function todoItem(code, t, { isNew, justDone, open }) {
    const ref = fs.doc(db, "projects", code, "todos", t.id);
    const fail = (e) => { console.error(e); toast("Ошибка: обновите правила Firestore?"); };
    const isOpen = open.has(t.id);

    const toggleDone = () => fs.updateDoc(ref, { done: !t.done }).catch(fail);
    const cyclePrio = () => fs.updateDoc(ref, { priority: (t.priority + 1) % PRIORITIES.length }).catch(fail);

    const desc = h("textarea", { placeholder: "описание…", maxlength: "5000", rows: "3", value: t.desc });
    desc.addEventListener("change", () => {
      const v = desc.value.trim();
      if (v !== t.desc) fs.updateDoc(ref, { desc: v }).catch(fail);
    });

    const li = h("li", {
      class: [
        "todo", `p${t.priority}`,
        t.done && !justDone ? "done" : "",
        isOpen ? "open" : "",
        isNew ? "new" : "",
      ].join(" "),
    },
      h("div", { class: "row-main" },
        h("button", { class: "check", "aria-label": t.done ? "Вернуть" : "Выполнено", onClick: toggleDone }, t.done ? "✓" : ""),
        h("button", { class: "tag", title: "Сменить приоритет", onClick: cyclePrio }, PRIORITIES[t.priority]),
        h("span", {
          class: "text",
          title: "Описание",
          onClick: () => {
            const nowOpen = li.classList.toggle("open");
            nowOpen ? open.add(t.id) : open.delete(t.id);
            if (nowOpen && !t.desc) desc.focus();
          },
        }, t.text, h("span", { class: "has-desc" }, t.desc ? "▸" : "")),
        h("button", {
          class: "link del", "aria-label": "Удалить",
          onClick: () => fs.deleteDoc(ref).catch(fail),
        }, "×"),
      ),
      h("div", { class: "details" }, h("div", {}, desc)),
    );

    // play the strike-through animation for an item that just got completed
    if (justDone) requestAnimationFrame(() => requestAnimationFrame(() => li.classList.add("done")));
    return li;
  }
}
