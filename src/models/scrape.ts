import { AnimeSource, CloudSource, EpisodeSource } from "./source";
import { getData, setData } from "./storage";
import { AsyncLock } from "../utils/lock";

const SCRAPE_QUEUE_KEY = "Scrape_queue";
const scrapeQueueLock = new AsyncLock();

async function getScrapeQueue(): Promise<(AnimeSource | EpisodeSource | CloudSource)[]> {
    return await scrapeQueueLock.withLock(async () => await getData<(AnimeSource | EpisodeSource | CloudSource)[]>(SCRAPE_QUEUE_KEY, []));
}

async function saveScrapeQueue(queue: (AnimeSource | EpisodeSource | CloudSource)[]) {
    await scrapeQueueLock.withLock(async () => {
        await setData<(AnimeSource | EpisodeSource | CloudSource)[]>(SCRAPE_QUEUE_KEY, queue);
    });
}

export { getScrapeQueue, saveScrapeQueue };
