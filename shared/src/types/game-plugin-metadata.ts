import type { SettingSchema } from './setting-schema.js';

export interface GamePluginMetadata {
  id: string;
  name: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  settingsSchema: ReadonlyArray<SettingSchema>;
}
