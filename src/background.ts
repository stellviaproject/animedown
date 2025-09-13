import { Message } from './utils/interfaces';
import {configListener} from "./listeners/configuration_listener"
import { sourceListener } from "./listeners/source_listener"
import { ExtensionConfig } from './models/configuration';
import { savedListener } from './listeners/saved_listeners';
import { downloadListener } from './listeners/download_listeners';
import { scrappeListener } from './listeners/scrape_listeners';


browser.runtime.onMessage.addListener(async (message, sender)=>{
  let config = await configListener(<Message<ExtensionConfig>>message)
  if (config) {
    return config
  }
  let source = await sourceListener(<Message>message, sender)
  if (source) {
    return source
  }
  let saved = await savedListener(<Message<any>>message, sender)
  if (saved) {
    return saved
  }
  let scrappe = await scrappeListener(<Message<any>>message)
  if (scrappe) {
    return scrappe
  }
  let download = await downloadListener(<Message<any>>message)
  if (download) {
    return download
  }
})