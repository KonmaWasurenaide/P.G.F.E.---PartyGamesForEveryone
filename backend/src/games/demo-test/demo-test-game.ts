import type {
  GameResult,
  GameSettings,
  Player,
  SettingSchema,
} from '@partybox/shared/types';
import type { GameEngine } from '../base-game.js';

const settingsSchema: ReadonlyArray<SettingSchema> = [
  {
    id: 'rounds',
    type: 'number',
    label: 'Körök száma',
    min: 1,
    max: 10,
    step: 1,
    default: 3,
  },
  {
    id: 'showScoreboard',
    type: 'boolean',
    label: 'Játékoslista megjelenítése a TV-n',
    default: true,
  },
];

export class DemoTestGame implements GameEngine {
  readonly id = 'demo-test';
  readonly name = 'Demo / Teszt';
  readonly description = 'Próbáld ki a szobát, a játékosnézetet és az eredményhirdetést.';
  readonly minPlayers = 1;
  readonly maxPlayers = 12;
  readonly settingsSchema = settingsSchema;

  private players: Player[] = [];
  private rounds = 3;
  private showScoreboard = true;

  init(players: ReadonlyArray<Player>, settings: GameSettings): void {
    this.players = players.map((player) => ({ ...player, score: 0 }));
    this.rounds = Number(settings['rounds'] ?? 3);
    this.showScoreboard = Boolean(settings['showScoreboard'] ?? true);
  }

  handleAction(playerId: string, action: unknown): void {
    if (
      typeof action !== 'object' ||
      action === null ||
      !('type' in action) ||
      action.type !== 'ready'
    ) {
      throw new Error('Ismeretlen játékművelet.');
    }

    const player = this.players.find((item) => item.id === playerId);
    if (!player) {
      throw new Error('A játékos nem található.');
    }

    player.score = 100;
  }

  getHostState(): unknown {
    return {
      rounds: this.rounds,
      showScoreboard: this.showScoreboard,
      readyCount: this.players.filter((player) => player.score > 0).length,
      playerCount: this.players.length,
    };
  }

  getPlayerState(playerId: string): unknown {
    const player = this.players.find((item) => item.id === playerId);
    if (!player) {
      throw new Error('A játékos nem található.');
    }

    return {
      isReady: player.score > 0,
      rounds: this.rounds,
      message: 'Nyomd meg a gombot, amikor készen állsz!',
    };
  }

  getResults(): ReadonlyArray<GameResult> {
    return this.players
      .map((player) => ({ ...player }))
      .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name, 'hu'))
      .map((player, index) => ({
        playerId: player.id,
        playerName: player.name,
        score: player.score,
        rank: index + 1,
      }));
  }
}
