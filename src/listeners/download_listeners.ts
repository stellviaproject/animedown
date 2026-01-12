import { getConfig } from "../models/configuration";
import { CompletedDownload, DownloadQueueItem, getCompletedDownloads, getDownloadQueue, saveCompletedDownloads, saveDownloadQueue } from "../models/download";
import { CloudSource, EpisodeSource } from "../models/source";
import { handleScrappeAndDownload, scrapeAndDownload } from "./scrape_listeners"; // Importar la función para iniciar el scrapeo
import { UtilDownloader } from "../utils/download";
import { clearStoredChunks } from "../utils/temp_storage";
import { Message } from "../utils/interfaces";
import { AsyncLock } from "../utils/lock";

// --- 1. MESSAGE TYPES ---
const AddToDownloadQueueMessage = "AddToDownloadQueueMessage";
const DownloadQueueUpdateMessage = "DownloadQueueUpdateMessage";
const ResumeDownloadMessage = "ResumeDownloadMessage";
const PauseDownloadMessage = "PauseDownloadMessage";
const CancelDownloadMessage = "CancelDownloadMessage";
const StartDownloadsMessage = "StartDownloadsMessage";
const RefreshDownloadMessage = "RefreshDownloadMessage"; // Nuevo tipo de mensaje
const PauseAllDownloadsMessage = "PauseAllDownloadsMessage";
const ResumeAllDownloadsMessage = "ResumeAllDownloadsMessage";
const RefreshAllDownloadsMessage = "RefreshAllDownloadsMessage";
const CancelAllDownloadsMessage = "CancelAllDownloadsMessage";
// --- 2. STATE MANAGEMENT ---
const activeDownloaders: Map<string, UtilDownloader> = new Map();
const pausingItems: Set<string> = new Set();
const queueLock = new AsyncLock();
// --- 3. MESSAGE & DIRECT-CALL HANDLERS ---

const downloadListener = async (message: Message<any>) => {
    if (message.type === AddToDownloadQueueMessage && message.value) {
        return addUrlToDownloadQueue(message.value.url, message.value.filename, message.value.referer, message.value.scrapeSource);
    }
    if (message.type === ResumeDownloadMessage && message.value) {
        return handleResumeDownload(message.value);
    }
    if (message.type === PauseDownloadMessage && message.value) {
        return handlePauseDownload(message.value);
    }
    if (message.type === CancelDownloadMessage && message.value) {
        return handleCancelDownload(message.value);
    }
    if (message.type === StartDownloadsMessage) {
        processDownloadQueue();
        return true;
    }
    // Nuevo manejador de mensajes
    if (message.type === RefreshDownloadMessage && message.value) {
        return handleRefreshDownload(message.value);
    }
    if (message.type === PauseAllDownloadsMessage) {
        return handlePauseAllDownloads();
    }
    if (message.type === ResumeAllDownloadsMessage) {
        return handleResumeAllDownloads();
    }
    if (message.type === RefreshAllDownloadsMessage) {
        return handleRefreshAllDownloads();
    }
    if (message.type === CancelAllDownloadsMessage) {
        return handleCancelAllDownloads();
    }
};

export const addUrlToDownloadQueue = async (url: string, filename: string, referer: string | undefined, scrapeSource: EpisodeSource | CloudSource | undefined) => {
    await queueLock.withLock(async () => {
        const id = filename;

        const activeDownloader = activeDownloaders.get(id);
        if (activeDownloader) {
            console.log(`Refrescando URL para la descarga activa: ${id}`);
            activeDownloader.update(url, referer);
            return true;
        }

        const queue = await getDownloadQueue();
        const existingItemInQueue = queue.find((item) => item.id === id);
        if (existingItemInQueue) {
            existingItemInQueue.url = url;
            existingItemInQueue.referer = referer;
            // También actualizamos el scrapeSource por si ha cambiado
            existingItemInQueue.scrapeSource = scrapeSource;
            await saveDownloadQueue(queue);
            sendQueueUpdate();
            return true;
        }

        const platformInfo = await browser.runtime.getPlatformInfo();
        let finalFilename = filename;
        if (platformInfo.os === "android") {
            const lastSeparator = Math.max(finalFilename.lastIndexOf("/"), finalFilename.lastIndexOf("\\"));
            if (lastSeparator !== -1) {
                finalFilename = finalFilename.substring(lastSeparator + 1);
            }
        }

        const newItem: DownloadQueueItem = {
            id,
            url,
            filename: finalFilename,
            referer,
            state: "pending",
            bytesReceived: 0,
            size: 0,
            speed: 0,
            error: undefined,
            scrapeSource, // Guardar el vínculo
        };

        queue.push(newItem);
        await saveDownloadQueue(queue);

        sendQueueUpdate();
        processDownloadQueue();
    });
    return true;
};

const handleRefreshDownload = async (itemId: string) => {
    const queue = await getDownloadQueue();
    const itemToRefresh = queue.find((item) => item.id === itemId);

    if (itemToRefresh && itemToRefresh.scrapeSource) {
        itemToRefresh.scrapeSource.status = "pending";
        if ("number" in itemToRefresh.scrapeSource) {
            itemToRefresh.scrapeSource.donwloadId = itemId;
        }
        await handleScrappeAndDownload([itemToRefresh.scrapeSource], true);
        return true;
    }
    return false;
};

const handlePauseDownload = async (itemId: string) => {
    const downloader = activeDownloaders.get(itemId);
    if (downloader) {
        pausingItems.add(itemId);
        downloader.cancel();
    }
    return true;
};

const handleResumeDownload = async (itemId: string) => {
    const queue = await getDownloadQueue();
    const item = queue.find((i) => i.id === itemId);
    if (item && ["paused", "failed", "cancelled"].includes(item.state)) {
        item.state = "pending";
        item.error = undefined;
        await saveDownloadQueue(queue);
        sendQueueUpdate();
        processDownloadQueue();
    }
    return true;
};

const handleCancelDownload = async (itemId: string) => {
    await queueLock.withLock(async () => {
        const downloader = activeDownloaders.get(itemId);
        if (downloader) {
            downloader.cancel();
        }
        activeDownloaders.delete(itemId);
        await clearStoredChunks(itemId);

        const queue = await getDownloadQueue();
        const updatedQueue = queue.filter((item) => item.id !== itemId);
        await saveDownloadQueue(updatedQueue);
        sendQueueUpdate();
        processDownloadQueue();
    });
    return true;
};

const sendQueueUpdate = async () => {
    const queue = await getDownloadQueue();
    const message: Message<DownloadQueueItem[]> = {
        type: DownloadQueueUpdateMessage,
        value: queue,
    };
    try {
        await browser.runtime.sendMessage(message);
    } catch (e) {}
};

// --- 4. QUEUE PROCESSING LOGIC ---

const processDownloadQueue = async () => {
    const config = await getConfig();
    const queue = await getDownloadQueue();

    const downloadingCount = queue.filter((i) => i.state === "downloading").length;
    const availableSlots = config.concurrentDownloads - downloadingCount;

    if (availableSlots <= 0) return;

    const pendingItems = queue.filter((item) => item.state === "pending");
    const itemsToStart = pendingItems.slice(0, availableSlots);

    for (const item of itemsToStart) {
        const downloader = new UtilDownloader(
            item.id, // Pass item.id for temp storage management
            item.url,
            item.filename,
            async (bytesReceived, size, speed) => {
                await queueLock.withLock(async () => {
                    // onProgress
                    const progressQueue = await getDownloadQueue();
                    const currentItem = progressQueue.find((i) => i.id === item.id);
                    if (currentItem) {
                        currentItem.bytesReceived = bytesReceived;
                        currentItem.size = size;
                        currentItem.speed = speed;
                        await saveDownloadQueue(progressQueue);
                        sendQueueUpdate();
                    }
                });
            },
            item.referer,
            async (retries: number) => {
                const config = await getConfig();
                if (config.autoRefresh && retries >= config.autoRefreshRetries) {
                    await handleRefreshDownload(item.id);
                    return true;
                }
                return false;
            },
        );
        activeDownloaders.set(item.id, downloader);

        item.state = "downloading";
        await saveDownloadQueue(queue);
        sendQueueUpdate();

        downloader
            .download()
            .then(async (downloadId) => {
                // onComplete
                await queueLock.withLock(async () => {
                    const completedQueue = await getDownloadQueue();
                    const completedItem = completedQueue.find((i) => i.id === item.id);
                    if (completedItem) {
                        const completed: CompletedDownload = {
                            id: completedItem.id,
                            downloadId: downloadId,
                            filename: completedItem.filename,
                            size: completedItem.size,
                            downloadDate: new Date().toISOString(),
                        };
                        const completedDownloads = await getCompletedDownloads();
                        completedDownloads.push(completed);
                        await saveCompletedDownloads(completedDownloads);

                        const finalQueue = completedQueue.filter((i) => i.id !== item.id);
                        await saveDownloadQueue(finalQueue);
                    }
                });
            })
            .catch(async (error) => {
                // onError
                await queueLock.withLock(async () => {
                    const errorQueue = await getDownloadQueue();
                    const errorItem = errorQueue.find((i) => i.id === item.id);
                    if (errorItem) {
                        if (error.name === "AbortError") {
                            if (pausingItems.has(item.id)) {
                                errorItem.state = "paused";
                                pausingItems.delete(item.id);
                            } else {
                                errorItem.state = "cancelled";
                                //await downloader.clear();
                            }
                        } else {
                            errorItem.state = "failed";
                            errorItem.error = error.message;
                        }
                        await saveDownloadQueue(errorQueue);
                    }
                });
            })
            .finally(async () => {
                await queueLock.withLock(async () => {
                    activeDownloaders.delete(item.id);
                    sendQueueUpdate();
                    processDownloadQueue();
                });
            });
    }
};

// --- 5. UI COMMUNICATION & EXPORTS ---

function listenDownloadQueueUpdated(onUpdated: (items: DownloadQueueItem[]) => Promise<void>): () => void {
    const handleMessage = (message: Message<DownloadQueueItem[]>) => {
        if (message.type === DownloadQueueUpdateMessage) {
            const sorted = (message.value || []).sort((a, b) => {
                if (a.state === "downloading" && b.state !== "downloading") return -1;
                if (b.state === "downloading" && a.state !== "downloading") return 1;
                if (a.state === "pending" && b.state !== "pending") return -1;
                if (b.state === "pending" && a.state !== "pending") return 1;
                return 0;
            });
            onUpdated(sorted);
        }
    };
    browser.runtime.onMessage.addListener(handleMessage);
    return () => {
        browser.runtime.onMessage.removeListener(handleMessage);
    };
}

const resumeDownload = async (itemId: string) => {
    return browser.runtime.sendMessage({
        type: ResumeDownloadMessage,
        value: itemId,
    });
};
const pauseDownload = async (itemId: string) => {
    return browser.runtime.sendMessage({
        type: PauseDownloadMessage,
        value: itemId,
    });
};
const cancelDownload = async (itemId: string) => {
    return browser.runtime.sendMessage({
        type: CancelDownloadMessage,
        value: itemId,
    });
};
const startDownloads = async () => {
    return browser.runtime.sendMessage({
        type: StartDownloadsMessage,
        value: null,
    });
};
// Nueva función exportada para la UI
const refreshDownload = async (itemId: string) => {
    return browser.runtime.sendMessage({
        type: RefreshDownloadMessage,
        value: itemId,
    });
};

const handlePauseAllDownloads = async () => {
    const queue = await getDownloadQueue();
    for (const item of queue) {
        if (item.state === "downloading") {
            await handlePauseDownload(item.id);
        } else if (item.state === "pending") {
            item.state = "paused";
        }
    }
    await saveDownloadQueue(queue);
    sendQueueUpdate();
    return true;
};

const handleResumeAllDownloads = async () => {
    const queue = await getDownloadQueue();
    for (const item of queue) {
        if (["paused", "failed", "cancelled"].includes(item.state)) {
            await handleResumeDownload(item.id);
        }
    }
    sendQueueUpdate();
    processDownloadQueue();
    return true;
};

const handleRefreshAllDownloads = async () => {
    const queue = await getDownloadQueue();
    for (const item of queue) {
        if (item.scrapeSource) {
            await handleRefreshDownload(item.id);
        }
    }
    sendQueueUpdate();
    processDownloadQueue();
    return true;
};

const handleCancelAllDownloads = async () => {
    const queue = await getDownloadQueue();
    for (const item of queue) {
        await handleCancelDownload(item.id);
    }
    sendQueueUpdate();
    processDownloadQueue();
    return true;
};

export async function onStartReset() {
    try {
        const queue = await getDownloadQueue();
        for (const downlaod of queue) {
            downlaod.state = "paused";
        }
        await saveDownloadQueue(queue);
    } catch (error) {}
}

const pauseAllDownloads = async () => {
    return browser.runtime.sendMessage({
        type: PauseAllDownloadsMessage,
        value: null,
    });
};

const resumeAllDownloads = async () => {
    return browser.runtime.sendMessage({
        type: ResumeAllDownloadsMessage,
        value: null,
    });
};

const refreshAllDownloads = async () => {
    return browser.runtime.sendMessage({
        type: RefreshAllDownloadsMessage,
        value: null,
    });
};

const cancelAllDownloads = async () => {
    return browser.runtime.sendMessage({
        type: CancelAllDownloadsMessage,
        value: null,
    });
};

export { downloadListener, resumeDownload, pauseDownload, cancelDownload, listenDownloadQueueUpdated, getCompletedDownloads, startDownloads, refreshDownload, pauseAllDownloads, resumeAllDownloads, refreshAllDownloads, cancelAllDownloads };
