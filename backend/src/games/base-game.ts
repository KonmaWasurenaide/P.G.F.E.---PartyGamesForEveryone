import type {
  GamePluginMetadata,
  GameResult,
  GameSettings,
  Player,
} from '@partybox/shared/types';

export interface GameEngine extends GamePluginMetadata {
  init(players: ReadonlyArray<Player>, settings: GameSettings): void;
  handleAction(playerId: string, action: unknown): void;
  getHostState(): unknown;
  getPlayerState(playerId: string): unknown;
  getResults(): ReadonlyArray<GameResult>;
}
