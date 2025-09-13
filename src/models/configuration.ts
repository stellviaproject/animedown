
import { AsyncLock } from "../utils/lock";
import { getData, setData } from "./storage";

type CloudType = 'nz' | 'sw' | 'st'
const CloudMap: Record<CloudType, string> = {
  'nz': 'Mega',
  'st': 'Streamtape',
  'sw': 'Streamwish'
}

// --- 1. TYPE DEFINITION & DEFAULTS ---
interface ExtensionConfig {
  concurrentDownloads: number;
  // concurrentScrapes: number;
  cloudPriority: CloudType[];
  outputFolder: string;
  requestTimeout: number;
  useXDM: boolean;
}

const defaultConfig: ExtensionConfig = {
  concurrentDownloads: 2,
  // concurrentScrapes: 2,
  cloudPriority: ['sw', 'nz', 'st'],
  outputFolder: 'AnimeDownloader',
  requestTimeout: 30,
  useXDM: false,
};

const CONFIG_STORAGE_KEY = 'extension_config';
const lock = new AsyncLock()

async function getConfig(): Promise<ExtensionConfig> {
  return await lock.withLock(async () => await getData(CONFIG_STORAGE_KEY, defaultConfig))
}

async function setConfig(config: ExtensionConfig): Promise<void> {
  await lock.withLock(async () => await setData(CONFIG_STORAGE_KEY, config))
}

export { ExtensionConfig, CloudType, CloudMap, getConfig, setConfig, defaultConfig }