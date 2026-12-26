// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Words that promise a reward, and words that ask for something private.
//
// Which words count is decided in `rewardsAndAsks`, because the brand rule and
// the veterans' benefit rule need the same answer. It arrives on the context
// rather than being worked out again here.
//
// Each rule returns one hit that gets stronger with the number of words found.

import type { Hit } from "../signalRegistry";
import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";

/** One row quoting the first few words, worth `points` for each up to `cap`. */
const counted = (
  found: number,
  text: string,
  { points, cap }: { points: number; cap: number },
): Hit[] => [{ text, source: "message", scale: Math.min(found, cap / points) }];

const quote = (words: readonly string[], most: number): string =>
  `"${words.slice(0, most).join('", "')}"`;

const REWARD = { points: 12, cap: 40 };

export const REWARD_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "reward.words",
    reads: ["rewardsAndAsks"],
    channels: ["sms", "email"],
    weight: keywordWeight(REWARD.points),
    kind: "structural",
    evaluate: (ctx) => {
      const rewards = ctx.rewardsAndAsks?.rewards ?? [];
      if (rewards.length === 0) return [];
      return counted(
        rewards.length,
        `Talks about a prize or reward: ${quote(rewards, 2)}`,
        REWARD,
      );
    },
  },
];

const REQUEST = { points: 15, cap: 50 };

export const REQUEST_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "request.details",
    reads: ["rewardsAndAsks"],
    channels: ["sms", "email"],
    weight: keywordWeight(REQUEST.points),
    kind: "structural",
    evaluate: (ctx) => {
      const { asks = [], services = [] } = ctx.rewardsAndAsks ?? {};
      // A service name alongside a real ask still counts — "confirm your myGovID
      // and tax file number" is a stronger signal than the ask by itself,
      // because the pairing is the whole scam shape. It just cannot score on its
      // own, so it adds to the weight and not to what gates the row.
      if (asks.length === 0) return [];
      const found = [...asks, ...services];
      return counted(
        found.length,
        `Asks for private details: ${quote(found, 2)}`,
        REQUEST,
      );
    },
  },
];

const FREE_TEXT = { points: 8, cap: 60 };

/**
 * Free text's own count over the three lists together.
 *
 * Text pasted without saying what it is gets none of the judgements above, and
 * each word counts for less. It is matched with the shared matcher (#233): plain
 * substrings found "pin" in "spins" and "ato" in "atomic", and with one count
 * over every list those stacked, to 40/suspicious on four words nobody wrote.
 */
export const FREE_TEXT_WORDS_SIGNALS: readonly KeywordSignalDef[] = [
  {
    id: "freetext.words",
    reads: ["body", "matches"],
    channels: ["custom"],
    weight: keywordWeight(FREE_TEXT.points),
    kind: "structural",
    evaluate: (ctx) => {
      const { urgencyWords, rewardWords, requestWords } = ctx.pack;
      const found = [...urgencyWords, ...rewardWords, ...requestWords].filter((w) =>
        ctx.matches?.(ctx.body, w),
      );
      if (found.length === 0) return [];
      return counted(
        found.length,
        `Uses words that are common in scams: ${quote(found, 4)}`,
        FREE_TEXT,
      );
    },
  },
];
