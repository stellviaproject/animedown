import { sleep } from "./sync";
// Importar las funciones nuevas y renombradas de temp_storage
import { getChunks, getStoredSize, clearStoredChunks, saveChunk, getLastChunkIndex } from "./temp_storage";

type ProgressCallback = (bytesReceived: number, size: number, speed: number) => void;

class UtilDownloader {
    private controller: AbortController;
    private refreshing: boolean; //triggers refresh error to force refresh

    constructor(
        private readonly itemId: string, // Use the unique itemId to manage temp storage
        private url: string,
        private filename: string,
        private onProgress: ProgressCallback,
        private referer?: string,
        private autorefresh?: (retries: number) => Promise<boolean>,
    ) {}

    update(url: string, referer?: string) {
        this.url = url;
        this.referer = referer;
        this.refreshing = false;
    }

    async download(): Promise<number> {
        this.controller = new AbortController();
        let retries = 0;
        const maxRetries = 1000;

        // getStoredSize ahora es muy rápido.
        const bytesReceived = await getStoredSize(this.itemId);

        var err: Error;
        let response: Response;
        try {
            response = await this.fetch(this.url, this.referer, bytesReceived);
        } catch (error) {
            err = error;
        }
        while (err && retries < maxRetries) {
            try {
                if (this.refreshing) {
                    await sleep(1000, this.controller.signal);
                } else {
                    response = await this.fetch(this.url, this.referer, bytesReceived);
                    err = undefined;
                }
            } catch (error) {
                if (this.controller.signal.aborted) {
                    throw new DOMException("Aborted", "AbortError");
                }
                err = error;
                if (err.name === "AbortError") throw err;
                this.refreshing = await this.autorefresh(retries);
                if (!this.refreshing) {
                    retries++;
                }
                await sleep(100, this.controller.signal);
            }
        }
        if (err) {
            throw err;
        }
        const contentLength = response.headers.get("Content-Length");
        const totalSize = bytesReceived + (contentLength ? parseInt(contentLength, 10) : 0);

        let reader = response.body.getReader();
        let received = bytesReceived;

        // Determinar el índice de fragmento inicial para reanudaciones.
        let chunkIndex = 0;
        if (bytesReceived > 0) {
            const lastIndex = await getLastChunkIndex(this.itemId);
            chunkIndex = lastIndex + 1;
        }

        let lastTime = Date.now();
        let lastReceived = received;
        let speed = 0;
        retries = 0;

        while (true) {
            try {
                if (this.refreshing) {
                    await sleep(1000, this.controller.signal);
                } else {
                    const { done, value } = await reader.read();
                    if (done) {
                        break;
                    }
                    // Guardar cada fragmento individualmente. Ya no se necesita un buffer.
                    await saveChunk(this.itemId, chunkIndex, value);
                    chunkIndex++;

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

                    this.onProgress(received, totalSize, speed);
                }
            } catch (error) {
                if (this.controller.signal.aborted) {
                    throw new DOMException("Aborted", "AbortError");
                }
                this.refreshing = await this.autorefresh(retries);
                if (!this.refreshing) {
                    retries++;
                }
                if (retries > maxRetries) {
                    await clearStoredChunks(this.itemId);
                    throw new Error(`Download failed after ${maxRetries} retries.`);
                }
                await sleep(100, this.controller.signal);
                try {
                    const currentBytes = await getStoredSize(this.itemId);
                    response = await this.fetch(this.url, this.referer, currentBytes);
                    reader = response.body.getReader();
                    lastTime = Date.now();
                } catch (fetchError) {
                    if (fetchError.name === "AbortError") throw fetchError;
                }
            }
        }

        const allChunks = await getChunks(this.itemId);
        if (allChunks.length === 0 && totalSize > 0) {
            throw new Error("Error final: No se encontraron fragmentos para ensamblar el archivo, pero se esperaba un tamaño mayor que cero.");
        }

        const blob = new Blob(allChunks as BlobPart[], {
            type: "application/octet-stream",
        });
        const blobUrl = URL.createObjectURL(blob);

        // Iniciar la descarga y obtener el ID
        const downloadId = await browser.downloads.download({
            url: blobUrl,
            filename: sanitizeFileName(this.filename),
            conflictAction: "overwrite",
        });

        // Crear un listener que limpiará los recursos cuando la descarga termine.
        const onDownloadChanged = (delta: any) => {
            if (delta.id === downloadId && delta.state) {
                if (delta.state.current === "complete" || delta.state.current === "interrupted") {
                    // Eliminar este listener para no dejar basura.
                    browser.downloads.onChanged.removeListener(onDownloadChanged);
                    // Ahora es seguro limpiar los datos temporales y la URL del blob.
                    clearStoredChunks(this.itemId);
                    URL.revokeObjectURL(blobUrl);
                }
            }
        };

        // Registrar el listener para futuros cambios en el estado de la descarga.
        browser.downloads.onChanged.addListener(onDownloadChanged);

        // Retornar el ID de la descarga inmediatamente.
        return downloadId;
    }

    async fetch(url: string, referer: string, bytesReceived: number): Promise<Response> {
        const headers = new Headers();
        headers.append("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
        headers.append("Priority", "u=0, i");
        headers.append("Sec-Fetch-Dest", "document");
        headers.append("Sec-Fetch-Mode", "navigate");
        headers.append("Sec-Fetch-Site", "none");
        headers.append("Sec-Fetch-User", "?1");
        headers.append("Upgrade-Insecure-Requests", "1");
        //if (referer) {
        //headers.append("Referer", referer);
        //}

        if (bytesReceived > 0) {
            headers.append("Range", `bytes=${bytesReceived}-`);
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
    async clear() {
        await clearStoredChunks(this.itemId);
    }
}

function sanitizeFileName(fullPath: string): string {
    const pathParts = fullPath.split("/");
    const filenameWithExtension = pathParts.pop() || ""; // Get the last part (filename with extension)
    const directoryPath = pathParts.join("/"); // Reconstruct the directory path

    const lastDotIndex = filenameWithExtension.lastIndexOf(".");
    let filename = filenameWithExtension;
    let extension = "";

    if (lastDotIndex !== -1) {
        filename = filenameWithExtension.substring(0, lastDotIndex);
        extension = filenameWithExtension.substring(lastDotIndex); // Includes the dot
    }

    // Sanitize only the filename part
    let sanitizedFilename = filename.replace(/[?%*:|"<>. -\x1F\x7F]/g, "_");

    // Replace multiple spaces with a single space
    sanitizedFilename = sanitizedFilename.replace(/\s+/g, " ");

    // Trim leading/trailing spaces
    sanitizedFilename = sanitizedFilename.trim();

    // Reconstruct the full path
    let result = sanitizedFilename + extension;
    if (directoryPath) {
        result = directoryPath + "/" + result;
    }

    return result;
}

export { UtilDownloader, sanitizeFileName };
