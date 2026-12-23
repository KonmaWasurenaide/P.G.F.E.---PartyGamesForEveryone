# PartyBox fejlesztési útmutató

## Monorepo

- `shared/`: a backend és frontend közös TypeScript-típusai és socket-eseményei.
- `backend/`: Node.js/Express/Socket.IO szerver, a játékmotorok a `src/games/` alatt, a regisztráció a `src/core/game-registry.ts` fájlban történik.
- `frontend/`: Angular alkalmazás. Az oldalak a `src/app/pages/`, az adott játék host- és játékosnézetei a `src/app/games/` alatt találhatók. A játékfelületek regisztrációja a `game-ui-registry.ts` fájlban van.
- A gyökér `package.json` npm workspaces segítségével kezeli a három csomagot; a `shared` csomagot a backend és a frontend is használja.

## Új játék hozzáadása

1. Készíts egy `GameEngine`-t megvalósító játékosztályt a `backend/src/games/<játék-azonosító>/` alatt. Add meg a játék metaadatait és `settingsSchema`-ját, valamint az inicializálást, akciókezelést, állapotlekérdezéseket, eredményeket és erőforrás-felszabadítást.
2. Regisztráld a játék konstruktorát a `GameRegistry`-ben (`backend/src/core/game-registry.ts`).
3. Készíts standalone Angular host- és játékoskomponenst a `frontend/src/app/games/<játék-azonosító>/` alatt; a szerveroldali adatot a `SocketService`-en keresztül kapják.
4. Add hozzá a komponenseket a `frontend/src/app/games/game-ui-registry.ts` regiszterhez, ugyanazzal a játékazonosítóval.
5. Építsd le és próbáld végig a host-, játékos- és eredménynézetet. Új játéknál a Core szobakezelését és socket-protokollját ne módosítsd: a plugin a meglévő `GameEngine` szerződésen és regisztereken keresztül csatlakozik.

## Állapotvédelem és felület

- A `getHostState()` csak a házigazdának szánt adatokat adja vissza; a `getPlayerState(playerId)` kizárólag az adott játékos számára látható adatokat adja vissza. Titkos vagy más játékoshoz tartozó adat ne kerüljön a játékosállapotba, illetve a közös szobaállapotba.
- A szerver külön küldi a `game:host-state` és a `game:player-state` eseményt; a játékfelületek csak a saját nézetükhöz tartozó állapotot használják.
- A felhasználóknak látható szöveg magyar legyen, beleértve a játék leírását, beállításait, hibaüzeneteit és a host-/játékosfelületet. A UI legyen távolról, TV-n is jól olvasható.
