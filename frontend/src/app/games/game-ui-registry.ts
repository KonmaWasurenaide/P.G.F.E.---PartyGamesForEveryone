import type { Type } from '@angular/core';
import { WhoWroteThisHostComponent } from './who-wrote-this/host.component';
import { WhoWroteThisPlayerComponent } from './who-wrote-this/player.component';

export interface GameUiPlugin {
  hostComponent: Type<unknown>;
  playerComponent: Type<unknown>;
}

const gameUiPlugins: ReadonlyMap<string, GameUiPlugin> = new Map([
  [
    'who-wrote-this',
    {
      hostComponent: WhoWroteThisHostComponent,
      playerComponent: WhoWroteThisPlayerComponent,
    },
  ],
]);

export function getGameUiPlugin(gameId: string): GameUiPlugin | undefined {
  return gameUiPlugins.get(gameId);
}
