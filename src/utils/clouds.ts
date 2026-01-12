import { AbortError, AbortOptions, Tab, openTab } from "./navigator";
import { sleep, waitUntil } from "./sync";
import { File } from "megajs";

async function get_streamwish_url(url: string, options: AbortOptions): Promise<{ url: string; referer: string } | undefined> {
    let parsedURL = URL.parse(url);
    if (!parsedURL) {
        throw Error(`error when parsing url: ${url}`);
    }
    let err: Error;
    let tab: Tab;
    try {
        tab = await openTab(url);
    } catch (error) {
        if (error?.message === "AbortError") throw error;
        err = error;
    }
    while (err) {
        try {
            if (options.signal?.aborted) throw new AbortError();
            tab = await openTab(url);
            err = undefined;
        } catch (error) {
            if (error?.message === "AbortError") throw error;
            err = error;
        }
    }
    let retries = 0;
    let hrefs: string[];
    let isFailed = false;
    let hasDownload = false;
    let isDisabled = false;
    let isLoadedEmpty = false;
    let timing = Date.now();
    for (; retries < 10; retries++) {
        if (err) {
            try {
                await tab.navigate(url, options);
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
        }
        try {
            await tab.waitNavigation(options);
        } catch (error) {
            if (error?.message === "AbortError") throw error;
            err = error;
            continue;
        }
        while (!hasDownload && !isFailed && !isDisabled && !isLoadedEmpty && !err) {
            try {
                hasDownload = await tab.evaluate("document.querySelector('.downloadv a') !== null", options);
                isLoadedEmpty = await tab.evaluate("document.querySelector('.downloadv') !== null", options);
                isFailed = await tab.evaluate("document.querySelector('.alert-danger') !== null", options);
                isDisabled = await tab.evaluate(
                    `(function(){
					const elem = document.querySelector('div.overdiv');
					if (elem) {
						return elem.innerHTML.includes('disabled')
					}
					return false
				})()`,
                    options,
                );
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
            await sleep(1000);
        }
        if (err) {
            continue;
        }
        if (hasDownload) {
            try {
                hrefs = await tab.evaluate(`Array.from(document.querySelectorAll(".downloadv a")).map(a => a.getAttribute("href"))`, options);
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
            if (err) {
                continue;
            }
            break;
        }
        if (isFailed || isDisabled) {
            tab.close();
            throw new Error("failed streamwish");
        }
        if (isLoadedEmpty) {
            tab.close();
            throw new Error("empty streamwish");
        }
        retries++;
    }
    if (err) {
        tab.close();
        throw err;
    }
    //Generar origin de streamwish
    let origin = `${parsedURL.protocol}//${parsedURL.host}`;
    let links: string[] = [];
    for (const h of hrefs) {
        if (h.startsWith("/")) {
            links.push(`${origin}${h}`);
        }
    }
    if (links.length == 0) {
        if (tab) {
            tab.close();
        }
        return;
    }
    let target: string;
    if (links.length == 1) {
        target = links[0];
    } else {
        for (const l of links) {
            if (l.endsWith("_l")) {
                target = l;
            } else if (l.endsWith("_n") && !target) {
                target = l;
            }
        }
    }
    if (!target) {
        if (tab) {
            tab.close();
        }
        return;
    }
    await waitUntil(timing, 5000);
    try {
        await tab.navigate(target, options);
        err = undefined;
    } catch (error) {
        if (error?.message === "AbortError") throw error;
        err = error;
    }
    retries = 0;
    while (err && retries < 10) {
        try {
            await tab.navigate(target, options);
            err = undefined;
        } catch (error) {
            if (error?.message === "AbortError") throw error;
            err = error;
        }
    }
    let loadTime = 10000;
    for (let i = 0; i < 30; i++) {
        timing = Date.now();
        if (err) {
            try {
                await tab.navigate(target, options);
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
        }
        try {
            await tab.waitNavigation(options);
        } catch (error) {
            if (error?.message === "AbortError") throw error;
            err = error;
            continue;
        }
        let statusVisible: boolean = false,
            isCompleted: boolean = false;
        let now = Date.now();
        let loadedTime: number;
        while (!statusVisible && since(now) <= 31000 && !err) {
            try {
                statusVisible = await tab.evaluate(`document.querySelector('.grecaptcha-logo iframe[title="reCAPTCHA"]') !== null`, options);
                isCompleted = await getIsCompleted(tab, options);
                if (isCompleted) {
                    if (!loadedTime) {
                        loadedTime = Date.now();
                    } else if (since(loadedTime) > 5000) {
                        throw new Error("recaptcha not loaded");
                    }
                }
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
            await sleep(1000);
        }
        await waitUntil(timing, 1000);
        if (err) {
            continue;
        }
        timing = Date.now();
        loadTime += 1000;
        let hasButton: boolean = false;
        now = Date.now();
        while (!hasButton && since(now) < 31000 && !err) {
            try {
                hasButton = await tab.evaluate("document.querySelector('button.g-recaptcha') !== null", options);
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
            await sleep(1000);
        }
        if (err) {
            continue;
        }
        if (!hasButton) {
            err = new Error("Error button not found");
            continue;
        }
        let clicks: number = 0;
        while (clicks < 10) {
            try {
                await tab.evaluate(`(()=>{document.querySelector("button.g-recaptcha")?.click()})()`, options);
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
            await sleep(loadTime);
            now = Date.now();
            while (hasButton && since(now) < 31000 && !err) {
                try {
                    hasButton = await tab.evaluate("document.querySelector('#button.g-recaptcha') !== null", options);
                    err = undefined;
                } catch (error) {
                    if (error?.message === "AbortError") throw error;
                    err = error;
                }
                await sleep(1000);
            }
            if (err || !hasButton) {
                break;
            }
            if (hasButton && since(now) > 31000) {
                clicks++;
            } else {
                break;
            }
        }
        await waitUntil(timing, 1000);
        if (err) {
            continue;
        }
        if (hasButton) {
            err = new Error("Error button not found");
            continue;
        }
        let j: number = 0;
        let hasDanger: boolean = false,
            hasFinalLink: boolean = false;
        now = Date.now();
        while (!hasDanger && !hasFinalLink && since(now) < 11000 && !err) {
            try {
                hasDanger = await tab.evaluate(`document.querySelector(".text-danger") !== null`, options);
                hasFinalLink = await tab.evaluate(
                    `(function(){
				let anchor = document.querySelector("a.btn")
				if (anchor) {
					return anchor.getAttribute("href")
				}
					return null
				})() !== null`,
                    options,
                );
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
            await sleep(1000);
            j++;
        }
        if (err) {
            continue;
        }
        if (hasFinalLink) {
            let finalLink: string, referer: string;
            try {
                finalLink = await tab.evaluate(`document.querySelector("a.btn").getAttribute("href")`, options);
                referer = await tab.evaluate(`window.location.href`, options);
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
            }
            await sleep(1000);
            if (err) {
                continue;
            }
            if (tab) {
                tab.close();
            }
            return { url: finalLink, referer };
        } else {
            err = new Error("Error link not found");
        }
    }
    if (tab) {
        tab.close();
    }
    return;
}

async function getIsCompleted(tab: Tab, options: AbortOptions): Promise<boolean> {
    return "complete" === (await tab.evaluate<string | undefined>("document.readyState", options));
}

function since(time: number): number {
    return Date.now() - time;
}

async function get_streamtape_url(url: string, options: AbortOptions): Promise<string | undefined> {
    let err: Error;
    let tab: Tab;
    try {
        tab = await openTab(url);
    } catch (error) {
        err = error;
    }
    while (err) {
        try {
            tab = await openTab(url);
            err = undefined;
        } catch (error) {
            err = error;
        }
    }
    let result: string;
    let retries: number = 0;
    while (retries < 10) {
        try {
            await tab.waitNavigation(options);
        } catch (error) {
            if (error?.message === "AbortError") throw error;
            err = error;
            continue;
        }
        let hasLink: boolean = false;
        let videNotFound: boolean = false;
        let now: number = Date.now();
        while (!hasLink && !result && since(now) < 30000 && !err) {
            try {
                hasLink = await tab.evaluate(
                    `(()=>{
            const queries = ['#norobotlink', '#captchalink', '#ideoooolink', '#botlink']
            for (const query of queries) {
              if (document.querySelector(query)) {
                return true
              }
            }
            if (document.querySelector('video')?.attributes['src']?.value) {
              return true
            }
            return false
          })()`,
                    options,
                );
                videNotFound = await tab.evaluate("document.querySelector('h1.white') !== null && document.querySelector('h1.white').innerHTML.includes('Video not found!')", options);
                if (hasLink) {
                    result = await tab.evaluate(
                        `(()=>{
            const queries = ['#norobotlink', '#captchalink', '#ideoooolink', '#botlink']
            for (const query of queries) {
              const element = document.querySelector(query)
              if (element) {
                return element.innerHTML
              }
            }
            const src = document.querySelector('video').attributes['src'].value
            if (src) {
              return src
            }
            return null
          })()`,
                        options,
                    );
                }
                err = undefined;
            } catch (error) {
                if (error?.message === "AbortError") throw error;
                err = error;
                await sleep(1000);
            }
        }
        if (err) {
            continue;
        }
        if (result) {
            result = result.trim();
            if (result === "") {
                tab.close();
                throw new Error("streamtape content not found");
            }
            break;
        }
        retries++;
    }
    tab.close();
    return normalizeStreamtapeURL(result);
}

function normalizeStreamtapeURL(input: string): string {
    if (input.startsWith("//")) {
        input = `http:${input}`;
    }
    return input.replaceAll("&amp;", "&");
}

async function checkup_api_mega(url: string): Promise<boolean> {
    const file = File.fromURL(url);
    await file.loadAttributes();
    return file ? true : false;
}

function is_streamwish_domain(url: string): boolean {
    const domains = ["streamwish.com", "streamhg.com", "habetar.com", "hgplaycdn.com", "yuguaab.com", "flaswish.com"];
    try {
        const hostname = new URL(url).hostname;
        for (const domain of domains) {
            if (hostname.endsWith(domain)) {
                return true;
            }
        }
    } catch (e) {
        return false;
    }
    return false;
}

export { get_streamwish_url, checkup_api_mega, get_streamtape_url, is_streamwish_domain };
