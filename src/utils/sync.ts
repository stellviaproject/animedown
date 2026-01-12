function sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (signal) {
        return new Promise((resolve, reject) => {
            // Si la señal ya fue abortada, rechazar inmediatamente.
            if (signal?.aborted) {
                return reject(new DOMException('Aborted', 'AbortError'));
            }

            const onAbort = () => {
                clearTimeout(timeoutId);
                reject(new DOMException('Aborted', 'AbortError'));
            };

            const timeoutId = setTimeout(() => {
                // Si el tiempo se completa, remover el listener para limpiar.
                signal?.removeEventListener('abort', onAbort);
                resolve();
            }, ms);

            // Registrar el listener para el evento de aborto.
            signal?.addEventListener('abort', onAbort);
        });
    }
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitUntil(startTime: number, minDurationMs: number): Promise<void> {
    const elapsed = Date.now() - startTime;
    const remaining = minDurationMs - elapsed;

    if (remaining > 0) {
        await sleep(remaining);
    }
}

export { sleep, waitUntil }