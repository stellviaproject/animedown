import { Message } from "./utils/interfaces";
import { configListener } from "./listeners/configuration_listener";
import { sourceListener } from "./listeners/source_listener";
import { ExtensionConfig, getConfig } from "./models/configuration";
import { savedListener } from "./listeners/saved_listeners";
import { downloadListener, onStartReset as onStartResetDownload } from "./listeners/download_listeners";
import { scrappeListener, onStartReset as onStartResetScrapping } from "./listeners/scrape_listeners";
import { setCloudTargets } from "./utils/anime_loaders";

async function onStartUp() {
    onStartResetDownload();
    onStartResetScrapping();
    const config = await getConfig();
    setCloudTargets(config.cloudScrapeTargets);
}

onStartUp();

browser.runtime.onMessage.addListener(async (message, sender) => {
    if (message.type === "UPDATE_CONFIG" && message.payload) {
        setCloudTargets(message.payload.cloudScrapeTargets);
        return true; // Indicate that the message was handled
    }

    let config = await configListener(<Message<ExtensionConfig>>message);
    if (config) {
        return config;
    }
    let source = await sourceListener(<Message>message, sender);
    if (source) {
        return source;
    }
    let saved = await savedListener(<Message<any>>message, sender);
    if (saved) {
        return saved;
    }
    let scrappe = await scrappeListener(<Message<any>>message);
    if (scrappe) {
        return scrappe;
    }
    let download = await downloadListener(<Message<any>>message);
    if (download) {
        return download;
    }
});
