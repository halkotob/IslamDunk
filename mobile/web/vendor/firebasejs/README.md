Firebase JS SDK 10.12.2 (Apache-2.0, licence header in each file), the same three files the web game imports from
https://www.gstatic.com/firebasejs/10.12.2/. Copied from the `firebase@10.12.2` npm package for the iOS app, so the
app never loads code from the network. The only edit: auth and database import `./firebase-app.js` instead of the
gstatic URL. Keep the version in step with `FIREBASE_SDK` in src/online/net.js.
