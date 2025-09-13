import { ExtensionConfig, getConfig, setConfig } from "../models/configuration";
import { Message } from "../utils/interfaces";

const SaveConfigMessage = "save-config"
const LoadConfigMessage = "load-config"

const configListener = async (message: Message<ExtensionConfig>) => {
  if (message.type === LoadConfigMessage) {
    return Promise.resolve(await getConfig())
  }
  if (message.type === SaveConfigMessage && message.value) {
    return Promise.resolve(await setConfig(message.value))
  }
}

const saveConfig = async (config: ExtensionConfig) => {
  await browser.runtime.sendMessage<Message<ExtensionConfig>>({type: LoadConfigMessage, value: config})
}

const loadConfig = async () => {
   return await browser.runtime.sendMessage<Message, ExtensionConfig>({type: LoadConfigMessage })
}

export { saveConfig, loadConfig, configListener }