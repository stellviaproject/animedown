import { sleep } from "./sync";
import { saveChunk, getChunks, getStoredSize, clearStoredChunks } from './temp_storage';

type ProgressCallback = (bytesReceived: number, size: number, speed: number) => void;

class UtilDownloader {
    private controller: AbortController;

    async download(
        itemId: string, // Use the unique itemId to manage temp storage
        url: string,
        filename: string,
        onProgress: ProgressCallback,
        referer?: string
    ): Promise<number> {
        this.controller = new AbortController();
        let retries = 0;
        const maxRetries = 100;

        // Determine starting byte from already stored data
        const bytesReceived = await getStoredSize(itemId);
        var err: Error
        let response: Response
        try {
            response = await this.fetch(url, referer, bytesReceived);
        } catch (error) {
            err = error
        }
        while (err && retries < maxRetries) {
            try {
                response = await this.fetch(url, referer, bytesReceived);
                err = undefined
            } catch (error) {
                if (this.controller.signal.aborted) {
                    // On abort, we don't clear chunks, just throw
                    throw new DOMException('Aborted', 'AbortError');
                }
                retries++
                err = error
                await sleep(retries * 1000);
                if (err.name === 'AbortError') throw err;
            }
        }
        if (err) {
            throw err
        }
        const contentLength = response.headers.get('Content-Length');
        const totalSize = bytesReceived + (contentLength ? parseInt(contentLength, 10) : 0);

        let reader = response.body.getReader();
        let received = bytesReceived;

        let lastTime = Date.now();
        let lastReceived = received;
        let speed = 0;
        retries = 0

        while (true) {
            try {
                const { done, value } = await reader.read();
                if (done) break;

                await saveChunk(itemId, value); // Save each chunk to IndexedDB
                received += value.length;
                retries = 0; // Reset retries on successful read

                const now = Date.now();
                const timeDiff = now - lastTime;

                if (timeDiff > 500) {
                    const bytesDiff = received - lastReceived;
                    speed = bytesDiff / (timeDiff / 1000);
                    lastTime = now;
                    lastReceived = received;
                }

                onProgress(received, totalSize, speed);
            } catch (error) {
                if (this.controller.signal.aborted) {
                    // On abort, we don't clear chunks, just throw
                    throw new DOMException('Aborted', 'AbortError');
                }

                retries++;
                if (retries > maxRetries) {
                    // After max retries, clear the temp data as it might be corrupted
                    await clearStoredChunks(itemId);
                    throw new Error(`Download failed after ${maxRetries} retries.`);
                }

                await sleep(retries * 1000);

                try {
                    // The 'received' count is now the size of stored data
                    const currentBytes = await getStoredSize(itemId);
                    response = await this.fetch(url, referer, currentBytes);
                    reader = response.body.getReader();
                    lastTime = Date.now();
                } catch (fetchError) {
                    if (fetchError.name === 'AbortError') throw fetchError;
                }
            }
        }

        // Download complete, assemble the blob from IndexedDB
        const allChunks = await getChunks(itemId);
        const blob = new Blob(allChunks as BlobPart[], { type: 'application/octet-stream' });
        const blobUrl = URL.createObjectURL(blob);

        try {
            const downloadId = await browser.downloads.download({
                url: blobUrl,
                filename: filename,
                conflictAction: 'overwrite',
            });
            // On successful final download, clear the temp storage
            await clearStoredChunks(itemId);
            return downloadId;
        } finally {
            URL.revokeObjectURL(blobUrl);
        }
    }

    async fetch(url: string, referer: string, bytesReceived: number): Promise<Response> {
        const headers = new Headers();
        if (referer) {
            headers.append('Referer', referer);
        }

        if (bytesReceived > 0) {
            headers.append('Range', `bytes=${bytesReceived}-`);
        }

        const response = await fetch(url, {
            headers,
            signal: this.controller.signal,
        });
        if (!response) {
            throw new Error(`HTTP error!`);
        }

        if (!response.ok && !(response.status === 206 && bytesReceived > 0)) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        return response;
    }

    cancel() {
        if (this.controller) {
            this.controller.abort();
        }
    }
}

export { UtilDownloader };