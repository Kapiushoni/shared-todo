import { firebaseConfig } from "./config.js";

const app = document.getElementById("app");
const STORE_KEY = "todo.projects";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const CODE_LEN = 6;

// ---------- tiny DOM helper ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class") el.className = v;
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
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

// ---------- setup screen when config is empty ----------
if (!firebaseConfig.projectId) {
  app.replaceChildren(
    h("div", { class: "setup" },
      h("h1", {}, "Почти готово"),
      h("p", { class: "muted" }, "Сайту нужна база данных Firebase, чтобы проекты были общими."),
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

    const createInput = h("input", { type: "text", placeholder: "Название проекта", maxlength: "100" });
    const createBtn = h("button", { type: "submit" }, "Создать");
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
    }, createInput, createBtn);

    const joinInput = h("input", { type: "text", class: "code", placeholder: "КОД", maxlength: "12" });
    const joinForm = h("form", {
      class: "row",
      onSubmit: (e) => {
        e.preventDefault();
        const code = normCode(joinInput.value);
        if (!code) return joinInput.focus();
        location.hash = `#/p/${code}`;
      },
    }, joinInput, h("button", { type: "submit", class: "ghost" }, "Войти"));

    app.replaceChildren(
      h("h1", {}, "Todo"),
      h("p", { class: "muted" }, "Общие списки задач по коду приглашения."),
      h("h2", {}, "Новый проект"),
      createForm,
      h("h2", {}, "Присоединиться по коду"),
      joinForm,
      projects.length ? h("h2", {}, "Мои проекты") : null,
      projects.length
        ? h("ul", { class: "list" }, projects.map((p) =>
            h("li", { class: "project-item", onClick: () => (location.hash = `#/p/${p.code}`) },
              h("span", { class: "name" }, p.name),
              h("span", { class: "code-tag" }, p.code),
            )))
        : null,
    );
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
    app.replaceChildren(h("p", { class: "muted" }, "Загрузка…"));
    let snap;
    try {
      snap = await fs.getDoc(fs.doc(db, "projects", code));
    } catch (err) {
      console.error(err);
      app.replaceChildren(backLink(), h("p", {}, "Ошибка соединения с базой."));
      return;
    }
    if (!snap.exists()) {
      forgetProject(code);
      app.replaceChildren(backLink(), h("h1", {}, "Не найдено"), h("p", { class: "muted" }, `Проекта с кодом ${code} нет.`));
      return;
    }
    const name = snap.data().name;
    rememberProject(code, name);
    renderProject(code, name);
  }

  function backLink() {
    return h("button", { class: "link back", onClick: () => (location.hash = "") }, "← Проекты");
  }

  function renderProject(code, name) {
    const inviteUrl = `${location.origin}${location.pathname}#/p/${code}`;
    const list = h("ul", { class: "list" }, h("li", { class: "empty" }, "Загрузка…"));

    const input = h("input", { type: "text", placeholder: "Новая задача", maxlength: "500" });
    const form = h("form", {
      class: "row",
      onSubmit: async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.value = "";
        input.focus();
        try {
          await fs.addDoc(fs.collection(db, "projects", code, "todos"), {
            text, done: false, createdAt: fs.serverTimestamp(),
          });
        } catch (err) {
          console.error(err);
          toast("Не удалось добавить");
        }
      },
    }, input, h("button", { type: "submit" }, "Добавить"));

    const copy = async (text, msg) => {
      try { await navigator.clipboard.writeText(text); toast(msg); }
      catch { prompt("Скопируйте:", text); }
    };

    app.replaceChildren(
      backLink(),
      h("div", { class: "header" },
        h("h1", {}, name),
        h("button", {
          class: "link small",
          onClick: () => {
            if (confirm("Убрать проект из вашего списка? Сам проект и задачи останутся у других участников.")) {
              forgetProject(code);
              location.hash = "";
            }
          },
        }, "Покинуть"),
      ),
      h("div", { class: "invite" },
        h("span", { class: "muted" }, "Код приглашения"),
        h("span", { class: "code-big" }, code),
        h("button", { class: "link", onClick: () => copy(code, "Код скопирован") }, "копировать код"),
        h("button", { class: "link", onClick: () => copy(inviteUrl, "Ссылка скопирована") }, "копировать ссылку"),
      ),
      form,
      list,
    );
    input.focus();

    const q = fs.collection(db, "projects", code, "todos");
    unsubscribe = fs.onSnapshot(q, (s) => {
      const todos = s.docs.map((d) => {
        const data = d.data({ serverTimestamps: "estimate" });
        return { id: d.id, ...data, t: data.createdAt?.toMillis?.() ?? Date.now() };
      });
      // open first (oldest on top), then done
      todos.sort((a, b) => (a.done - b.done) || (a.t - b.t));
      list.replaceChildren(
        ...(todos.length
          ? todos.map((t) => todoItem(code, t))
          : [h("li", { class: "empty" }, "Задач пока нет.")]),
      );
    }, (err) => {
      console.error(err);
      list.replaceChildren(h("li", { class: "empty" }, "Ошибка загрузки задач."));
    });
  }

  function todoItem(code, t) {
    const ref = fs.doc(db, "projects", code, "todos", t.id);
    const toggle = () => fs.updateDoc(ref, { done: !t.done }).catch((e) => { console.error(e); toast("Ошибка"); });
    return h("li", { class: "todo" + (t.done ? " done" : "") },
      h("button", { class: "check", "aria-label": t.done ? "Вернуть" : "Выполнено", onClick: toggle }, t.done ? "✓" : ""),
      h("span", { class: "text", onClick: toggle }, t.text),
      h("button", {
        class: "link del", "aria-label": "Удалить",
        onClick: () => fs.deleteDoc(ref).catch((e) => { console.error(e); toast("Ошибка"); }),
      }, "×"),
    );
  }
}
