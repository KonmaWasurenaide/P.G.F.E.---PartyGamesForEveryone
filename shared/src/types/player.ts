export interface Player {
  id: string;
  name: string;
  avatar: string;
  score: number;
  isConnected: boolean;
}

export type PlayerToken = string;
