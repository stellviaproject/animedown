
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
}

const defaultConfig: ExtensionConfig = {
  concurrentDownloads: 2,
  // concurrentScrapes: 2,
  cloudPriority: ['sw', 'nz', 'st'],
  outputFolder: 'AnimeDownloader',
  requestTimeout: 30,
};

const CONFIG_STORAGE_KEY = 'extension_config';

async function getConfig(): Promise<ExtensionConfig> {
  return await getData(CONFIG_STORAGE_KEY, defaultConfig)
}

async function setConfig(config:ExtensionConfig):Promise<void> {
  await setData(CONFIG_STORAGE_KEY, config)
}

export { ExtensionConfig, CloudType, CloudMap, getConfig, setConfig, defaultConfig }