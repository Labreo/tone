/**
 * The four voices Tone speaks in. There were six (sad, firm and worried too), but in a listening
 * test the six could not be told apart (1 of 12 named), so sad and firm became low and worried
 * became asking. See spikes/NOTES.md.
 */
export type Tone = 'neutral' | 'happy' | 'asking' | 'low';
export const TONES: Tone[] = ['neutral', 'happy', 'asking', 'low'];

/** SDK expression names, confidence 0 to 100. */
export type ExpressionName = 'angry' | 'contempt' | 'disgust' | 'fear' | 'happy' | 'neutral' | 'sad' | 'surprise';
export type ExpressionScores = Partial<Record<ExpressionName, number>>;

export type FaceStatus = 'ok' | 'no_face' | 'bad_light' | 'moving' | 'warming_up' | 'adjust';

/** Everything the engine consumes. t is milliseconds on one clock. */
export type SignalEvent =
  | { kind: 'expression'; t: number; scores: ExpressionScores }
  | { kind: 'breath'; t: number; value: number }
  | { kind: 'breathRate'; t: number; bpm: number; stable: boolean }
  | { kind: 'face'; t: number; status: FaceStatus; code?: number };
