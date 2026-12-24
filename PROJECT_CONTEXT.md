# PartyBox – másik chatbe másolható projektkontextus

## Rövid projektleírás

A PartyBox egy helyi, Jackbox-szerű, többjátékos partyjáték-platform. Egy házigazda a nagy képernyőn/TV-n mutatja a játékot, a többiek telefonról csatlakoznak QR-kóddal vagy szobakóddal. A projekt npm workspaces monorepo: közös TypeScript-típusok, Node.js/Express/Socket.IO backend és Angular frontend.

## Technológia és felépítés

- Gyökér `package.json`: npm workspaces (`shared`, `backend`, `frontend`), összehangolt build és fejlesztői indítási parancsok. A `package-lock.json` a függőségek lockfile-ja.
- `shared/src/types/`: a backend és frontend közös játék-, beállítás-, játékos-, szoba-, eredmény- és socket-típusai. A Socket.IO események itt vannak tipizálva.
- `backend/src/server.ts`: Express/Socket.IO belépési pont, HTTP API, socket-eseménykezelők és szobaállapotok küldése.
- `backend/src/core/room-manager.ts`: szobák és játékosok életciklusa, csatlakozás/újracsatlakozás, játék indítása, akciók továbbítása, eredményhirdetés.
- `backend/src/core/game-registry.ts`: backend játékmotor-regiszter és `settingsSchema` validációja.
- `backend/src/games/base-game.ts`: `GameEngine` szerződés.
- `backend/src/games/who-wrote-this/`: a „Ki írta ezt?” játékmotorja és kérdésbankja.
- `frontend/src/app/app.routes.ts`: Angular routing. A komponensek standalone Angular-komponensek, többnyire inline template-ekkel és szigorú template/type checkinggel.
- `frontend/src/app/core/socket.service.ts`: a kliens Socket.IO kapcsolata, megosztott szoba/játék/eredmény state-je és kliensműveletek.
- `frontend/src/app/pages/`: közös host/player oldalak (játékválasztás, lobby, host-játéknézet, eredmények, telefonos csatlakozás).
- `frontend/src/app/games/game-ui-registry.ts`: játékazonosító → host- és player-komponens regiszter.
- `frontend/src/app/games/who-wrote-this/`: ehhez a játékhoz tartozó host/player nézetek, állapottípusok és játékstílusok.
- `.github/copilot-instructions.md`: monorepo-, játékbővítési, adatvédelmi és magyar UI konvenciók.
- `README.md`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `docker-compose.yml`, `.dockerignore`, `.env.example`: fejlesztői és Docker Desktop használat, build/deploy.

## Jelenlegi játékmenet: „Ki írta ezt?”

- A backend a `WHO_WROTE_THIS_QUESTIONS` bankból véletlenszerű, ismétlés nélküli kérdéseket választ a beállított körszámig. A bank jelenleg 75 magyar kérdésből áll.
- A beállítások: körök száma (1–20, alapértelmezés 3), válasz-/tippelési idő (5–120 mp, alapértelmezés 30).
- Fázisok: `answering` → `guessing` → `revealing` → következő kör vagy `complete`.
- Minden játékos egy legfeljebb 280 karakteres anonim szöveges választ ad, utána a sajátját kivéve a válaszokhoz játékost tippel. A helyes tipp 100 pontot ér, hibás tippért jelenleg nincs levonás.
- A köridő lejártakor a játék továbblép; a felfedési fázis 5 másodpercig tart.

## Új játék hozzáadásának szerződése

1. Hozz létre egy `GameEngine`-t megvalósító osztályt a `backend/src/games/<game-id>/` mappában. Implementáld a metaadatokat (`id`, név, leírás, játékosszám, `settingsSchema`), az `init`, `handleAction`, `getHostState`, `getPlayerState`, `getResults`, `dispose` metódusokat.
2. Regisztráld a konstruktort a `backend/src/core/game-registry.ts`-ben.
3. Készíts standalone Angular host- és player-komponenst a `frontend/src/app/games/<game-id>/` alatt; mindkettő a `SocketService` saját nézethez tartozó state-jét használja.
4. Regisztráld a host/player komponenseket a `frontend/src/app/games/game-ui-registry.ts`-ben, a backenddel azonos `game-id` alatt.
5. A megosztott, mindenki számára látható protokoll/típus változtatásait a `shared/src/types/` alatt vezesd át.
6. Az új játékot próbáld végig host, játékos és eredmény nézetből. Ne módosítsd a Core szobakezelést vagy socket-protokollt, hacsak az új, általános képesség ténylegesen nem igényli.

## Állapotvédelem és játékszabályok

- A `getHostState()` csak a házigazdának szánt adatot adja vissza.
- A `getPlayerState(playerId)` csak az adott játékosnak megengedett adatot adja vissza. Ne küldd ki az adott játékos titkos válaszát/tippjét, mások rejtett adatát vagy belső tokeneket.
- A backend külön küldi a `game:host-state` és `game:player-state` eseményeket. A UI ne olvasson a másik nézet state-jéből.
- A játékállapot, akciók és publikus DTO-k legyenek típusosak, ellenőrzöttek; a beérkező kliensadatot a backend validálja.
- Minden játékosnak szánt UI-szöveg magyar legyen (metaadatok, leírások, beállítások, hibaüzenetek, host/player felület).
- A UI TV-ről távolról olvasható, a telefonos vezérlés mobilon kényelmes legyen.
- Kövesd a meglévő TypeScript/Angular mintákat, maradjon strict typing, kerüld a fölösleges `any`-t és az irreleváns átalakításokat.

## Futás, szobák és protokoll

- `npm ci`: függőségek telepítése.
- `npm run dev:backend`: előbb lefordítja a `shared` csomagot, majd elindítja a backendet `tsx watch`-csel.
- `npm run dev:frontend`: előbb lefordítja a `shared` csomagot, majd indítja az Angular dev servert.
- Fejlesztői frontend: `http://localhost:4200`; backend: `http://localhost:3000`. A `frontend/proxy.conf.json` az `/api` és `/socket.io` kéréseket továbbítja.
- API: `GET /api/games` a regisztrált játék-metaadatokhoz, `GET /api/config` a `PUBLIC_HOST_URL`-hez.
- Socket események típusdefiníciója: `shared/src/types/socket-events.ts`. Fő kliens műveletek: szoba létrehozása/csatlakozás/elhagyás/bezárás, játék indítása, általános `game:action`.
- A szobák és játékmenet jelenleg a backend memóriájában élnek; adatbázis vagy tartós backend tárolás nincs.
- A játékos újracsatlakozása szobán belüli player tokennel történik; a böngésző munkamenet-tokenjét a player oldal lokális tárolója kezeli.

## Docker

- A Compose projekt neve `partybox-platform`; a frontend egyetlen publikált portja `8080:80`, a backend belső `3000`-es porton fut.
- Mindkét image build contextje a monorepo gyökere, mert a `shared` csomagot is buildelni kell.
- Az Angular production build statikus fájljait Nginx szolgálja ki; az Nginx `/api` és `/socket.io` kéréseket továbbít a `backend` service felé, WebSocket upgrade-dzsel és SPA fallbackkel.
- A Compose `.env` fájlt vár, `PUBLIC_HOST_URL` kell a QR-kód által használt elérési címhez. A helyi `.env` titkos/helygép-specifikus fájl, ne olvasd ki, ne írd bele dokumentumba és ne commitold. A minta a `.env.example`.
- Indítás: `docker compose up --build -d`; leállítás: `docker compose down`. `restart: "no"` van beállítva.

## Tervezett/javasolt játékötletek

Az `Ideas.txt` alapján:

- **Haver-tőzsde:** titkos fogadások a játékosokra, a fordulók közötti hírek befolyásolják a pontértéket.
- **Hazugságvizsgáló:** egy játékos titkos „igazat mond/hazudik” szerepet kap, a többiek szavaznak.
- **Bírósági tárgyalás:** vádló és védő rövid beszéde, a többiek esküdtek.
- **Telefonos időbomba:** gyors kategóriás körök, időzített továbbadás.
- **Hang-szobrász/Effekt-mester:** telefonról beküldött hanghatások és közös szavazás.

Ezek ötletek, nem implementált funkciók. Az ötletelésnél különösen a mobil böngésző korlátait, az anonimitást/adatvédelmet, a szinkronizálást, időzítőket és a host/player állapot szétválasztását vedd figyelembe.

## Licenc és tesztelés

- A gyökérben jelenleg nincs `LICENSE` fájl. A projekt licencét ne állítsd be önkényesen; új licencelési igényhez előbb kérj megerősítést.
- A package scriptek között nincs külön tesztparancs vagy tesztfájl-csomag konfigurálva. Új viselkedésnél adj célzott tesztet, ha a meglévő toolchain engedi.
- Teljes build: `npm run build` (shared → backend → frontend).
- Utolsó ismert ellenőrzés: a teljes npm build sikeres volt; a `docker compose config --quiet` sikeres volt. A `docker compose build` akkor nem futott le, mert a Docker Desktop Linux engine nem volt elérhető. A következő munkánál validálj újra, ne tekintsd a korábbi futást a mostani változtatások ellenőrzésének.

## Következő chatben használható munkautasítás

„A fenti projektkontextus alapján implementáld a következő funkciót: **[IDE ÍRD A FUNKCIÓT]**. Először ellenőrizd a kapcsolódó jelenlegi kódot és a munkafa változásait, majd a meglévő architektúrához illő, minimális módosítással dolgozz. Tartsd meg a GameEngine és a két regiszter plugin-szerződését, a host/player privát állapotok szétválasztását, a magyar UI-t és a szigorú TypeScript-típusokat. Módosítsd a közös típusokat is, ha szükséges; adj célzott tesztet, és futtasd a változtatást lefedő buildet/ellenőrzést. Ne módosíts licencet és ne olvass/commitolj `.env` fájlt.”
