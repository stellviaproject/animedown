import { defaultConfig } from "./configuration";
import { AnimeSource, EpisodeSource } from "./source";
import { getData, setData } from "./storage";

const SCRAPE_QUEUE_KEY = "Scrape_queue"

async function getScrapeQueue(): Promise<(AnimeSource | EpisodeSource)[]> {
    return await getData<(AnimeSource | EpisodeSource)[]>(SCRAPE_QUEUE_KEY, [])
}

async function saveScrapeQueue(queue: (AnimeSource | EpisodeSource)[]) {
    await setData<(AnimeSource | EpisodeSource)[]>(SCRAPE_QUEUE_KEY, queue)
}

export { getScrapeQueue, saveScrapeQueue }