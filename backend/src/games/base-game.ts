import type {
  GamePluginMetadata,
  GameResult,
  GameSettings,
  Player,
} from '@partybox/shared/types';

export interface GameEngine extends GamePluginMetadata {
  init(
    players: ReadonlyArray<Player>,
    settings: GameSettings,
    hooks: GameEngineHooks,
  ): void;
  handleAction(playerId: string, action: unknown): void;
  getHostState(): unknown;
  getPlayerState(playerId: string): unknown;
  getResults(): ReadonlyArray<GameResult>;
  handleControlCommand?(command: 'NEXT' | 'NEXT_ROUND'): void;
  dispose(): void;
}

export interface GameEngineHooks {
  onStateChanged(): void;
  onGameEnded(): void;
}
