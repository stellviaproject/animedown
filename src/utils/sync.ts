function sleep(ms: number): Promise<void> {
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