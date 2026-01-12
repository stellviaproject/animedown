import { openTab } from "./navigator";
import { sleep } from "./sync";

const visitURL = async (url: string, signal?: AbortSignal): Promise<Document> => {
    let retries = 0;
    while (true) {
        try {
            //Obtener la pagina
            const response = await fetch(url, { signal });
            if (!response.ok) {
                throw new Error("fetch failed");
            }
            const html = await response.text();
            //Parsear la pagina
            const parser = new DOMParser();
            return parser.parseFromString(html, "text/html");
        } catch (error) {
            if (signal?.aborted) {
                throw error;
            }
            if (retries > 3) {
                throw error;
            }
        }
        retries++;
    }
};

const visit = async (url: string, signal?: AbortSignal): Promise<Document> => {
    let doc = await visitURL(url, signal);
    switch (whatError(doc.documentElement.outerHTML)) {
        case AnimeLoaderError.NoRobot: {
            //manejar el bloqueo del captcha abriendo la pagina directamente
            const tab = await openTab(url);
            await tab.waitNavigation();
            let html: string | undefined;
            let err: AnimeLoaderError | null = AnimeLoaderError.NoRobot;
            while (err === AnimeLoaderError.NoRobot) {
                html = await tab.html();
                if (!html) {
                    await sleep(1000);
                    continue;
                }
                err = whatError(html);
                if (err === AnimeLoaderError.NoRobot) {
                    await sleep(1000);
                }
            }
            await tab.close();
            if (err === AnimeLoaderError.NotFound || err === AnimeLoaderError.PageFailed || !html) {
                throw new Error("JkAnime Not Loaded after captcha");
            }
            const parser = new DOMParser();
            return parser.parseFromString(html, "text/html");
        }
        case AnimeLoaderError.NotFound:
        case AnimeLoaderError.PageFailed:
            throw new Error("JkAnime Not Loaded, page not found or failed");
        default:
    }
    return doc;
};

const rfetch = async (input: RequestInfo | URL, init?: RequestInit, retry: number = 3): Promise<Response> => {
    if (retry <= 0) retry = 1;
    let err: Error;
    try {
        const response = await fetch(input, init);
        if (response) {
            return response;
        }
    } catch (error) {
        err = error;
    }
    while (err && retry > 0) {
        try {
            const response = await fetch(input, init);
            if (response) {
                return response;
            }
        } catch (error) {
            err = error;
        } finally {
            retry--;
        }
    }
    throw err;
};

enum AnimeLoaderError {
    NoRobot = "ErrNoRobot",
    NotFound = "ErrNotFound",
    PageFailed = "ErrPageFailed",
}

function whatError(html: string): AnimeLoaderError | null {
    const lowerHtml = html.toLowerCase();

    if (lowerHtml.includes("robot check") || lowerHtml.includes("enable javascript and cookies") || lowerHtml.includes("captcha")) {
        return AnimeLoaderError.NoRobot;
    }

    if (lowerHtml.includes("404") && lowerHtml.includes("not found")) {
        return AnimeLoaderError.NotFound;
    }

    if (html === "") {
        return AnimeLoaderError.PageFailed;
    }

    return null;
}

export { visit, rfetch };
