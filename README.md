# The List — setup guide

A shared shopping list for you and your group. No accounts needed —
everyone just opens the same link. You get a separate admin page to
lock the board.

## What's in this folder

- `index.html` / `app.js` — the shopping list everyone uses
- `admin.html` / `admin.js` — your admin console (lock, clear list)
- `style.css` — shared styling
- `firebase-config.js` — where you paste your Firebase project keys
- `firestore.rules` — database security rules

## 1. Create a Firebase project (free)

1. Go to https://console.firebase.google.com and click **Add project**.
2. Name it anything (e.g. "our-shopping-list"), finish the wizard.

## 2. Turn on Firestore (the database)

1. In the left sidebar: **Build > Firestore Database > Create database**.
2. Choose **Start in production mode**, pick a region close to you, click Create.
3. Go to the **Rules** tab, delete what's there, and paste in the
   contents of `firestore.rules` from this folder. Click **Publish**.

## 3. Turn on anonymous sign-in

The app signs everyone in anonymously behind the scenes — no login
screen, but it lets Firestore tell "someone using the app" apart from
a random stranger poking the database directly.

1. **Build > Authentication > Get started**.
2. Under **Sign-in method**, enable **Anonymous**.

## 4. Get your config keys

1. Click the gear icon (⚙) next to "Project Overview" > **Project settings**.
2. Scroll to **Your apps**, click the **</>** (web) icon to register a new web app.
3. Give it any nickname, skip Firebase Hosting for now, click Register.
4. You'll see a `firebaseConfig` object — copy the values into
   `firebase-config.js` in this folder (replace the placeholder text).

## 5. Set your admin password

Open `admin.js` and change this line near the top:

```js
const ADMIN_PASSWORD = "changeme123";
```

Pick something only you know. (See the security note in that file —
this keeps honest people from casually toggling the lock, but since
there are no real accounts, don't treat it as bulletproof.)

## 6. Try it locally in VS Code

Install the **Live Server** extension in VS Code, right-click
`index.html`, choose **Open with Live Server**. It should load the
board in your browser. Add an item to confirm it's talking to
Firestore (check the Firestore console — you should see it appear
under the `items` collection).

## 7. Put it online so your group can use it

The easiest free option is **Firebase Hosting**:

1. Install Node.js if you don't have it (https://nodejs.org).
2. In VS Code's terminal, inside this folder, run:
   ```
   npm install -g firebase-tools
   firebase login
   firebase init hosting
   ```
3. When it asks for your public directory, enter `.` (this folder).
4. Say **No** to "configure as a single-page app".
5. Say **No** to overwriting `index.html`.
6. Deploy:
   ```
   firebase deploy --only hosting
   ```
7. It'll print a URL like `https://your-project.web.app` — that's
   your shared link. Send that to your group of 20, and keep the
   `/admin.html` page (e.g. `https://your-project.web.app/admin.html`)
   to yourself.

## 8. Add it to your phone's home screen

Open the link on your phone:
- **iPhone (Safari):** tap Share → "Add to Home Screen"
- **Android (Chrome):** tap the ⋮ menu → "Add to Home screen"

It'll open full-screen like a regular app.

## Customizing later

- **Categories & colors:** edit the `CATEGORIES` array at the top of `app.js`.
- **Auto-guess keywords:** edit `KEYWORD_MAP` in `app.js` — add words for items it's guessing wrong on.
- **Admin password:** `admin.js`.
