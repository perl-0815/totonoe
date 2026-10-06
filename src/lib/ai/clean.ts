import type { CleanEvent, CleanRequest } from '../types';
import { splitTranscript } from './chunk';
import type { CleaningProvider } from './provider';
import { buildSystemPrompt, buildUserMessage } from './prompt';

/** Bound parallel work, preserve source order, and publish no partial document as a completed result. */
export async function cleanTranscript(
  request: CleanRequest,
  provider: CleaningProvider,
  signal: AbortSignal,
  emit: (event: CleanEvent) => void,
): Promise<void> {
  const chunks = splitTranscript(request.text);
  const system = buildSystemPrompt(request.mode, request.options);
  const outputs = new Array<string>(chunks.length);
  const controller = new AbortController();
  const combined = AbortSignal.any([signal, controller.signal]);
  let next = 0;
  let completed = 0;
  emit({ type: 'progress', completed, total: chunks.length });
  async function worker() {
    while (next < chunks.length) {
      combined.throwIfAborted();
      const index = next++;
      outputs[index] = await provider.complete({ system, user: buildUserMessage(chunks[index], index, chunks.length), signal: combined });
      combined.throwIfAborted();
      completed += 1;
      emit({ type: 'progress', completed, total: chunks.length });
    }
  }
  const workers = Array.from({ length: Math.min(2, chunks.length) }, () => worker().catch((error: unknown) => {
    controller.abort(error);
    throw error;
  }));
  const settled = await Promise.allSettled(workers);
  const failure = settled.find((item) => item.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
  combined.throwIfAborted();
  // Chunks contain disjoint input ranges; no fuzzy deduplication that could erase intentional repetition.
  emit({ type: 'complete', text: outputs.join('\n\n'), chunks: chunks.length, provider: provider.name });
}
