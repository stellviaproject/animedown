import React, { useState, useEffect } from 'react';
import { List, ListItem, LinearProgress, Typography, Box, Grid, Button, ListItemText, IconButton } from '@mui/material';
import { DownloadQueueItem, DownloadState, getDownloadQueue } from '../models/download';
import { listenDownloadQueueUpdated, resumeDownload, pauseDownload, cancelDownload, startDownloads } from '../listeners/download_listeners';
import { Pause, PlayArrow, Cancel } from '@mui/icons-material';

/**
 * Formats bytes into a more readable string (KB, MB, GB, etc.).
 */
const formatBytes = (bytes: number, decimals = 2) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

/**
 * Formats speed in bytes per second to a more readable string.
 */
const formatSpeed = (bytesPerSecond: number) => {
    if (bytesPerSecond < 1024) {
        return `${bytesPerSecond.toFixed(2)} B/s`;
    }
    const k = 1024;
    const sizes = ['B/s', 'KB/s', 'MB/s', 'GB/s', 'TB/s'];
    const i = Math.floor(Math.log(bytesPerSecond) / Math.log(k));
    return `${(bytesPerSecond / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

const getStateText = (state: DownloadState, error?: string) => {
    switch (state) {
        case 'pending': return 'Waiting...';
        case 'downloading': return 'Downloading';
        case 'paused': return 'Paused';
        case 'complete': return 'Complete';
        case 'failed': return `Failed: ${error || 'Unknown error'}`;
        case 'cancelled': return 'Cancelled';
        default: return 'Unknown state';
    }
}

// --- DownloadItem Component ---
interface DownloadItemProps {
  download: DownloadQueueItem;
}

const DownloadItem: React.FC<DownloadItemProps> = ({ download }) => {
  const percentage = download.size > 0 ? (download.bytesReceived / download.size) * 100 : 0;
  const isResumable = download.state === 'failed' || download.state === 'cancelled' || download.state === 'paused';
  const isDownloading = download.state === 'downloading';
  const isPaused = download.state === 'paused';

  const handleResume = () => resumeDownload(download.id);
  const handlePause = () => pauseDownload(download.id);
  const handleCancel = () => cancelDownload(download.id);

  return (
    <ListItem divider sx={{ py: 2 }}>
      <Box sx={{ width: '100%' }}>
        <Typography variant="subtitle1" noWrap title={download.filename}>
          {download.filename}
        </Typography>
        
        <Grid container spacing={1} alignItems="center" sx={{ mt: 1 }}>
          <Grid size={12}>
            <LinearProgress variant="determinate" value={percentage} />
          </Grid>

          <Grid size={3}>
            <Typography variant="body2" color="text.secondary">
              {`${percentage.toFixed(1)}%`}
            </Typography>
          </Grid>

          <Grid size={5} sx={{ textAlign: 'center' }}>
            <Typography noWrap variant="body2" color="text.secondary">
              {`${formatBytes(download.bytesReceived)} / ${formatBytes(download.size)}`}
            </Typography>
          </Grid>

          <Grid size={4} sx={{ textAlign: 'right' }}>
            <Typography variant="body2" color="text.secondary">
                {isDownloading && download.speed ? formatSpeed(download.speed) : getStateText(download.state, download.error)}
            </Typography>
          </Grid>

          <Grid size={12} sx={{ textAlign: 'right' }}>
            {isDownloading && (
                <IconButton size="small" onClick={handlePause} title="Pause">
                    <Pause />
                </IconButton>
            )}
            {isResumable && (
                <IconButton size="small" onClick={handleResume} title="Resume">
                    <PlayArrow />
                </IconButton>
            )}
            {(isDownloading || isPaused) && (
                 <IconButton size="small" onClick={handleCancel} title="Cancel">
                    <Cancel />
                </IconButton>
            )}
          </Grid>
        </Grid>
      </Box>
    </ListItem>
  );
};

// --- DownloadList Component ---
const DownloadPage: React.FC = () => {
  const [downloads, setDownloads] = useState<DownloadQueueItem[]>([]);

  useEffect(() => {
    getDownloadQueue().then((items)=>{
      setDownloads(items || [])
    })
    return listenDownloadQueueUpdated(async (items:DownloadQueueItem[]) => {
      setDownloads(items || [])
    })
  }, []);

  const handleStartDownloads = () => {
    startDownloads();
  };

  const isDownloading = downloads.some(d => d.state === 'downloading');

  return (
    <Box sx={{ width: '100%', margin: 'auto', bgcolor: 'background.paper', p: '0px' }}>
      {!isDownloading && downloads.length > 0 && (
        <Box sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Button variant="contained" onClick={handleStartDownloads} fullWidth>
            Start Downloads
          </Button>
        </Box>
      )}
      <List>
        {downloads.map((download) => (
          <DownloadItem key={download.id} download={download} />
        ))}
        {downloads.length === 0 && (
            <ListItem>
                <ListItemText primary="No active downloads." sx={{textAlign: 'center'}} />
            </ListItem>
        )}
      </List>
    </Box>
  );
};

export default DownloadPage;
