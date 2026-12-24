export interface Player {
  id: string;
  name: string;
  avatar: string;
  score: number;
  isConnected: boolean;
  isVip: boolean;
}

export type PlayerToken = string;
