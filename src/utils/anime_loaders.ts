import { CloudType } from "../models/configuration";
import { AnimeSource, Cloud, EpisodeSource } from "../models/source";
import { EmbedCollection, Progress } from "./interfaces";
import { rfetch, visit } from "./scrapping";

var cloudTargets: CloudType[] = ["sw", "ds", "fm", "md", "mf", "mp", "st", "vo", "nz"];

function setCloudTargets(targets: CloudType[]) {
    cloudTargets = targets;
}

async function mapWithConcurrency<T, R>(items: T[], mapper: (item: T, signal?: AbortSignal) => Promise<R>, concurrency: number, progress: (p: Progress) => Promise<void>, signal?: AbortSignal): Promise<R[]> {
    const results = new Array<R>(items.length);
    let itemIndex = 0;

    const worker = async () => {
        while (itemIndex < items.length) {
            if (signal?.aborted) {
                throw new DOMException("Aborted", "AbortError");
            }
            progress({ progress: itemIndex, total: items.length });
            const currentIndex = itemIndex++;
            if (currentIndex < items.length) {
                const item = items[currentIndex];
                try {
                    results[currentIndex] = await mapper(item, signal);
                } catch (error) {
                    // This will cause Promise.all to reject.
                    throw error;
                }
            }
        }
    };

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);
    return results;
}

function extract<T>(lines: string[], index: number, start: string = "["): T {
    return JSON.parse(lines[index].substring(lines[index].indexOf(start) + start.length - 1, lines[index].length - 1).trim());
}

const loadAnimeFlvEpisode = async (url: string, signal?: AbortSignal): Promise<EpisodeSource> => {
    const targets: CloudType[] = cloudTargets;
    const clouds: Cloud[] = [];
    const ep_doc = await visit(url, signal);
    const lines = [...Array.from(ep_doc.querySelectorAll("script"))].find((script) => script.innerHTML.includes("var videos = {")).innerHTML.split("\n");
    const id = extract<number>(lines, 2, "var episode_id = ");
    const n = extract<number>(lines, 3, "var episode_number = ");
    const title = ep_doc.querySelector("h1.Title").innerHTML.trim();
    const videos = extract<EmbedCollection>(lines, 8, "{");
    const sub = videos.SUB;
    for (const server of sub) {
        const url = server.url || server.code;
        if (!url) continue;
        switch (server.server) {
            case "mega":
                if (!targets.includes("nz")) continue;
                clouds.push({
                    id: "nz",
                    name: "Mega",
                    url,
                });
                break;
            case "sw":
                if (!targets.includes("sw")) continue;
                clouds.push({
                    id: "sw",
                    name: "Streamwish",
                    url: url.replace("/e/", "/f/"),
                });
                break;
            case "stape":
                if (!targets.includes("st")) continue;
                clouds.push({
                    id: "st",
                    name: "Streamtape",
                    url,
                });
                break;
            default:
        }
    }
    return {
        id: id,
        number: n,
        title: title,
        url: url,
        clouds,
        status: "pending",
    };
};

const loadAnimeFlvAnime = async (url: string, progress: (p: Progress) => Promise<void>, signal?: AbortSignal): Promise<AnimeSource> => {
    const doc = await visit(url, signal);
    //Extraer la informacion
    const lines = [...Array.from(doc.querySelectorAll("script"))].find((script) => script.innerHTML.includes("var anime_info")).innerHTML.split("\n");
    const anime_info = extract<Array<string>>(lines, 1);
    const episodes_info = extract<Array<Array<number>>>(lines, 2);

    const episodeURLs = episodes_info.map((ep_info) => `${url.replace("/anime/", "/ver/")}-${ep_info[0]}`);

    const episodes = await mapWithConcurrency(episodeURLs, loadAnimeFlvEpisode, 4, progress, signal);

    return {
        episodeCount: episodes_info.length,
        id: anime_info[0],
        title: anime_info[1],
        url: url,
        episodes: episodes.reverse(),
    };
};

const loadJkEpisode = async (url: string, signal?: AbortSignal): Promise<EpisodeSource> => {
    const targets = cloudTargets;
    const doc = await visit(url, signal);

    // 1. Find and extract the server data line

    const lines = [...Array.from(doc.querySelectorAll("script"))].find((script) => script.innerHTML.includes("var servers = [")).innerHTML.split("\n");

    type JkSource = {
        slug: string;
        server: string;
    };

    const servers: JkSource[] = extract<JkSource[]>(
        lines,
        lines.findIndex((line) => line.includes("var servers = [")),
        "[",
    );

    // 3. Process servers into Cloud objects
    const clouds: Cloud[] = [];
    for (const source of servers) {
        const url = await get_flashwish_url(source.slug);
        if (!url) continue;
        switch (source.server) {
            case "Mega":
                if (!targets.includes("nz")) continue;
                clouds.push({ id: "nz", name: "Mega", url: url });
                break;
            case "Streamwish":
                if (!targets.includes("sw")) continue;
                clouds.push({ id: "sw", name: "Streamwish", url: url });
                break;
            case "Streamtape":
                if (!targets.includes("st")) continue;
                clouds.push({ id: "st", name: "Streamtape", url: url });
                break;
            case "Mediafire":
                if (!targets.includes("mf")) continue;
                clouds.push({ id: "mf", name: "Mediafire", url: url });
                break;
            case "VOE":
                if (!targets.includes("vo")) continue;
                clouds.push({ id: "vo", name: "VOE", url: url });
                break;
            case "Filemoon":
                if (!targets.includes("fm")) continue;
                clouds.push({ id: "fm", name: "Filemoon", url: url });
                break;
            case "Mixdrop":
                if (!targets.includes("md")) continue;
                clouds.push({ id: "md", name: "Mixdrop", url: url });
                break;
            case "Mp4upload":
                if (!targets.includes("mp")) continue;
                clouds.push({ id: "mp", name: "Mp4upload", url: url });
                break;
            case "Doodstream":
                if (!targets.includes("ds")) continue;
                clouds.push({ id: "ds", name: "Doodstream", url: url });
                break;
        }
    }

    // 4. Scrape other details
    let title = "Unknown Episode Title";
    const titleElement = doc.querySelector(".breadcrumb__links h1");
    if (titleElement) {
        const fullTitle = titleElement.textContent || "";
        const parts = fullTitle.split("-", 2);
        if (parts.length === 2) {
            const before = parts[0].trim();
            const after = parts[1].trim();
            title = `${after} ${before}`;
        } else {
            title = fullTitle.trim();
        }
    }

    const urlParts = url.split("/").filter((part) => part !== "");
    const episodeNumberStr = urlParts[urlParts.length - 1];
    const episodeNumber = parseInt(episodeNumberStr, 10);

    const id = !isNaN(episodeNumber) ? episodeNumber : 0;
    const number = id;

    // 5. Return the final object
    return {
        id,
        number,
        title,
        url,
        clouds,
        status: "pending",
    };
};

const loadJkAnime = async (url: string, progress: (p: Progress) => Promise<void>, signal?: AbortSignal): Promise<AnimeSource> => {
    let doc = await visit(url, signal);

    const animeIdElement = doc.querySelector("div.pc .guardar_anime");
    const anime_id = animeIdElement ? parseInt(animeIdElement.getAttribute("data-anime") || "0") : 0;

    const titleElement = doc.querySelector("div.anime_info h3");
    const title = titleElement ? titleElement.innerHTML : "Unknown Title";

    const tokenElement = doc.querySelector('meta[name="csrf-token"]');
    const token = tokenElement ? tokenElement.getAttribute("content") || "" : "";

    if (!anime_id || !token) {
        throw new Error("Failed to extract anime ID or token from JKAnime page.");
    }

    // Make the AJAX POST request to get episode list/count
    const episodeAjaxURL = `https://jkanime.net/ajax/episodes/${anime_id}/1`;
    const bodyData = new URLSearchParams();
    bodyData.set("_token", token);

    const response = await rfetch(
        episodeAjaxURL,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "X-Requested-With": "XMLHttpRequest",
            },
            body: bodyData.toString(),
        },
        10,
    );

    if (!response.ok) {
        throw new Error(`Failed to fetch episodes from JKAnime AJAX endpoint. Status: ${response.status}`);
    }

    const episodeData = await response.json();

    const totalEpisodes = parseInt(episodeData.total, 10);

    if (isNaN(totalEpisodes)) {
        throw new Error("Could not parse total number of episodes from JKAnime AJAX response.");
    }

    // Generate the list of episode URLs
    const episodeURLs: string[] = [];
    const baseUrl = url.endsWith("/") ? url : url + "/";
    for (let i = 1; i <= totalEpisodes; i++) {
        episodeURLs.push(`${baseUrl}${i}/`);
    }

    // Fetch all episode details concurrently
    const episodes = await mapWithConcurrency(episodeURLs, loadJkEpisode, 4, progress, signal);

    return {
        episodeCount: totalEpisodes,
        id: anime_id.toString(),
        title: title,
        url: url,
        episodes: episodes,
    };
};

const get_flashwish_url = async (slug: string): Promise<string> => {
    const url = `https://c1.jkplayers.com/d/${slug}/`;
    const response = await rfetch(
        url,
        {
            method: "GET",
            redirect: "follow",
        },
        10,
    );

    if (response.status === 200 && response.url !== url) {
        return response.url;
    }
    return "";
};

export { loadAnimeFlvAnime, loadAnimeFlvEpisode, loadJkAnime, loadJkEpisode, get_flashwish_url, setCloudTargets };
