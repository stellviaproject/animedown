import { AnimeSource, EpisodeSource, getSavedSources, deleteSavedSources } from "../models/source";
import { Message } from "../utils/interfaces";

const GetSavedSourcesMessage = "GetSavedSourcesMessage";
const DeleteSavedSourcesMessage = "DeleteSavedSourcesMessage";
const SavedSourcesChanged = "SavedSourcesChanged";
const StateChanged = "StateChanged"

async function sendSavedStateChanged(sender: browser.runtime.MessageSender) {
    const isTab = sender.url?.includes('?context=tab');
    if (!isTab) {
        browser.runtime.sendMessage({ type: SavedSourcesChanged }).catch(() => { });
    }
}

const savedListener = async (message: Message<Set<string | number>>, sender: browser.runtime.MessageSender) => {
    if (message.type === GetSavedSourcesMessage) {
        return await getSavedSources();
    }
    if (message.type === DeleteSavedSourcesMessage) {
        await deleteSavedSources(message.value);
        await sendSavedStateChanged(sender);
        return true;
    }
    if (message.type === StateChanged) {
        await sendSavedStateChanged(sender);
        return true;
    }
};

const getSavedSourcesFromListener = async (): Promise<(AnimeSource | EpisodeSource)[]> => {
    return await browser.runtime.sendMessage({ type: GetSavedSourcesMessage });
};

const deleteSavedSourcesFromListener = async (ids: Set<string | number>): Promise<void> => {
    await browser.runtime.sendMessage({ type: DeleteSavedSourcesMessage, value: ids });
};

const listenSavedSourcesChanges = (callback: () => void): (() => void) => {
    const listener = (message: Message) => {
        if (message.type === SavedSourcesChanged) {
            callback();
        }
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
};

export { savedListener, getSavedSourcesFromListener, deleteSavedSourcesFromListener, listenSavedSourcesChanges, sendSavedStateChanged };
