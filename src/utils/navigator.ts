import { sleep } from "./sync";

class AbortError extends DOMException {
    constructor(message = "Aborted") {
        super(message, "AbortError");
    }
}

async function grantPermission(tabId: number) {
    const tab = await browser.tabs.get(tabId);
    const url = tab.url;
    if (!url) {
        return;
    }
    const hasPermission = await browser.permissions.contains({ origins: [url] });
    if (!hasPermission) {
        const isGranted = await browser.permissions.request({ origins: [url] });
        if (!isGranted) {
            throw new Error("Missing host permission for the tab");
        }
    }
}

interface AbortOptions {
    signal?: AbortSignal;
}

interface Tab {
    html(options?: AbortOptions): Promise<string>;
    evaluate<T>(script: string, options?: AbortOptions): Promise<T>;
    execute<T>(file: string, options?: AbortOptions): Promise<T>;
    waitSelector(selector: string, options?: AbortOptions & { timeout?: number }): Promise<void>;
    waitNavigation(options?: AbortOptions & { timeout?: number }): Promise<void>;
    reload(options?: AbortOptions): Promise<void>;
    navigate(url: string, options?: AbortOptions & { active?: boolean }): Promise<void>;
    close(): Promise<void>;
    cookies(): Promise<browser.cookies.Cookie[]>;
    get url(): string;
    get id(): number;
}

async function openTab(url: string, active: boolean = false): Promise<Tab> {
    const tab = await browser.tabs.create({ url, active });
    await sleep(500)
    if (tab.id) {
        const newTab = new _Tab(tab.id, url);
        try {
            await newTab.waitNavigation(); // Wait for the tab to finish loading initially
        } catch (error) {
            //ignore waitNavigation timeout
        }
        try {
            await newTab.evaluate(`console.log("hello tab ${tab.id}!!!")`);
            return newTab;
        } catch (error) {
            newTab.close();
            throw error;
        }
    }
    throw new Error("failed to open tab");
}

class _Tab implements Tab {
    constructor(
        private tabId: number,
        private _url: string,
    ) {}

    get url(): string {
        return this._url;
    }

    get id(): number {
        return this.tabId;
    }

    public async html(options?: AbortOptions): Promise<string> {
        options?.signal?.throwIfAborted();
        await grantPermission(this.tabId);
        const [result] = await browser.tabs.executeScript(this.tabId, { code: "document.documentElement.outerHTML" });
        if (typeof result !== "string") {
            throw new Error("failed to get html");
        }
        return result;
    }

    async evaluate<T>(script: string, options?: AbortOptions): Promise<T> {
        options?.signal?.throwIfAborted();
        await grantPermission(this.tabId);
        const [result] = await browser.tabs.executeScript(this.tabId, { code: script });
        return result;
    }

    async execute<T>(file: string, options?: AbortOptions): Promise<T> {
        options?.signal?.throwIfAborted();
        await grantPermission(this.tabId);
        const [result] = await browser.tabs.executeScript(this.tabId, { file });
        return result;
    }

    async waitSelector(selector: string, options?: AbortOptions & { timeout?: number }): Promise<void> {
        options?.signal?.throwIfAborted();
        await grantPermission(this.tabId);
        const timeout = options?.timeout ?? 10000;
        const startTime = Date.now();

        while (Date.now() - startTime < timeout) {
            options?.signal?.throwIfAborted();
            try {
                const code = `document.querySelector(${JSON.stringify(selector)}) !== null`;
                const [found] = await browser.tabs.executeScript(this.tabId, { code });
                if (found) {
                    return;
                }
            } catch (e) {
                // Ignore errors, which can happen if the page is loading
            }
            await new Promise((res) => setTimeout(res, 500));
        }
        throw new Error(`Selector "${selector}" not found after ${timeout}ms`);
    }

    async waitNavigation(options?: AbortOptions & { timeout?: number }): Promise<void> {
        options?.signal?.throwIfAborted();
        const timeout = options?.timeout ?? 30000;

        try {
            const tab = await browser.tabs.get(this.tabId);
            if (tab.status === "complete") {
                return;
            }
        } catch (e) {
            // Tab might not exist yet, so we continue
        }

        let listener: (tabId: number, changeInfo: { status?: string }) => void;
        const navigationPromise = new Promise<void>((resolve) => {
            listener = (tabId, changeInfo) => {
                if (tabId === this.tabId && changeInfo.status === "complete") {
                    resolve();
                }
            };
            browser.tabs.onUpdated.addListener(listener);
        });

        const timeoutPromise = new Promise<void>((_, reject) => {
            setTimeout(() => reject(new Error(`Navigation timed out after ${timeout}ms`)), timeout);
        });

        const abortPromise = new Promise<void>((_, reject) => {
            options?.signal?.addEventListener("abort", () => {
                reject(new AbortError());
            });
        });

        try {
            await Promise.race([navigationPromise, timeoutPromise, abortPromise]);
        } finally {
            browser.tabs.onUpdated.removeListener(listener);
        }
    }

    async reload(options?: AbortOptions): Promise<void> {
        options?.signal?.throwIfAborted();
        await this.waitNavigation(options);
        await browser.tabs.reload(this.tabId);
        await this.waitNavigation(options);
    }

    async navigate(url: string, options?: AbortOptions & { active?: boolean }): Promise<void> {
        options?.signal?.throwIfAborted();
        await browser.tabs.update(this.tabId, { url, active: options?.active });
        this._url = url;
        await this.waitNavigation(options);
    }

    async close(): Promise<void> {
        await browser.tabs.remove(this.tabId);
    }

    async cookies(): Promise<browser.cookies.Cookie[]> {
        return await browser.cookies.getAll({ url: this._url });
    }
}

export { Tab, openTab, AbortError, AbortOptions };
