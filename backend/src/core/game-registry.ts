import type { GamePluginMetadata, GameSettings, SettingSchema } from '@partybox/shared/types';
import { WhoWroteThisGame } from '../games/who-wrote-this/who-wrote-this-game.js';
import type { GameEngine } from '../games/base-game.js';

export class GameRegistry {
  private readonly constructors = new Map<string, () => GameEngine>();

  constructor() {
    this.register(() => new WhoWroteThisGame());
  }

  register(createGame: () => GameEngine): void {
    const game = createGame();
    if (this.constructors.has(game.id)) {
      throw new Error(`Már regisztrált játékazonosító: ${game.id}`);
    }
    this.constructors.set(game.id, createGame);
  }

  listGames(): ReadonlyArray<GamePluginMetadata> {
    return [...this.constructors.values()].map((createGame) => this.toMetadata(createGame()));
  }

  createGame(id: string): GameEngine {
    const create = this.constructors.get(id);
    if (!create) {
      throw new Error('A kiválasztott játék nem található.');
    }
    return create();
  }

  normalizeSettings(id: string, settings: GameSettings): GameSettings {
    const game = this.createGame(id);
    if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) {
      throw new Error('A játékbeállítások formátuma érvénytelen.');
    }
    const normalized: Record<string, string | number | boolean> = {};
    const schemaById = new Map(game.settingsSchema.map((setting) => [setting.id, setting]));

    for (const key of Object.keys(settings)) {
      if (!schemaById.has(key)) {
        throw new Error(`Ismeretlen játékbeállítás: ${key}`);
      }
    }

    for (const setting of game.settingsSchema) {
      const value = Object.hasOwn(settings, setting.id)
        ? settings[setting.id]
        : setting.default;
      if (value === undefined) {
        if (setting.required) {
          throw new Error(`A(z) „${setting.label}” beállítás kötelező.`);
        }
        continue;
      }
      this.validateSettingValue(setting, value);
      normalized[setting.id] = value;
    }

    return normalized;
  }

  private validateSettingValue(
    setting: SettingSchema,
    value: string | number | boolean,
  ): void {
    if (setting.type === 'number') {
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        (setting.min !== undefined && value < setting.min) ||
        (setting.max !== undefined && value > setting.max) ||
        (setting.step !== undefined &&
          (value - (setting.min ?? 0)) % setting.step !== 0)
      ) {
        throw new Error(`Érvénytelen érték: ${setting.label}.`);
      }
      return;
    }

    if (setting.type === 'boolean' && typeof value !== 'boolean') {
      throw new Error(`Érvénytelen érték: ${setting.label}.`);
    }

    if (
      setting.type === 'select' &&
      (typeof value !== 'string' || !setting.options.some((option) => option.value === value))
    ) {
      throw new Error(`Érvénytelen érték: ${setting.label}.`);
    }
  }

  private toMetadata(game: GameEngine): GamePluginMetadata {
    return {
      id: game.id,
      name: game.name,
      description: game.description,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      settingsSchema: game.settingsSchema,
    };
  }
}
