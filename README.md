# Ритм Дня

Особистий застосунок для навчання (англійська B2→C1, йога, дебати, сценаристика).
Працює як статичний сайт на **GitHub Pages**, дані синхронізуються через **Firebase Firestore**,
Пароль входу за замовчуванням **1234** (змінюється в `config.json` → `auth.passcode`).

## Де всі налаштування

**Усе в одному файлі — `config.json`** (корінь репозиторію): пароль входу, Firebase, акаунт власника.
Окремих `.env`/json-файлів більше немає. Поки `firebase.enabled = false`, застосунок працює лише локально (дані в браузері).

## Запуск на GitHub Pages

1. Створи репозиторій (наприклад `rythm_day`), запуш код у гілку `main`.
2. Settings → Pages → Source: **GitHub Actions**. Після push сайт збирається сам:
   `https://<логін>.github.io/<репозиторій>/`.

## Підключення Firebase (коли будеш готовий)

1. Firebase Console → Add project → Project settings → Your apps → **Web (</>)** → скопіюй `firebaseConfig`.
2. Встав значення у `config.json` → `firebase` (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`) і постав `"enabled": true`.
3. Authentication → Sign-in method → увімкни **Email/Password**; Settings → Authorized domains → додай `<логін>.github.io`.
4. У `config.json` → `owner.password` постав свій пароль (мін. 6 символів). Акаунт власника створиться сам при першому вході.
5. Firestore Database → Create database (`(default)`, Production) → Rules → встав `firestore.rules` → Publish.
6. Commit + push — сайт перезбереться.

## Як дані лежать у Firestore

- `users/{uid}/appState/main` — увесь стан **крім слів** (плани, нотатки, дебати тощо).
- `users/{uid}/wordGroups/{група}_{частина}` — словник, розкладений за першою літерою
  (`a_01`, `a_02`, …, `other_01`). Одна частина — до 100 слів або ~400 КБ, тож ліміт 1 МБ на документ не страшний.
- Дублікати слів (без урахування регістру) прибираються при завантаженні й при кожному збереженні.
- У хмару пишуться лише змінені групи. Старий формат (усі слова в одному документі) мігрує автоматично при першому вході.
- Правила `firestore.rules` вже покривають усі піддокументи `users/{uid}/...`.

## Безпека (важливо)

- Пароль входу перевіряється у браузері, а вхід у Firebase використовує фіксований акаунт з `config.json` → `owner`.
  Це захист «для показу», а не серйозний: хто прочитає код сайту, може дістатися до даних. Для реального
  захисту заміни на Google-вхід із правилами за email.
- Firebase `apiKey` у конфігу публічний за задумом; доступ обмежують правила Firestore.

## Локально

```bash
npm install
npm run dev      # http://localhost:3000
npm run build
```

`legacy-server/` — старий бекенд, не використовується.
