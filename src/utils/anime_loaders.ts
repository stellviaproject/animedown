import { AnimeSource, Cloud, EpisodeSource } from "../models/source";
import { EmbedCollection, Progress } from "./interfaces";
import { visitURL } from "./scrapping";

async function mapWithConcurrency<T, R>(
  items: T[],
  mapper: (item: T, signal?: AbortSignal) => Promise<R>,
  concurrency: number,
  progress: (p: Progress) => Promise<void>,
  signal?: AbortSignal
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let itemIndex = 0;

  const worker = async () => {
    while (itemIndex < items.length) {
      if(signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      progress({progress: itemIndex, total: items.length})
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

function extract<T>(lines: string[], index: number, start: string = '['): T {
  return JSON.parse(lines[index].substring(lines[index].indexOf(start) + start.length - 1, lines[index].length - 1).trim())
}

const loadAnimeFlvEpisode = async (url: string, signal?: AbortSignal): Promise<EpisodeSource> => {
  const clouds: Cloud[] = []
  const ep_doc = await visitURL(url, signal)
  const lines = [...ep_doc.querySelectorAll('script')]
    .find(script => script.innerHTML.includes('var videos = {'))
    .innerHTML.split('\n')
  const id = extract<number>(lines, 2, "var episode_id = ")
  const n = extract<number>(lines, 3, "var episode_number = ")
  const title = ep_doc.querySelector("h1.Title").innerHTML.trim()
  const videos = extract<EmbedCollection>(lines, 8, '{')
  const sub = videos.SUB
  for (const server of sub) {
    const url = server.url || server.code
    if (!url)
      continue;
    switch (server.server) {
      case 'mega':
        clouds.push({
          id: 'nz',
          name: 'Mega',
          url,
        })
        break
      case 'sw':
        clouds.push({
          id: 'sw',
          name: 'Streamwish',
          url: url.replace('/e/', '/f/'),
        })
        break
      case 'stape':
        clouds.push({
          id: 'st',
          name: 'Streamtape',
          url,
        })
        break
      default:
    }
  }
  return {
    id: id,
    number: n,
    title: title,
    url: url,
    clouds,
    status: 'pending'
  }
}

const loadAnimeFlvAnime = async (url: string, progress: (p: Progress) => Promise<void>, signal?: AbortSignal): Promise<AnimeSource> => {
  const doc = await visitURL(url, signal)
  //Extraer la informacion
  const lines = [...doc.querySelectorAll('script')]
    .find(script => script.innerHTML.includes('var anime_info'))
    .innerHTML.split('\n')
  const anime_info = extract<Array<string>>(lines, 1)
  const episodes_info = extract<Array<Array<number>>>(lines, 2)

  const episodeURLs = episodes_info.map(ep_info => `${url.replace('/anime/', '/ver/')}-${ep_info[0]}`);

  const episodes = await mapWithConcurrency(episodeURLs, loadAnimeFlvEpisode, 4, progress, signal);

  return {
    episodeCount: episodes_info.length,
    id: anime_info[0],
    title: anime_info[1],
    url: url,
    episodes,
  }
}

export { loadAnimeFlvAnime, loadAnimeFlvEpisode }