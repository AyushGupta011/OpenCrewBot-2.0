export interface TranscriptLoadState<T> {
  transcripts: Record<string, T[]>;
  transcriptErrors: Record<string, string>;
}

export type TranscriptLoadResult<T> = { messages: T[] } | { error: string };

export function applyTranscriptLoad<T>(state: TranscriptLoadState<T>, id: string, result: TranscriptLoadResult<T>): TranscriptLoadState<T> {
  if ("error" in result) {
    return { ...state, transcriptErrors: { ...state.transcriptErrors, [id]: result.error } };
  }
  const transcriptErrors = { ...state.transcriptErrors };
  delete transcriptErrors[id];
  return { transcripts: { ...state.transcripts, [id]: result.messages }, transcriptErrors };
}
