export interface AnonymousAnswer {
  id: string;
  text: string;
}

export interface RevealedAnswer extends AnonymousAnswer {
  playerName: string;
  correctGuessers: ReadonlyArray<string>;
}

interface GameStateBase {
  roundNumber: number;
  totalRounds: number;
  question: string;
  remainingMs: number;
  totalDurationMs: number;
}

export type WhoWroteThisHostState =
  | (GameStateBase & {
      phase: 'answering';
      submittedCount: number;
      playerCount: number;
    })
  | (GameStateBase & {
      phase: 'guessing';
      answers: ReadonlyArray<AnonymousAnswer>;
      submittedGuessCount: number;
      totalGuessCount: number;
    })
  | (GameStateBase & {
      phase: 'revealing';
      answers: ReadonlyArray<RevealedAnswer>;
    });

export interface PlayerOption {
  id: string;
  name: string;
  avatar: string;
}

export type WhoWroteThisPlayerState =
  | (GameStateBase & {
      phase: 'answering';
      hasSubmitted: boolean;
    })
  | (GameStateBase & {
      phase: 'guessing';
      answers: ReadonlyArray<AnonymousAnswer & { guessedPlayerId?: string }>;
      playerOptions: ReadonlyArray<PlayerOption>;
      submittedGuessCount: number;
      totalGuessCount: number;
    })
  | (GameStateBase & {
      phase: 'revealing';
      answers: ReadonlyArray<RevealedAnswer>;
      playerScore: number;
    });
