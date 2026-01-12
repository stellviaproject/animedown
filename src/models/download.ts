import { CloudSource, EpisodeSource } from "./source";
import { AsyncLock } from "../utils/lock";
import { getData, setData } from "./storage";

// --- 1. TYPE DEFINITIONS ---

type DownloadState = "pending" | "downloading" | "paused" | "complete" | "failed" | "cancelled";

interface DownloadQueueItem {
    id: string; // A unique ID for the item (e.g., url + filename)
    url: string;
    filename: string;
    referer?: string;
    state: DownloadState;
    bytesReceived: number;
    size: number; // in bytes
    speed?: number; // bytes per second
    error?: string;
    downloadId?: number;
    scrapeSource?: EpisodeSource | CloudSource; // Vínculo al origen del scrapeo
}

interface CompletedDownload {
    id: string;
    filename: string;
    size: number;
    downloadDate: string;
    downloadId: number;
}

const DOWNLOAD_QUEUE_KEY = "download_queue";
const COMPLETED_DOWNLOADS_KEY = "completed_downloads";

const lock = new AsyncLock();
// --- 2. STORAGE FUNCTIONS ---

async function getDownloadQueue(): Promise<DownloadQueueItem[]> {
    return await lock.withLock(async () => await getData<DownloadQueueItem[]>(DOWNLOAD_QUEUE_KEY, []));
}

async function saveDownloadQueue(queue: DownloadQueueItem[]) {
    await lock.withLock(async () => await setData<DownloadQueueItem[]>(DOWNLOAD_QUEUE_KEY, queue));
}

async function getCompletedDownloads(): Promise<CompletedDownload[]> {
    return await lock.withLock(async () => await getData<CompletedDownload[]>(COMPLETED_DOWNLOADS_KEY, []));
}

async function saveCompletedDownloads(completed: CompletedDownload[]) {
    await lock.withLock(async () => await setData<CompletedDownload[]>(COMPLETED_DOWNLOADS_KEY, completed));
}

export { DownloadQueueItem, DownloadState, getDownloadQueue, saveDownloadQueue, CompletedDownload, getCompletedDownloads, saveCompletedDownloads };
