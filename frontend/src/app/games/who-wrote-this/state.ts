export interface PlayerOption {
  id: string;
  name: string;
  avatar: string;
}

export interface WritingPlayer extends PlayerOption {
  isReady: boolean;
}

export interface AnonymousAnswer {
  id: string;
  text: string;
}

export interface RevealedVote {
  playerId: string;
  guessedPlayerId: string;
  playerName: string;
  playerAvatar: string;
  guessedPlayerName: string;
  isCorrect: boolean;
  pointsEarned: number;
}

export interface RevealedAnswer extends AnonymousAnswer {
  authorPlayerId: string;
  playerName: string;
  playerAvatar: string;
  votes: ReadonlyArray<RevealedVote>;
  correctGuessers: ReadonlyArray<string>;
  authorBonus: number;
}

export interface Standing {
  playerId: string;
  playerName: string;
  avatar: string;
  score: number;
  roundScore: number;
  rank: number;
}

interface GameStateBase {
  roundNumber: number;
  totalRounds: number;
  remainingMs: number;
  totalDurationMs: number;
}

interface HostStateBase extends GameStateBase {
  question: string;
}

export type WhoWroteThisHostState =
  | (HostStateBase & {
      phase: 'WRITING';
      submittedCount: number;
      playerCount: number;
      players: ReadonlyArray<WritingPlayer>;
    })
  | (HostStateBase & {
      phase: 'GUESSING_SINGLE';
      answer: AnonymousAnswer;
      currentAnswerIndex: number;
      totalAnswers: number;
      submittedGuessCount: number;
      totalGuessCount: number;
    })
  | (HostStateBase & {
      phase: 'REVEAL_SINGLE';
      answer: RevealedAnswer;
      currentAnswerIndex: number;
      totalAnswers: number;
      playerScore: number;
    })
  | (HostStateBase & {
      phase: 'ROUND_SUMMARY';
      summaryMessage?: string;
      standings: ReadonlyArray<Standing>;
      canStartNextRound: boolean;
    });

export type WhoWroteThisPlayerState =
  | (GameStateBase & {
      phase: 'WRITING';
      draft: string;
      isReady: boolean;
      isVip: boolean;
    })
  | (GameStateBase & {
      phase: 'GUESSING_SINGLE';
      currentAnswer: AnonymousAnswer;
      isOwnAnswer: boolean;
      playerOptions: ReadonlyArray<PlayerOption>;
      hasGuessed: boolean;
      guessedPlayerId?: string;
      submittedGuessCount: number;
      totalGuessCount: number;
      isVip: boolean;
    })
  | (GameStateBase & {
      phase: 'REVEAL_SINGLE';
      answer: RevealedAnswer;
      currentAnswerIndex: number;
      totalAnswers: number;
      playerScore: number;
      playerPointsEarned: number;
      isVip: boolean;
    })
  | (GameStateBase & {
      phase: 'ROUND_SUMMARY';
      summaryMessage?: string;
      standings: ReadonlyArray<Standing>;
      playerStanding?: Standing;
      canStartNextRound: boolean;
      isVip: boolean;
    });

export function parseHostState(value: unknown): WhoWroteThisHostState | null {
  if (!isRecord(value) || !hasHostBase(value)) {
    return null;
  }
  const base: HostStateBase = {
    roundNumber: value['roundNumber'],
    totalRounds: value['totalRounds'],
    question: value['question'],
    remainingMs: value['remainingMs'],
    totalDurationMs: value['totalDurationMs'],
  };

  if (
    value['phase'] === 'WRITING' &&
    isNumber(value['submittedCount']) &&
    isNumber(value['playerCount'])
  ) {
    const players = parseWritingPlayers(value['players']);
    return players
      ? {
          ...base,
          phase: 'WRITING',
          submittedCount: value['submittedCount'],
          playerCount: value['playerCount'],
          players,
        }
      : null;
  }
  if (
    value['phase'] === 'GUESSING_SINGLE' &&
    isNumber(value['currentAnswerIndex']) &&
    isNumber(value['totalAnswers']) &&
    isNumber(value['submittedGuessCount']) &&
    isNumber(value['totalGuessCount'])
  ) {
    const answer = parseAnonymousAnswer(value['answer']);
    return answer
      ? {
          ...base,
          phase: 'GUESSING_SINGLE',
          answer,
          currentAnswerIndex: value['currentAnswerIndex'],
          totalAnswers: value['totalAnswers'],
          submittedGuessCount: value['submittedGuessCount'],
          totalGuessCount: value['totalGuessCount'],
        }
      : null;
  }
  if (
    value['phase'] === 'REVEAL_SINGLE' &&
    isNumber(value['currentAnswerIndex']) &&
    isNumber(value['totalAnswers']) &&
    isNumber(value['playerScore'])
  ) {
    const answer = parseRevealedAnswer(value['answer']);
    return answer
      ? {
          ...base,
          phase: 'REVEAL_SINGLE',
          answer,
          currentAnswerIndex: value['currentAnswerIndex'],
          totalAnswers: value['totalAnswers'],
          playerScore: value['playerScore'],
        }
      : null;
  }
  if (
    value['phase'] === 'ROUND_SUMMARY' &&
    typeof value['canStartNextRound'] === 'boolean' &&
    isOptionalString(value['summaryMessage'])
  ) {
    const standings = parseStandings(value['standings']);
    return standings
      ? {
          ...base,
          phase: 'ROUND_SUMMARY',
          summaryMessage: optionalString(value['summaryMessage']),
          standings,
          canStartNextRound: value['canStartNextRound'],
        }
      : null;
  }
  return null;
}

export function parsePlayerState(value: unknown): WhoWroteThisPlayerState | null {
  if (!isRecord(value) || !hasGameStateBase(value) || typeof value['isVip'] !== 'boolean') {
    return null;
  }
  const base: GameStateBase = {
    roundNumber: value['roundNumber'],
    totalRounds: value['totalRounds'],
    remainingMs: value['remainingMs'],
    totalDurationMs: value['totalDurationMs'],
  };

  if (
    value['phase'] === 'WRITING' &&
    typeof value['draft'] === 'string' &&
    typeof value['isReady'] === 'boolean'
  ) {
    return {
      ...base,
      phase: 'WRITING',
      draft: value['draft'],
      isReady: value['isReady'],
      isVip: value['isVip'],
    };
  }
  if (
    value['phase'] === 'GUESSING_SINGLE' &&
    typeof value['isOwnAnswer'] === 'boolean' &&
    typeof value['hasGuessed'] === 'boolean' &&
    isNumber(value['submittedGuessCount']) &&
    isNumber(value['totalGuessCount']) &&
    (value['guessedPlayerId'] === undefined || typeof value['guessedPlayerId'] === 'string')
  ) {
    const currentAnswer = parseAnonymousAnswer(value['currentAnswer']);
    const playerOptions = parsePlayerOptions(value['playerOptions']);
    return currentAnswer && playerOptions
      ? {
          ...base,
          phase: 'GUESSING_SINGLE',
          currentAnswer,
          isOwnAnswer: value['isOwnAnswer'],
          playerOptions,
          hasGuessed: value['hasGuessed'],
          guessedPlayerId: optionalString(value['guessedPlayerId']),
          submittedGuessCount: value['submittedGuessCount'],
          totalGuessCount: value['totalGuessCount'],
          isVip: value['isVip'],
        }
      : null;
  }
  if (
    value['phase'] === 'REVEAL_SINGLE' &&
    isNumber(value['currentAnswerIndex']) &&
    isNumber(value['totalAnswers']) &&
    isNumber(value['playerScore']) &&
    isNumber(value['playerPointsEarned'])
  ) {
    const answer = parseRevealedAnswer(value['answer']);
    return answer
      ? {
          ...base,
          phase: 'REVEAL_SINGLE',
          answer,
          currentAnswerIndex: value['currentAnswerIndex'],
          totalAnswers: value['totalAnswers'],
          playerScore: value['playerScore'],
          playerPointsEarned: value['playerPointsEarned'],
          isVip: value['isVip'],
        }
      : null;
  }
  if (
    value['phase'] === 'ROUND_SUMMARY' &&
    typeof value['canStartNextRound'] === 'boolean' &&
    isOptionalString(value['summaryMessage'])
  ) {
    const standings = parseStandings(value['standings']);
    const playerStanding =
      value['playerStanding'] === undefined ? undefined : parseStanding(value['playerStanding']);
    return standings && (value['playerStanding'] === undefined || playerStanding)
      ? {
          ...base,
          phase: 'ROUND_SUMMARY',
          summaryMessage: optionalString(value['summaryMessage']),
          standings,
          playerStanding: playerStanding ?? undefined,
          canStartNextRound: value['canStartNextRound'],
          isVip: value['isVip'],
        }
      : null;
  }
  return null;
}

function parseAnonymousAnswer(value: unknown): AnonymousAnswer | null {
  return isRecord(value) && typeof value['id'] === 'string' && typeof value['text'] === 'string'
    ? { id: value['id'], text: value['text'] }
    : null;
}

function parseRevealedAnswer(value: unknown): RevealedAnswer | null {
  if (
    !isRecord(value) ||
    typeof value['authorPlayerId'] !== 'string' ||
    typeof value['playerName'] !== 'string' ||
    typeof value['playerAvatar'] !== 'string' ||
    !Array.isArray(value['votes']) ||
    !Array.isArray(value['correctGuessers']) ||
    !value['correctGuessers'].every((name) => typeof name === 'string') ||
    !isNumber(value['authorBonus'])
  ) {
    return null;
  }
  const answer = parseAnonymousAnswer(value);
  const votes = value['votes'].map(parseVote);
  const validVotes = votes.filter(isRevealedVote);
  return answer && validVotes.length === votes.length
    ? {
        ...answer,
        authorPlayerId: value['authorPlayerId'],
        playerName: value['playerName'],
        playerAvatar: value['playerAvatar'],
        votes: validVotes,
        correctGuessers: value['correctGuessers'],
        authorBonus: value['authorBonus'],
      }
    : null;
}

function parseVote(value: unknown): RevealedVote | null {
  return isRecord(value) &&
    typeof value['playerId'] === 'string' &&
    typeof value['guessedPlayerId'] === 'string' &&
    typeof value['playerName'] === 'string' &&
    typeof value['playerAvatar'] === 'string' &&
    typeof value['guessedPlayerName'] === 'string' &&
    typeof value['isCorrect'] === 'boolean' &&
    isNumber(value['pointsEarned'])
    ? {
        playerId: value['playerId'],
        guessedPlayerId: value['guessedPlayerId'],
        playerName: value['playerName'],
        playerAvatar: value['playerAvatar'],
        guessedPlayerName: value['guessedPlayerName'],
        isCorrect: value['isCorrect'],
        pointsEarned: value['pointsEarned'],
      }
    : null;
}

function parseWritingPlayers(value: unknown): ReadonlyArray<WritingPlayer> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const players = value.map((item) => {
    const player = parsePlayerOption(item);
    return player && isRecord(item) && typeof item['isReady'] === 'boolean'
      ? { ...player, isReady: item['isReady'] }
      : null;
  });
  const validPlayers = players.filter(isWritingPlayer);
  return validPlayers.length === players.length ? validPlayers : null;
}

function parsePlayerOptions(value: unknown): ReadonlyArray<PlayerOption> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const players = value.map(parsePlayerOption);
  const validPlayers = players.filter(isPlayerOption);
  return validPlayers.length === players.length ? validPlayers : null;
}

function parsePlayerOption(value: unknown): PlayerOption | null {
  return isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['name'] === 'string' &&
    typeof value['avatar'] === 'string'
    ? { id: value['id'], name: value['name'], avatar: value['avatar'] }
    : null;
}

function parseStandings(value: unknown): ReadonlyArray<Standing> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const standings = value.map(parseStanding);
  const validStandings = standings.filter(isStanding);
  return validStandings.length === standings.length ? validStandings : null;
}

function parseStanding(value: unknown): Standing | null {
  return isRecord(value) &&
    typeof value['playerId'] === 'string' &&
    typeof value['playerName'] === 'string' &&
    typeof value['avatar'] === 'string' &&
    isNumber(value['score']) &&
    isNumber(value['roundScore']) &&
    isNumber(value['rank'])
    ? {
        playerId: value['playerId'],
        playerName: value['playerName'],
        avatar: value['avatar'],
        score: value['score'],
        roundScore: value['roundScore'],
        rank: value['rank'],
      }
    : null;
}

function hasHostBase(
  value: Record<string, unknown>,
): value is Record<string, unknown> & GameStateBase & { question: string } {
  return hasGameStateBase(value) && typeof value['question'] === 'string';
}

function hasGameStateBase(value: Record<string, unknown>): value is Record<string, unknown> & {
  roundNumber: number;
  totalRounds: number;
  remainingMs: number;
  totalDurationMs: number;
} {
  return (
    isNumber(value['roundNumber']) &&
    isNumber(value['totalRounds']) &&
    isNumber(value['remainingMs']) &&
    isNumber(value['totalDurationMs'])
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isPlayerOption(value: PlayerOption | null): value is PlayerOption {
  return value !== null;
}

function isWritingPlayer(value: WritingPlayer | null): value is WritingPlayer {
  return value !== null;
}

function isRevealedVote(value: RevealedVote | null): value is RevealedVote {
  return value !== null;
}

function isStanding(value: Standing | null): value is Standing {
  return value !== null;
}
