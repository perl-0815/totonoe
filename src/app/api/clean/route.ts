import { cleanTranscript } from '@/lib/ai/clean';
import { createProvider } from '@/lib/ai/provider';
import { CleaningError, publicError } from '@/lib/ai/errors';
import { acquireRequest, checkOrigin } from '@/lib/ai/limits';
import { readRequestJson, validateCleanRequest } from '@/lib/ai/validation';
import type { CleanEvent } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;
const HEADERS = { 'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff' };

export async function POST(request: Request): Promise<Response> {
  let release: (() => void) | undefined;
  try {
    checkOrigin(request);
    release = acquireRequest();
    const bodySignal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    const input = validateCleanRequest(await readRequestJson(request, bodySignal));
    const provider = createProvider(input.credentials);
    const controller = new AbortController();
    const signal = AbortSignal.any([request.signal, controller.signal, AbortSignal.timeout(270_000)]);
    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(output) {
        function emit(event: CleanEvent) {
          if (!cancelled && !request.signal.aborted) output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
        void (async () => {
          try {
            await cleanTranscript(input, provider, signal, emit);
          } catch (error) {
            emit({ type: 'error', message: publicError(error) });
          } finally {
            release?.();
            if (!cancelled) output.close();
          }
        })();
      },
      cancel() {
        cancelled = true;
        controller.abort(new DOMException('Cancelled', 'AbortError'));
      },
    });
    return new Response(stream, { headers: { ...HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' } });
  } catch (error) {
    release?.();
    return Response.json({ type: 'error', message: publicError(error) }, {
      status: error instanceof CleaningError ? error.status : 400, headers: HEADERS,
    });
  }
}
