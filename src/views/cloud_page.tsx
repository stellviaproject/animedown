import React, { useState, useMemo } from "react";
import { CloudMap, CloudType } from "../models/configuration";
import { Box, Typography, TextField, FormControl, InputLabel, Select, MenuItem, Button } from "@mui/material";
import { scrapeAndDownload } from "../listeners/scrape_listeners";
import { CloudSource } from "../models/source";

const cloudOptions = Object.entries(CloudMap);

export const CloudPage: React.FC = () => {
    const [url, setUrl] = useState("");
    const [selectedCloud, setSelectedCloud] = useState<"default" | CloudType>("default");

    const isUrlValid = useMemo(() => {
        try {
            new URL(url);
            return true;
        } catch {
            return false;
        }
    }, [url]);

    const identifyCloud = async (): Promise<CloudType> => {
        return "sw"; //Para testing, luego se debe identificar realmente
    };

    const fileNameFromURL = (): string => {
        try {
            const urlObject = new URL(url);
            const pathname = urlObject.pathname;
            const lastSegment = pathname.substring(pathname.lastIndexOf("/") + 1);
            // Decode URI component to handle encoded characters in the filename
            return decodeURIComponent(lastSegment);
        } catch (error) {
            console.error("Error extracting filename from URL:", error);
            return "unknown_file"; // Fallback filename
        }
    };

    const handleScrapeAndDownload = async () => {
        const cloudId = await identifyCloud();
        const source: CloudSource = {
            id: fileNameFromURL(),
            cloud: {
                id: cloudId,
                name: CloudMap[cloudId],
                url: url,
            },
            status: "pending",
        };
        scrapeAndDownload([source]);
        setUrl("");
        setSelectedCloud("default");
    };

    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="h5" component="h2" gutterBottom>
                Cloud Downloader
            </Typography>

            <TextField
                fullWidth
                label="Video URL"
                variant="outlined"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/video"
                margin="normal"
                error={!isUrlValid && url !== ""}
                helperText={!isUrlValid && url !== "" ? "Please enter a valid URL" : ""}
            />

            <FormControl fullWidth margin="normal">
                <InputLabel id="cloud-select-label">Cloud Provider</InputLabel>
                <Select labelId="cloud-select-label" id="cloud-select" value={selectedCloud} label="Cloud Provider" onChange={(e) => setSelectedCloud(e.target.value as "default" | CloudType)}>
                    <MenuItem value="default">Default (Auto-Detect)</MenuItem>
                    {cloudOptions.map(([cloudId, cloudName]) => (
                        <MenuItem key={cloudId} value={cloudId}>
                            {cloudName}
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>

            <Button variant="contained" color="primary" onClick={handleScrapeAndDownload} disabled={!isUrlValid} fullWidth sx={{ mt: 2 }}>
                Scrape & Download
            </Button>
        </Box>
    );
};
