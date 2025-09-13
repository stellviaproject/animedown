

const visitURL = async (url: string, signal?: AbortSignal): Promise<Document> => {
  let retries = 0
  while (true) {
    try {
      //Obtener la pagina
      const response = await fetch(url, { signal })
      if (!response.ok) {
        throw new Error('fetch failed')
      }
      const html = await response.text()
      //Parsear la pagina
      const parser = new DOMParser()
      return parser.parseFromString(html, 'text/html')
    } catch (error) {
      if (signal?.aborted) {
        throw error
      }
      if (retries > 3) {
        throw error
      }
    }
    retries++
  }
}

export {visitURL}