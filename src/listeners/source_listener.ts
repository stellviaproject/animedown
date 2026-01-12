import { AnimeSource, EpisodeSource, getSource, PageInfo, PageType, RecognitionStatus, setSource, SourceCheckers, addSavedSource } from "../models/source";
import { loadAnimeFlvAnime, loadAnimeFlvEpisode, loadJkAnime, loadJkEpisode } from "../utils/anime_loaders";
import { Message, Progress } from "../utils/interfaces";
import { sendSavedStateChanged } from "./saved_listeners";

const PageStatusMessage = "GetPageStatusMessage";
const PageInfoMessage = "GetPageInfoMessage";
const PageWillLoad = "GetPageWillLoad";
const PageInfoProgressMessage = "GetPageInfoProgressMessage";
const AddSavedSourceMessage = "AddSavedSourceMessage";
const StateChanged = "StateChanged";

let scrapingController: AbortController | null = null;
let sourcePromise: Promise<PageInfo> = null;
let lastURL: string | null = null;

async function sendSourceStateChanged(sender: browser.runtime.MessageSender) {
    const isTab = sender.url?.includes("?context=tab");
    if (!isTab) {
        browser.runtime.sendMessage({ type: StateChanged }).catch(() => {});
    }
}

const sourceListener = async (message: Message, sender: browser.runtime.MessageSender) => {
    if (message.type === PageStatusMessage) {
        const url = await pageURL();
        sendSourceStateChanged(sender);
        if (!url) {
            return Promise.resolve<RecognitionStatus>("unrecognized");
        }
        const isRecognized = Object.values(SourceCheckers).some((checker) => checker(url));
        return Promise.resolve<RecognitionStatus>(isRecognized ? "recognized" : "unrecognized");
    }
    if (message.type === PageInfoMessage) {
        let url = await pageURL();
        sendSourceStateChanged(sender);
        if (!url) {
            return Promise.resolve<PageInfo>({ status: "unrecognized" });
        }
        //Si la ultima url es la misma entonces ya hay scrapping en curso
        if (sourcePromise && lastURL === url) {
            return Promise.resolve<PageInfo>(await sourcePromise); //devolver el mismo resultado
        }
        lastURL = url; //establecer url actual como la ultima
        sourcePromise = scrapeSource(url);
        const result = await sourcePromise;
        if (!result) return;
        return Promise.resolve<PageInfo>(result);
    }
    if (message.type === PageWillLoad) {
        let url = await pageURL();
        if (!url) {
            return Promise.resolve<boolean>(false);
        }
        //Si la ultima url es la misma entonces no va a cargar
        return Promise.resolve<boolean>(sourcePromise && (!lastURL || lastURL !== url));
    }
    if (message.type === AddSavedSourceMessage) {
        await addSavedSource(message.value);
        await sendSourceStateChanged(sender);
        await sendSavedStateChanged(sender);
        return Promise.resolve(true);
    }
};

async function pageURL(): Promise<string | null> {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    let url = tabs[0]?.url;
    if (!url || !tabs[0]) {
        return null;
    }
    const extensionBaseURL = browser.runtime.getURL("");
    if (url.startsWith(extensionBaseURL)) {
        if (lastURL) {
            url = lastURL;
        } else {
            return null;
        }
    }
    return url;
}

async function scrapeSource(url: string): Promise<PageInfo> {
    //Si hay scrapping en curso abortar
    if (scrapingController) {
        scrapingController.abort();
    }
    //tratar de obtener scrapping cache
    let source = await getSource();
    if (source && source.url === url) {
        return {
            status: "recognized",
            pageType: "episodes" in source ? "anime" : "episode",
            animeSource: "episodes" in source ? (source as AnimeSource) : undefined,
            episodeSource: !("episodes" in source) ? (source as EpisodeSource) : undefined,
        };
    }
    //permite que la nueva tarea aborte
    scrapingController = new AbortController();
    const signal = scrapingController.signal;
    try {
        if (SourceCheckers.animeflv(url)) {
            if (url.includes("/anime/")) {
                source = await loadAnimeFlvAnime(
                    url,
                    async (p) => {
                        try {
                            await browser.runtime.sendMessage<Message<Progress>>({ type: PageInfoProgressMessage, value: p });
                        } catch (err) {}
                    },
                    signal,
                );
                await setSource(source);
                // if (!isTab) {
                //   await browser.runtime.sendMessage({ type: StateChanged });
                // }
                return {
                    status: "recognized",
                    pageType: "anime",
                    animeSource: <AnimeSource>source,
                };
            } else if (url.includes("/ver/")) {
                source = await loadAnimeFlvEpisode(url, signal);
                await setSource(source);
                // if (!isTab) {
                //   await browser.runtime.sendMessage({ type: StateChanged });
                // }
                return {
                    status: "recognized",
                    pageType: "episode",
                    episodeSource: <EpisodeSource>source,
                };
            }
        } else if (SourceCheckers.jkanime(url)) {
            const urlObj = new URL(url);
            const pathname = urlObj.pathname;
            const slugEpisode = /^\/[a-zA-Z0-9\-]+\/\d+\/?$/;
            const slugAnime = /^\/[a-zA-Z0-9\-]+\/?$/;
            //"https://jkanime.net/jidou-hanbaiki-ni-umarekawatta-ore-wa-meikyuu-wo-samayou/4"
            if (slugEpisode.test(pathname)) {
                source = await loadJkEpisode(url, signal);
                await setSource(source);
                // if (!isTab) {
                //   await browser.runtime.sendMessage({ type: StateChanged });
                // }
                return {
                    status: "recognized",
                    pageType: "episode",
                    episodeSource: <EpisodeSource>source,
                };
            }
            if (slugAnime.test(pathname)) {
                source = await loadJkAnime(
                    url,
                    async (p) => {
                        try {
                            await browser.runtime.sendMessage<Message<Progress>>({ type: PageInfoProgressMessage, value: p });
                        } catch (err) {}
                    },
                    signal,
                );
                await setSource(source);
                // if (!isTab) {
                //   await browser.runtime.sendMessage({ type: StateChanged });
                // }
                return {
                    status: "recognized",
                    pageType: "anime",
                    animeSource: <AnimeSource>source,
                };
            }
            if (slugEpisode.test(url)) {
                source = await loadJkEpisode(url, signal);
                await setSource(source);
                // if (!isTab) {
                //   await browser.runtime.sendMessage({ type: StateChanged });
                // }
                return {
                    status: "recognized",
                    pageType: "episode",
                    episodeSource: <EpisodeSource>source,
                };
            }
        }
        return { status: "unrecognized" };
    } catch (error) {
        if (error?.name === "AbortError") {
            // Operation was cancelled, do nothing.
            return null;
        }
        return { status: "failed" };
    } finally {
        scrapingController = null;
    }
}

const getRecognizitionStatus = async () => {
    return await browser.runtime.sendMessage<Message, RecognitionStatus>({ type: PageStatusMessage });
};

const getPageInfo = async () => {
    return await browser.runtime.sendMessage<Message, PageInfo>({ type: PageInfoMessage });
};

const getWillLoading = async () => {
    return await browser.runtime.sendMessage<Message, boolean>({ type: PageWillLoad });
};

const addSavedSourceFromListener = async (source: AnimeSource | EpisodeSource) => {
    return await browser.runtime.sendMessage<Message, PageInfo>({ type: AddSavedSourceMessage, value: source });
};

const listenPageInfoProgress = (progress: (p: Progress) => Promise<void>): (() => void) => {
    const listener = (message: Message<Progress>) => {
        if (message.type === PageInfoProgressMessage) {
            progress(message.value);
        }
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
};

export { sourceListener, getPageInfo, getWillLoading, getRecognizitionStatus, listenPageInfoProgress, addSavedSourceFromListener };
