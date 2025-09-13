import { getConfig } from "../models/configuration";
import { CompletedDownload, DownloadQueueItem, getCompletedDownloads, getDownloadQueue, saveCompletedDownloads, saveDownloadQueue } from "../models/download";
import { UtilDownloader } from "../utils/download";
import { clearStoredChunks } from "../utils/temp_storage";
import { Message } from "../utils/interfaces";

// --- 1. MESSAGE TYPES ---
const AddToDownloadQueueMessage = "AddToDownloadQueueMessage";
const DownloadQueueUpdateMessage = "DownloadQueueUpdateMessage";
const ResumeDownloadMessage = "ResumeDownloadMessage";
const PauseDownloadMessage = "PauseDownloadMessage";
const CancelDownloadMessage = "CancelDownloadMessage";
const StartDownloadsMessage = "StartDownloadsMessage";

// --- 2. STATE MANAGEMENT ---
const activeDownloaders: Map<string, UtilDownloader> = new Map();
const pausingItems: Set<string> = new Set(); // Track items being paused

// --- 3. MESSAGE & DIRECT-CALL HANDLERS ---

const downloadListener = async (message: Message<any>) => {
    if (message.type === AddToDownloadQueueMessage && message.value) {
        return addUrlToDownloadQueue(message.value.url, message.value.filename, message.value.referer);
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
};

export const addUrlToDownloadQueue = async (url: string, filename: string, referer?: string) => {
    const queue = await getDownloadQueue();
    const id = url; // Use URL as a unique ID

    if (queue.some(item => item.id === id)) return true; // Avoid duplicates

    const platformInfo = await browser.runtime.getPlatformInfo();
    let finalFilename = filename;
    if (platformInfo.os === 'android') {
        const lastSlash = finalFilename.lastIndexOf('/');
        const lastBackslash = finalFilename.lastIndexOf('\\');
        const lastSeparator = Math.max(lastSlash, lastBackslash);
        if (lastSeparator !== -1) {
            finalFilename = finalFilename.substring(lastSeparator + 1);
        }
    }

    const newItem: DownloadQueueItem = {
        id,
        url,
        filename: finalFilename,
        referer,
        state: 'pending',
        bytesReceived: 0, // This will be updated by the progress callback
        size: 0,
        speed: 0,
        error: undefined,
    };

    queue.push(newItem);
    await saveDownloadQueue(queue);

    sendQueueUpdate();
    processDownloadQueue();
    return true;
}

const handlePauseDownload = async (itemId: string) => {
    const downloader = activeDownloaders.get(itemId);
    if (downloader) {
        pausingItems.add(itemId);
        downloader.cancel(); // This triggers the AbortError
    }
    return true;
}

const handleResumeDownload = async (itemId: string) => {
    const queue = await getDownloadQueue();
    const item = queue.find(i => i.id === itemId);
    if (item && ['paused', 'failed', 'cancelled'].includes(item.state)) {
        item.state = 'pending';
        item.error = undefined;
        await saveDownloadQueue(queue);
        sendQueueUpdate();
        processDownloadQueue();
    }
    return true;
}

const handleCancelDownload = async (itemId: string) => {
    const downloader = activeDownloaders.get(itemId);
    if (downloader) {
        downloader.cancel();
    }
    activeDownloaders.delete(itemId);
    await clearStoredChunks(itemId); // Clear temp data

    const queue = await getDownloadQueue();
    const updatedQueue = queue.filter(item => item.id !== itemId);
    await saveDownloadQueue(updatedQueue);
    sendQueueUpdate();
    processDownloadQueue();
    return true;
}

const sendQueueUpdate = async () => {
    const queue = await getDownloadQueue();
    const message: Message<DownloadQueueItem[]> = {
        type: DownloadQueueUpdateMessage,
        value: queue,
    };
    try {
        await browser.runtime.sendMessage(message);
    } catch(e) {}
};

// --- 4. QUEUE PROCESSING LOGIC ---

const processDownloadQueue = async () => {
    const config = await getConfig();
    const queue = await getDownloadQueue();

    const downloadingCount = queue.filter(i => i.state === 'downloading').length;
    const availableSlots = config.concurrentDownloads - downloadingCount;

    if (availableSlots <= 0) return;

    const pendingItems = queue.filter(item => item.state === 'pending');
    const itemsToStart = pendingItems.slice(0, availableSlots);

    for (const item of itemsToStart) {
        const downloader = new UtilDownloader();
        activeDownloaders.set(item.id, downloader);

        item.state = 'downloading';
        await saveDownloadQueue(queue);
        sendQueueUpdate();

        downloader.download(
            item.id, // Pass item.id for temp storage management
            item.url,
            item.filename,
            async (bytesReceived, size, speed) => { // onProgress
                const progressQueue = await getDownloadQueue();
                const currentItem = progressQueue.find(i => i.id === item.id);
                if (currentItem) {
                    currentItem.bytesReceived = bytesReceived;
                    currentItem.size = size;
                    currentItem.speed = speed;
                    await saveDownloadQueue(progressQueue);
                    sendQueueUpdate();
                }
            },
            item.referer
        ).then(async (downloadId) => { // onComplete
            const completedQueue = await getDownloadQueue();
            const completedItem = completedQueue.find(i => i.id === item.id);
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

                const finalQueue = completedQueue.filter(i => i.id !== item.id);
                await saveDownloadQueue(finalQueue);
            }
        }).catch(async (error) => { // onError
            const errorQueue = await getDownloadQueue();
            const errorItem = errorQueue.find(i => i.id === item.id);
            if (errorItem) {
                if (error.name === 'AbortError') {
                    if (pausingItems.has(item.id)) {
                        errorItem.state = 'paused';
                        pausingItems.delete(item.id);
                    } else {
                        errorItem.state = 'cancelled';
                    }
                } else {
                    errorItem.state = 'failed';
                    errorItem.error = error.message;
                }
                await saveDownloadQueue(errorQueue);
            }
        }).finally(() => {
            activeDownloaders.delete(item.id);
            sendQueueUpdate();
            processDownloadQueue();
        });
    }
};

// // --- 5. INITIALIZATION ---
// (async () => {
//     const queue = await getDownloadQueue();
//     let changed = false;
//     for (const item of queue) {
//         // Reset any downloads that were in progress to pending
//         if (item.state === 'downloading') {
//             item.state = 'pending';
//             changed = true;
//         }
//     }
//     if (changed) {
//         await saveDownloadQueue(queue);
//     }
//     processDownloadQueue(); // Start processing the queue on startup
// })();

// Boilerplate for UI communication
function listenDownloadQueueUpdated(onUpdated:(items:DownloadQueueItem[])=>Promise<void>) : ()=>void {
    const handleMessage = (message: Message<DownloadQueueItem[]>) => {
      if (message.type === DownloadQueueUpdateMessage) {
        const sorted = (message.value || []).sort((a, b) => {
            if(a.state === 'downloading' && b.state !== 'downloading') return -1;
            if(b.state === 'downloading' && a.state !== 'downloading') return 1;
            if(a.state === 'pending' && b.state !== 'pending') return -1;
            if(b.state === 'pending' && a.state !== 'pending') return 1;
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


// Export message creators for UI
const resumeDownload = async (itemId: string) => {
    const message: Message<string> = { type: ResumeDownloadMessage, value: itemId };
    return await browser.runtime.sendMessage(message);
}
const pauseDownload = async (itemId: string) => {
    const message: Message<string> = { type: PauseDownloadMessage, value: itemId };
    return await browser.runtime.sendMessage(message);
}
const cancelDownload = async (itemId: string) => {
    const message: Message<string> = { type: CancelDownloadMessage, value: itemId };
    return await browser.runtime.sendMessage(message);
}

const startDownloads = async () => {
    const message: Message<null> = { type: StartDownloadsMessage, value: null };
    return await browser.runtime.sendMessage(message);
}

export { downloadListener, resumeDownload, pauseDownload, cancelDownload, listenDownloadQueueUpdated, getCompletedDownloads, startDownloads };
