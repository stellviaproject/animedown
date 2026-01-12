import { CloudType } from "./configuration";
import { getData, setData } from "./storage";
import { AsyncLock } from "../utils/lock";

type PageType = "anime" | "episode";
type RecognitionStatus = "loading" | "recognized" | "unrecognized" | "failed";
type PageSource = "animeflv" | "jkanime";
type ScrapeStatus = "pending" | "scraping" | "scraped" | "cancelled" | "failed" | "completed";

const SourceCheckers: Record<PageSource, (url: string) => boolean> = {
    animeflv: (url) => url.includes("animeflv.net") || url.includes("vww.animeflv.one"),
    jkanime: (url) => url.includes("jkanime.net"),
};

interface PageInfo {
    status: RecognitionStatus;
    pageType?: PageType;
    animeSource?: AnimeSource;
    episodeSource?: EpisodeSource;
}

interface Cloud {
    id: CloudType;
    name: string;
    url: string;
}

interface EpisodeSource {
    id: number;
    title: string;
    number: number;
    url: string;
    clouds: Cloud[];
    status: ScrapeStatus;
    donwloadId?: string;
}

interface AnimeSource {
    id: string;
    title: string;
    url: string;
    episodeCount: number;
    episodes: EpisodeSource[];
    status?: ScrapeStatus;
}

interface CloudSource {
    id: string;
    cloud: Cloud;
    downloadId?: string;
    status?: ScrapeStatus;
}

const SOURCE_STORAGE_KEY = "extension_source";

async function getSource(): Promise<AnimeSource | EpisodeSource> {
    return await getData(SOURCE_STORAGE_KEY, undefined);
}

async function setSource(source: AnimeSource | EpisodeSource): Promise<void> {
    await setData(SOURCE_STORAGE_KEY, source);
}

const SAVED_SOURCES_KEY = "saved_sources";
const savedSourcesLock = new AsyncLock();

async function getSavedSources(): Promise<(AnimeSource | EpisodeSource)[]> {
    return [...(await getData(SAVED_SOURCES_KEY, []))];
}

async function addSavedSource(source: AnimeSource | EpisodeSource): Promise<void> {
    await savedSourcesLock.withLock(async () => {
        const savedSources = await getSavedSources();
        // Avoid duplicates
        if (!savedSources.find((s) => s.url === source.url)) {
            savedSources.push(source);
            await setData(SAVED_SOURCES_KEY, savedSources);
        }
    });
}

async function deleteSavedSources(idsToDelete: Set<string | number>): Promise<void> {
    await savedSourcesLock.withLock(async () => {
        const savedSources = await getSavedSources();

        const updatedSources = savedSources
            .map((source) => {
                if ("episodes" in source) {
                    // It's an AnimeSource
                    const anime = source as AnimeSource;
                    if (idsToDelete.has(anime.id)) {
                        return null;
                    }
                    anime.episodes = anime.episodes.filter((ep) => !idsToDelete.has(ep.id));
                    anime.episodeCount = anime.episodes.length;
                    return anime.episodeCount > 0 ? anime : null;
                } else {
                    // It's an EpisodeSource
                    return idsToDelete.has(source.id) ? null : source;
                }
            })
            .filter(Boolean) as (AnimeSource | EpisodeSource)[];

        await setData(SAVED_SOURCES_KEY, updatedSources);
    });
}

export { Cloud, ScrapeStatus, EpisodeSource, AnimeSource, CloudSource, PageInfo, PageType, RecognitionStatus, SourceCheckers, getSource, setSource, getSavedSources, addSavedSource, deleteSavedSources };
