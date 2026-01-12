import { AsyncLock } from "../utils/lock";
import { getData, setData } from "./storage";

type CloudType = "nz" | "sw" | "st" | "mf" | "vo" | "fm" | "md" | "mp" | "ds";
const CloudMap: Record<CloudType, string> = {
    nz: "Mega",
    st: "Streamtape",
    sw: "Streamwish",
    mf: "Mediafire",
    vo: "VOE",
    fm: "Filemoon",
    md: "Mixdrop",
    mp: "Mp4upload",
    ds: "Doodstream",
};

// --- 1. TYPE DEFINITION & DEFAULTS ---
interface ExtensionConfig {
    concurrentDownloads: number;
    // concurrentScrapes: number;
    cloudPriority: CloudType[];
    cloudScrapeTargets: CloudType[];
    outputFolder: string;
    requestTimeout: number;
    useXDM: boolean;
    autoRefresh: boolean;
    autoRefreshRetries: number;
}

const defaultConfig: ExtensionConfig = {
    concurrentDownloads: 2,
    // concurrentScrapes: 2,
    cloudPriority: ["sw", "nz", "st"],
    cloudScrapeTargets: ["sw", "ds", "fm", "md", "mf", "mp", "st", "vo", "nz"], // Default cloud scrape targets
    outputFolder: "AnimeDownloader",
    requestTimeout: 30,
    useXDM: false,
    autoRefresh: false,
    autoRefreshRetries: 30,
};

const CONFIG_STORAGE_KEY = "extension_config";
const lock = new AsyncLock();

async function getConfig(): Promise<ExtensionConfig> {
    return await lock.withLock(async () => await getData(CONFIG_STORAGE_KEY, defaultConfig));
}

async function setConfig(config: ExtensionConfig): Promise<void> {
    await lock.withLock(async () => await setData(CONFIG_STORAGE_KEY, config));
}

export { ExtensionConfig, CloudType, CloudMap, getConfig, setConfig, defaultConfig };
