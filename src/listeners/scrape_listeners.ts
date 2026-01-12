import { getConfig, ExtensionConfig, CloudMap } from "../models/configuration";
import { getScrapeQueue, saveScrapeQueue } from "../models/scrape";
import { sanitizeFileName } from "../utils/download";
import { AnimeSource, CloudSource, EpisodeSource } from "../models/source";
import { Message } from "../utils/interfaces";
import { checkup_api_mega, get_streamtape_url, get_streamwish_url } from "../utils/clouds";
import { addUrlToDownloadQueue } from "./download_listeners";
import { AbortError, AbortOptions } from "../utils/navigator";
import { sendToXDM } from "../utils/download_xdm";

// --- MESSAGE TYPES ---
const ScrapeAndDownloadMessage = "ScrapeAndDownloadMessage";
const ScrapeQueueUpdateMessage = "ScrapeQueueUpdateMessage";
const GetScrappingQueueMessage = "GetScrappingQueueMessage";
const StartScrappingQueueMessage = "StartScrappingQueueMessage";
const IsScrappingActiveMessage = "IsScrappingActiveMessage";
const DeleteScrapeItemMessage = "DeleteScrapeItemMessage";
const CancelScrapeItemMessage = "CancelScrapeItemMessage";
const RetryScrapeItemMessage = "RetryScrapeItemMessage";

let isProcessing = false;
const activeScrapes = new Map<string | number, AbortController>();

// --- MESSAGE LISTENER ---
const scrappeListener = async (message: Message<any>) => {
    switch (message.type) {
        case ScrapeAndDownloadMessage:
            await handleScrappeAndDownload(message.value as (AnimeSource | EpisodeSource | CloudSource)[]);
            return true;

        case GetScrappingQueueMessage:
            return await getScrapeQueue();

        case StartScrappingQueueMessage:
            processQueue();
            return true;

        case IsScrappingActiveMessage:
            return isProcessing;

        case DeleteScrapeItemMessage:
            await handleDelete(message.value.id);
            return true;

        case CancelScrapeItemMessage:
            await handleCancel(message.value.id);
            return true;

        case RetryScrapeItemMessage:
            await handleRetry(message.value.id);
            return true;

        default:
    }
};

// --- UTILS & EXPORTED FUNCTIONS ---

const handleScrappeAndDownload = async (sources: (AnimeSource | EpisodeSource | CloudSource)[], update: boolean = false) => {
    const queue = await getScrapeQueue();
    for (const src of sources) {
        const foundIndex = queue.findIndex((s) => s.id === src.id);
        if (foundIndex && foundIndex != -1 && update) {
            queue[foundIndex] = src;
        } else {
            queue.push(src);
        }
    }
    await saveScrapeQueue(queue);
    await sendScrapeQueueUpdate();
    processQueue();
};

const sendScrapeQueueUpdate = async () => {
    try {
        const queue = await getScrapeQueue();
        await browser.runtime.sendMessage({ type: ScrapeQueueUpdateMessage, value: queue });
    } catch (error) {
        // This can fail if no UI is open, which is fine.
    }
};

const listenScrapeQueueProgress = (onUpdate: (p: (AnimeSource | EpisodeSource | CloudSource)[]) => Promise<void>): (() => void) => {
    const listener = (message: Message<(AnimeSource | EpisodeSource | CloudSource)[]>) => {
        if (message.type === ScrapeQueueUpdateMessage) {
            onUpdate(message.value);
        }
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
};

function scrapeAndDownload(sources: (AnimeSource | EpisodeSource | CloudSource)[]) {
    browser.runtime.sendMessage<Message<(AnimeSource | EpisodeSource | CloudSource)[]>>({
        type: ScrapeAndDownloadMessage,
        value: sources,
    });
}

const getScrappingQueueFromListener = async () => {
    return browser.runtime.sendMessage<Message, (AnimeSource | EpisodeSource | CloudSource)[]>({ type: GetScrappingQueueMessage });
};

function startScrapping() {
    browser.runtime.sendMessage<Message>({ type: StartScrappingQueueMessage });
}

const isScrapping = async () => {
    return browser.runtime.sendMessage<Message, boolean>({ type: IsScrappingActiveMessage });
};

function deleteScrapeItem(id: string | number) {
    browser.runtime.sendMessage<Message>({ type: DeleteScrapeItemMessage, value: { id } });
}

function cancelScrapeItem(id: string | number) {
    browser.runtime.sendMessage<Message>({ type: CancelScrapeItemMessage, value: { id } });
}

function retryScrapeItem(id: string | number) {
    browser.runtime.sendMessage<Message>({ type: RetryScrapeItemMessage, value: { id } });
}

// --- ACTION HANDLERS ---

const handleDelete = async (id: string | number) => {
    handleCancel(id); // Abort any active scrape before deleting
    let queue = await getScrapeQueue();
    const initialLength = queue.length;

    queue = queue.filter((source) => {
        if (source.id === id) return false;
        if ("episodes" in source) {
            source.episodes = source.episodes.filter((ep) => ep.id !== id);
            return source.episodes.length > 0;
        }
        return true;
    });

    if (queue.length < initialLength) {
        await saveScrapeQueue(queue);
        await sendScrapeQueueUpdate();
    }
};

const handleCancel = async (id: string | number) => {
    const controller = activeScrapes.get(id);
    if (controller) {
        controller.abort();
        activeScrapes.delete(id);
    }

    const queue = await getScrapeQueue();
    let source: AnimeSource | EpisodeSource | CloudSource;
    for (const src of queue) {
        if (src.id === id) {
            source = src;
            break;
        }
        if ("episodes" in src) {
            source = src.episodes.find((ep) => ep.id === id);
            if (source) break;
        }
    }
    if (!source) return;
    let changed = false;
    if ("episodes" in source) {
        source.episodes.forEach((ep) => {
            const epController = activeScrapes.get(ep.id);
            if (epController) {
                epController.abort();
                activeScrapes.delete(ep.id);
            }
            if (ep.status === "pending" || ep.status === "scraping") {
                ep.status = "cancelled";
                changed = true;
            }
        });
    } else {
        if (source.status === "pending" || source.status === "scraping") {
            source.status = "cancelled";
            changed = true;
        }
    }

    if (changed) {
        await saveScrapeQueue(queue);
        await sendScrapeQueueUpdate();
    }
};

const handleRetry = async (id: string | number) => {
    const queue = await getScrapeQueue();
    const source = queue.find((s) => s.id === id);
    if (!source) return;

    if ("episodes" in source) {
        source.status = "pending";
        source.episodes.forEach((ep) => {
            if (ep.status === "failed" || ep.status === "cancelled") {
                ep.status = "pending";
            }
        });
    } else {
        if (source.status === "failed" || source.status === "cancelled") {
            source.status = "pending";
        }
    }
    await saveScrapeQueue(queue);
    await sendScrapeQueueUpdate();
    processQueue();
};

// --- QUEUE PROCESSING ---

const processQueue = async () => {
    if (isProcessing) return;
    isProcessing = true;
    await sendScrapeQueueUpdate();

    try {
        while (true) {
            let queue = await getScrapeQueue();
            const nextScrapable = findNextScrapable(queue);
            if (!nextScrapable) break;

            const { source, target } = nextScrapable;
            const controller = new AbortController();
            activeScrapes.set(target.id, controller);

            target.status = "scraping";
            await saveScrapeQueue(queue);
            await sendScrapeQueueUpdate();

            try {
                const config = await getConfig();
                const animeTitle = "episodes" in source ? source.title : undefined;
                if ("cloud" in target) {
                    await scrapeCloud(<CloudSource>target, { signal: controller.signal });
                } else {
                    await scrapeEpisode(<EpisodeSource>target, { signal: controller.signal }, animeTitle);
                }
                target.status = "scraped";
            } catch (error) {
                if (error instanceof AbortError || error.name === "AbortError") {
                    target.status = "cancelled";
                } else {
                    target.status = "failed";
                }
                await saveScrapeQueue(queue);
            } finally {
                activeScrapes.delete(target.id);
            }

            const shouldDelete = "episodes" in source ? source.episodes.every((ep) => ep.status === "scraped" || ep.status === "cancelled") && !source.episodes.some((ep) => ep.status === "failed") : target.status === "scraped";

            if (shouldDelete) {
                let currentQueue = await getScrapeQueue();
                const updatedQueue = currentQueue.filter((s) => s.id !== source.id);
                await saveScrapeQueue(updatedQueue);
            } else {
                queue = await getScrapeQueue();
                const index = queue.findIndex((s) => s.id === source.id);
                if (index !== -1) queue[index] = source;
                await saveScrapeQueue(queue);
            }

            await sendScrapeQueueUpdate();
        }
    } finally {
        isProcessing = false;
        await sendScrapeQueueUpdate();
    }
};

const findNextScrapable = (queue: (AnimeSource | EpisodeSource | CloudSource)[]) => {
    for (const source of queue) {
        if (source.status === "completed" || source.status === "cancelled") continue;
        if ("episodes" in source) {
            for (const episode of source.episodes) {
                if (episode.status === "pending") {
                    return { source, target: episode };
                }
            }
        } else if ("cloud" in source) {
            if (source.status === "pending") {
                return { source, target: source };
            }
        } else if (source.status === "pending") {
            return { source, target: source };
        }
    }
    return null;
};

const scrapeCloud = async (source: CloudSource, options: AbortOptions) => {
    const config = await getConfig();
    options.signal?.throwIfAborted();
    const cloud = source.cloud;
    try {
        let downloadUrl: string | undefined;
        let referer: string | undefined;
        switch (cloud.id) {
            case "nz":
                //TODO: abort for mega is still not implemented
                if (await checkup_api_mega(cloud.url)) {
                    downloadUrl = cloud.url;
                }
                break;
            case "st":
                downloadUrl = await get_streamtape_url(cloud.url, options);
                break;
            case "sw":
                const result = await get_streamwish_url(cloud.url, options);
                if (result) {
                    downloadUrl = result.url;
                    referer = result.referer;
                }
                break;
        }

        if (downloadUrl) {
            const filename = `${CloudMap[cloud.id]}/${source.downloadId ?? source.id}`;
            if (config.useXDM) {
                try {
                    sendToXDM(downloadUrl, source.id);
                } catch (error) {
                    throw new Error("Send XDM Error");
                }
            } else {
                await addUrlToDownloadQueue(downloadUrl, filename, referer, source);
            }
            return;
        }
    } catch (error) {
        if (error instanceof AbortError || error.name === "AbortError") throw error; // Re-throw to be caught by processQueue
        if (error.message === "Send XDM Error") throw error;
    }
};

const scrapeEpisode = async (episode: EpisodeSource, options: AbortOptions, animeTitle?: string) => {
    const config = await getConfig();
    for (const cloudId of config.cloudPriority) {
        options.signal?.throwIfAborted();
        const cloud = episode.clouds.find((c) => c.id === cloudId);
        if (cloud) {
            try {
                let downloadUrl: string | undefined;
                let referer: string | undefined;

                switch (cloud.id) {
                    case "nz":
                        //TODO: abort for mega is still not implemented
                        if (await checkup_api_mega(cloud.url)) {
                            downloadUrl = cloud.url;
                        }
                        break;
                    case "st":
                        downloadUrl = await get_streamtape_url(cloud.url, options);
                        break;
                    case "sw":
                        const result = await get_streamwish_url(cloud.url, options);
                        if (result) {
                            downloadUrl = result.url;
                            referer = result.referer;
                        }
                        break;
                }

                if (downloadUrl) {
                    const config = await getConfig();
                    const folder = animeTitle ? `${config.outputFolder}/${animeTitle}` : config.outputFolder;
                    let filename = episode.donwloadId ?? `${folder}/${episode.title}.mp4`;
                    filename = sanitizeFileName(filename);

                    if (config.useXDM) {
                        try {
                            sendToXDM(downloadUrl, `${episode.title}.mp4`);
                        } catch (error) {
                            throw new Error("Send XDM Error");
                        }
                    } else {
                        await addUrlToDownloadQueue(downloadUrl, filename, referer, episode);
                    }
                    return;
                }
            } catch (error) {
                if (error instanceof AbortError || error.name === "AbortError") throw error; // Re-throw to be caught by processQueue
                if (error.message === "Send XDM Error") throw error;
            }
        }
    }
    throw new Error(`Could not find a downloadable link for episode: ${episode.title}`);
};

async function onStartReset() {
    try {
        const queue = await getScrapeQueue();
        for (const source of queue) {
            source.status = "pending";
            if ("episodes" in source) {
                for (const ep of source.episodes) {
                    ep.status = "pending";
                }
            }
        }
        await saveScrapeQueue(queue);
    } catch (error) {}
}

export {
    scrappeListener,
    listenScrapeQueueProgress,
    scrapeAndDownload,
    getScrappingQueueFromListener,
    startScrapping,
    isScrapping,
    deleteScrapeItem,
    cancelScrapeItem,
    retryScrapeItem,
    sendScrapeQueueUpdate,
    handleScrappeAndDownload,
    onStartReset,
};
