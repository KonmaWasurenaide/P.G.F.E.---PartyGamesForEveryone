# PartyBox

Helyi, Jackbox-szerű partyjáték-platform Angular frontenddel, Node.js/Socket.IO backenddel és megosztott TypeScript-típusokkal.

## Fejlesztői indítás

1. Telepítsd a Node.js 22-t, majd a projekt gyökerében futtasd:

   ```powershell
   npm ci
   ```

2. Indítsd el a backendet egy terminálban:

   ```powershell
   npm run dev:backend
   ```

3. Egy másik terminálban indítsd el az Angular fejlesztői szervert:

   ```powershell
   npm run dev:frontend
   ```

4. Nyisd meg a `http://localhost:4200` címet. A frontend fejlesztői proxyja a `localhost:3000` backendhez továbbítja az API- és Socket.IO-kéréseket.

## Docker Desktop

1. Másold le a minta-környezeti fájlt:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Állítsd be a `.env` fájl `PUBLIC_HOST_URL` értékét a laptop Wi-Fi IPv4-címére, például `http://123.456.7.89:8080`. Ez a cím kerül a csatlakozási QR-kódba.
3. A projekt gyökerében építsd fel és indítsd el a teljes alkalmazást:

   ```powershell
   docker compose up --build -d
   ```

4. A játék a `http://localhost:8080` címen érhető el. A Docker Desktop **Containers** nézetében a `partybox-platform` Compose-verem egyetlen egységként látszik: a **Start** és **Stop** gombbal egy kattintással indítható, illetve állítható le. Az első build után később a terminálból a `docker compose start` és `docker compose stop` parancs is használható.
5. A leállításhoz a Desktop Stop gombját, vagy terminálból ezt használd:

   ```powershell
   docker compose down
   ```

### QR-kód és Wi-Fi elérés

- Windows alatt futtasd az `ipconfig` parancsot, és a **Wireless LAN adapter Wi-Fi** részben keresd az **IPv4 Address** sort. Ezt írd a `.env` fájlban a `PUBLIC_HOST_URL` helyére, a `:8080` porttal együtt.
- A csatlakozó telefon vagy másik eszköz legyen ugyanazon a Wi-Fi-hálózaton; a QR-kód a beállított címet fogja megnyitni.
- Ha egy másik eszközről nem érhető el, engedélyezd a Windows Tűzfalon a bejövő TCP-forgalmat a **8080-as porton**, lehetőleg csak a privát hálózati profilhoz.

## Hogyan adj hozzá új játékot?

1. Készíts egy, a `GameEngine` interfészt megvalósító játékosztályt a `backend/src/games/<azonosító>/` alatt. Írd meg a játék metaadatait, `settingsSchema`-ját, körlogikáját és eredményeit.
2. Regisztráld a játékot a `backend/src/core/game-registry.ts` fájlban. A Core szobakezelését nem kell módosítani.
3. Készíts Angular host- és játékosnézetet a `frontend/src/app/games/<azonosító>/` alatt.
4. Regisztráld a két komponenst a `frontend/src/app/games/game-ui-registry.ts` fájlban, a backenddel megegyező játékazonosítóval.
5. A `getHostState()` csak házigazdai adatot adjon vissza, a `getPlayerState(playerId)` pedig kizárólag az adott játékos számára látható állapotot. Minden felhasználói szöveg legyen magyar, és TV-n is könnyen olvasható.
6. Ellenőrizd a teljes buildet:

   ```powershell
   npm run build
   ```

Részletes fejlesztési konvenciók: [`.github/copilot-instructions.md`](.github/copilot-instructions.md).
