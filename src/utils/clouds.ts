
import { AbortError, AbortOptions, Tab, openTab } from "./navigator";
import { sleep, waitUntil } from "./sync";

async function get_streamwish_url(url: string, options: AbortOptions): Promise<{ url: string, referer: string } | undefined> {
  let parsedURL = URL.parse(url)
  if (!parsedURL) {
    throw Error(`error when parsing url: ${url}`)
  }
  let err: Error
  let tab: Tab
  try {
    tab = await openTab(url)
  } catch (error) {
    if (error?.message === 'AbortError') throw error;
    err = error
  }
  while (err) {
    try {
      if (options.signal?.aborted) throw new AbortError()
      tab = await openTab(url)
      err = undefined
    } catch (error) {
      if (error?.message === 'AbortError') throw error;
      err = error
    }
  }
  let retries = 0
  let hrefs: string[]
  let isFailed = false
  let hasDownload = false
  let isDisabled = false
  let isLoadedEmpty = false
  let timing = Date.now()
  for (; retries < 10; retries++) {
    if (err) {
      try {
        await tab.navigate(url, options)
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
    }
    try {
      await tab.waitNavigation(options)
    } catch (error) {
      if (error?.message === 'AbortError') throw error;
      err = error
      continue
    }
    while (!hasDownload && !isFailed && !isDisabled && !isLoadedEmpty && !err) {
      try {
        hasDownload = await tab.evaluate("document.querySelector('.downloadv a') !== null", options)
        isLoadedEmpty = await tab.evaluate("document.querySelector('.downloadv') !== null", options)
        isFailed = await tab.evaluate("document.querySelector('.alert-danger') !== null", options)
        isDisabled = await tab.evaluate(`(function(){
					const elem = document.querySelector('div.overdiv');
					if (elem) {
						return elem.innerHTML.includes('disabled')
					}
					return false
				})()`, options)
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
      await sleep(1000)
    }
    if (err) {
      continue
    }
    if (hasDownload) {
      try {
        hrefs = await tab.evaluate(`Array.from(document.querySelectorAll(".downloadv a")).map(a => a.getAttribute("href"))`, options)
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
      if (err) {
        continue
      }
      break
    }
    if (isFailed || isDisabled) {
      throw new Error("failed streamwish")
    }
    if (isLoadedEmpty) {
      throw new Error("empty streamwish")
    }
    retries++
  }
  if (err) {
    throw err
  }
  //Generar origin de streamwish
  let origin = `${parsedURL.protocol}//${parsedURL.host}`
  let links: string[] = []
  for (const h of hrefs) {
    if (h.startsWith("/")) {
      links.push(`${origin}${h}`)
    }
  }
  if (links.length == 0) {
    if (tab) {
      tab.close()
    }
    return
  }
  let target: string
  if (links.length == 1) {
    target = links[0]
  } else {
    for (const l of links) {
      if (l.endsWith("_l")) {
        target = l
      } else if (l.endsWith("_n") && !target) {
        target = l
      }
    }
  }
  if (!target) {
    if (tab) {
      tab.close()
    }
    return
  }
  await waitUntil(timing, 5000)
  try {
    await tab.navigate(target, options)
    err = undefined
  } catch (error) {
    if (error?.message === 'AbortError') throw error;
    err = error
  }
  retries = 0
  while (err && retries < 10) {
    try {
      await tab.navigate(target, options)
      err = undefined
    } catch (error) {
      if (error?.message === 'AbortError') throw error;
      err = error
    }
  }
  let loadTime = 10000
  for (let i = 0; i < 30; i++) {
    timing = Date.now()
    if (err) {
      try {
        await tab.navigate(target, options)
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
    }
    try {
      await tab.waitNavigation(options)
    } catch (error) {
      if (error?.message === 'AbortError') throw error;
      err = error
      continue
    }
    let statusVisible: boolean = false, isCompleted: boolean = false
    let now = Date.now()
    let loadedTime: number
    while (!statusVisible && since(now) <= 31000 && !err) {
      try {
        statusVisible = await tab.evaluate(`document.querySelector('.grecaptcha-logo iframe[title="reCAPTCHA"]') !== null`, options)
        isCompleted = await getIsCompleted(tab, options)
        if (isCompleted) {
          if (!loadedTime) {
            loadedTime = Date.now()
          } else if (since(loadedTime) > 5000) {
            throw new Error("recaptcha not loaded")
          }
        }
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
      await sleep(1000)
    }
    await waitUntil(timing, 1000)
    if (err) {
      continue
    }
    timing = Date.now()
    loadTime += 1000
    let hasButton: boolean = false
    now = Date.now()
    while (!hasButton && since(now) < 31000 && !err) {
      try {
        hasButton = await tab.evaluate("document.querySelector('button.g-recaptcha') !== null", options)
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
      await sleep(1000)
    }
    if (err) {
      continue
    }
    if (!hasButton) {
      err = new Error("Error button not found")
      continue
    }
    let clicks: number = 0
    while (clicks < 10) {
      try {
        await tab.evaluate(`(()=>{document.querySelector("button.g-recaptcha")?.click()})()`, options)
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
      await sleep(loadTime)
      now = Date.now()
      while (hasButton && since(now) < 31000 && !err) {
        try {
          hasButton = await tab.evaluate("document.querySelector('#button.g-recaptcha') !== null", options)
          err = undefined
        } catch (error) {
          if (error?.message === 'AbortError') throw error;
          err = error
        }
        await sleep(1000)
      }
      if (err || !hasButton) {
        break
      }
      if (hasButton && since(now) > 31000) {
        clicks++
      } else {
        break
      }
    }
    await waitUntil(timing, 1000)
    if (err) {
      continue
    }
    if (hasButton) {
      err = new Error("Error button not found")
      continue
    }
    let j: number = 0
    let hasDanger: boolean = false, hasFinalLink: boolean = false
    now = Date.now()
    while ((!hasDanger && !hasFinalLink) && since(now) < 11000 && !err) {
      try {
        hasDanger = await tab.evaluate(`document.querySelector(".text-danger") !== null`, options)
        hasFinalLink = await tab.evaluate(`(function(){
				let anchor = document.querySelector("a.btn")
				if (anchor) {
					return anchor.getAttribute("href")
				}
					return null
				})() !== null`, options)
        err = undefined
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
      await sleep(1000)
      j++
    }
    if (err) {
      continue
    }
    if (hasFinalLink) {
      let finalLink: string, referer: string
      try {
        finalLink = await tab.evaluate(`document.querySelector("a.btn").getAttribute("href")`, options)
        referer = await tab.evaluate(`window.location.href`, options)
      } catch (error) {
        if (error?.message === 'AbortError') throw error;
        err = error
      }
      await sleep(1000)
      if (err) {
        continue
      }
      if (tab) {
        tab.close()
      }
      return { url: finalLink, referer }
    } else {
      err = new Error("Error link not found")
    }
  }
  if (tab) {
    tab.close()
  }
  return
}

async function getIsCompleted(tab: Tab, options: AbortOptions): Promise<boolean> {
  return "complete" === await tab.evaluate<string | undefined>("document.readyState", options)
}

function since(time: number): number {
  return Date.now() - time
}

async function get_streamtape_url(url: string, options: AbortOptions): Promise<string | undefined> {
  let err: Error
  let tab: Tab
  try {
    tab = await openTab(url)
  } catch (error) {
    err = error
  }
  while (err) {
    try {
      tab = await openTab(url)
      err = undefined
    } catch (error) {
      err = error
    }
  }
  let result: string
  let retries: number = 0
  while (retries < 10) {
    try {
      await tab.waitNavigation(options)
    } catch (error) {
      if (error?.message === 'AbortError') throw error;
      err = error
      continue
    }
    let hasLink: boolean = false
    let videNotFound: boolean = false
    let now: number = Date.now()
    while (!hasLink && !result && since(now) < 30000 && !err) {
      await setTimeout(async () => {
        try {
          hasLink = await tab.evaluate("document.querySelector('#botlink') !== null", options)
          videNotFound = await tab.evaluate("document.querySelector('h1.white') !== null && document.querySelector('h1.white').innerHTML.includes('Video not found!')", options)
          if (hasLink) {
            result = await tab.evaluate("document.querySelector('#botlink').innerHTML", options)
          }
          err = undefined
        } catch (error) {
          if (error?.message === 'AbortError') throw error;
          err = error
        }
      }, 1000)
    }
    if (err) {
      continue
    }
    if (result) {
      result = result.trim()
      if (result === "") {
        throw new Error("streamtape content not found")
      }
      break
    }
    retries++
  }
  return normalizeStreamtapeURL(result)
}

function normalizeStreamtapeURL(input: string): string {
  if (input.startsWith("//")) {
    input = `http:${input}`
  }
  return input.replace("&amp;", "&")
}

async function checkup_api_mega(url: string): Promise<boolean> {
  // 1. Extract the file ID from the URL.
  const fileIdMatch = url.match(/\/file\/([a-zA-Z0-9]+)/);
  if (!fileIdMatch || !fileIdMatch[1]) {
    console.error("Invalid Mega URL format. Could not extract file ID.", url);
    return false;
  }
  const fileId = fileIdMatch[1];

  // 2. Construct the request for Mega's API.
  const apiUrl = 'https://g.api.mega.co.nz/cs';
  const requestBody = [{ a: 'g', p: fileId }];

  try {
    // 3. Make the API request.
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      // If response is not 2xx, treat as an error.
      console.error(`Mega API request failed with status: ${response.status}`);
      return false;
    }

    // 4. Process the response.
    const data = await response.json();

    // Mega returns an array. If the file exists, the first element is an object with file attributes.
    // If it doesn't exist, it returns a numeric error code (e.g., -11 for not found).
    if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
      return true; // File exists
    } else {
      console.log(`Mega file not found or error code received:`, data);
      return false; // File does not exist or API returned an error code
    }
  } catch (error) {
    console.error("An error occurred while checking the Mega URL:", error);
    return false;
  }
}

export { get_streamwish_url, checkup_api_mega, get_streamtape_url }