// NOTE: This new implementation requires the "cookies" permission in your manifest.json
// to be able to forward cookies to XDM.
// "permissions": [
//   "cookies",
//   ...
// ]

import { sleep } from "./sync";

async function sendToXDM(url: string, fileName: string): Promise<void> {
    try {
        // Step 1: Make initial request to get headers and cookies
        const reqHeaders = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36',
            'Accept': '*/*',
            'Accept-Language': 'en-US,en;q=0.9'
        };
        var err: Error
        let initialResponse:Response
        try {
            initialResponse = await fetch(url, {
                method: 'GET',
                headers: reqHeaders,
                redirect: 'follow' // Follow redirects to get final URL and headers
            });

            if (!initialResponse.ok) {
                err = new Error(`Initial GET request failed with status: ${initialResponse.status}`);
            }
        } catch (error) {
            err = error
        }
        let retries = 0
        while (err && retries < 100) {
            try {
                initialResponse = await fetch(url, {
                    method: 'GET',
                    headers: reqHeaders,
                    redirect: 'follow' // Follow redirects to get final URL and headers
                });

                if (!initialResponse.ok) {
                    err = new Error(`Initial GET request failed with status: ${initialResponse.status}`);
                }
                break
            } catch (error) {
                err = error
                retries++
            }
            await sleep(1000*retries)
        }
        if (err) {
            throw err
        }

        const finalUrl = initialResponse.url; // URL after any redirects

        // Step 2: Build the text payload for XDM
        const payload: string[] = [];
        payload.push(`url=${finalUrl}`);
        payload.push(`file=${fileName}`);

        // Add request headers
        Object.entries(reqHeaders).forEach(([key, value]) => {
            payload.push(`req=${key}:${value}`);
        });

        // Add response headers
        initialResponse.headers.forEach((value, key) => {
            payload.push(`res=${key}:${value}`);
        });

        // Add cookies
        try {
            const cookies = await browser.cookies.getAll({ url: finalUrl });
            cookies.forEach(cookie => {
                payload.push(`cookie=${cookie.name}:${cookie.value}`);
            });
        } catch (e) {
            console.warn("Could not get cookies. This might fail for some downloads. Make sure the 'cookies' permission is in manifest.json.", e);
        }


        const payloadString = payload.join('\r\n') + '\r\n';

        // Step 3: Send the payload to XDM
        const xdmResponse = await fetch('http://localhost:9614/download', {
            method: 'POST',
            headers: {
                'Content-Type': 'text/plain'
            },
            body: payloadString
        });

        if (xdmResponse.status >= 300) {
            throw new Error(`XDM responded with status ${xdmResponse.status}`);
        }

    } catch (error) {
        console.error("Error sending download to XDM. Is XDM running?", error);
        throw error;
    }
}

export { sendToXDM };