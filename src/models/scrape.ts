import { AnimeSource, EpisodeSource } from "./source";
import { getData, setData } from "./storage";
import { AsyncLock } from "../utils/lock";

const SCRAPE_QUEUE_KEY = "Scrape_queue"
const scrapeQueueLock = new AsyncLock();

async function getScrapeQueue(): Promise<(AnimeSource | EpisodeSource)[]> {
    return await scrapeQueueLock.withLock(async () => await getData<(AnimeSource | EpisodeSource)[]>(SCRAPE_QUEUE_KEY, []));
}

/**
 * @deprecated This function is not safe from race conditions. Use updateScrapeQueue instead.
 */
async function saveScrapeQueue(queue: (AnimeSource | EpisodeSource)[]) {
    await scrapeQueueLock.withLock(async () => {
        await setData<(AnimeSource | EpisodeSource)[]>(SCRAPE_QUEUE_KEY, queue)
    });
}

/**
 * Safely updates the scrape queue by acquiring a lock, retrieving the current queue,
 * applying the updater function, and saving the result.
 * @param updater A function that takes the current queue and returns the modified queue.
 */
async function updateScrapeQueue(updater: (queue: (AnimeSource | EpisodeSource)[]) => (AnimeSource | EpisodeSource)[] | Promise<(AnimeSource | EpisodeSource)[]>) {
    await scrapeQueueLock.withLock(async () => {
        const currentQueue = await getScrapeQueue();
        const newQueue = await updater(currentQueue);
        await setData(SCRAPE_QUEUE_KEY, newQueue);
    });
}

export { getScrapeQueue, saveScrapeQueue }