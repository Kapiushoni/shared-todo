# Todo

**Сайт:** https://kapiushoni.github.io/shared-todo/

Минималистичные общие todo-списки. Статический сайт для GitHub Pages, данные хранятся в Firebase Firestore.

- создать проект и получить 6-символьный код;
- пригласить человека по коду или по ссылке;
- добавлять задачи, вычёркивать и удалять их. Изменения видны всем участникам сразу.

## Настройка Firebase

1. https://console.firebase.google.com: создать проект (Analytics можно выключить).
2. Build → Firestore Database → Create database (Production mode, любой регион).
3. Firestore → Rules: вставить содержимое `firestore.rules` и нажать Publish.
4. Project settings → Your apps → Web (`</>`): зарегистрировать приложение, скопировать `firebaseConfig` в `config.js`.

Ключи из `config.js` публичные по замыслу Firebase: доступ ограничивают правила. Проект можно открыть, только зная его код.
