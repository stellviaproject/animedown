import React, { useState, useEffect } from 'react';
import {
  List,
  ListItem,
  ListItemText,
  Typography,
  Box,
  IconButton,
  Collapse,
  ListItemIcon,
  Tooltip,
} from '@mui/material';
import { ExpandLess, ExpandMore, Folder, Movie, OpenInNew, FolderOpen } from '@mui/icons-material';
import { CompletedDownload, getCompletedDownloads } from '../models/download';

// --- 1. TYPE DEFINITIONS ---

interface EpisodeOutput {
  id: string;
  title: string;
  filePath: string;
  downloadDate: string;
  size: string; // e.g., "250 MB"
  downloadId: number;
}

interface AnimeOutput {
  id: string;
  name: string;
  episodes: EpisodeOutput[];
  lastDownloadDate: string;
  totalSize: string; // e.g., "4.5 GB"
  folderPath: string;
}

// Type guard
function isAnimeOutput(item: EpisodeOutput | AnimeOutput): item is AnimeOutput {
  return (item as AnimeOutput).episodes !== undefined;
}

// --- 2. HELPER FUNCTIONS ---

const formatBytes = (bytes: number, decimals = 2) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

const parseFilename = (filename: string) => {
    const regex = /^(.*?) - (\d+|\d+\.\d+)(?:v\d+)?(?: - (.*?))?\.(mp4|mkv)$/;
    const match = filename.match(regex);

    if (match) {
        return {
            animeName: match[1].trim(),
            episodeNumber: match[2],
            episodeTitle: match[3] ? match[3].trim() : `Episode ${match[2]}`,
        };
    }
    return {
        animeName: 'Loose Episodes',
        episodeNumber: '',
        episodeTitle: filename,
    };
};

// --- 3. DATA PROCESSING ---

const groupDownloads = (completed: CompletedDownload[], isAndroid: boolean): (EpisodeOutput | AnimeOutput)[] => {
    const animeGroups: Record<string, AnimeOutput> = {};
    const looseEpisodes: EpisodeOutput[] = [];

    completed.forEach(item => {
        const { animeName, episodeTitle } = parseFilename(item.filename);

        const episode: EpisodeOutput = {
            id: item.id,
            title: episodeTitle,
            filePath: item.filename,
            downloadDate: new Date(item.downloadDate).toLocaleDateString(),
            size: formatBytes(item.size),
            downloadId: item.downloadId,
        };

        if (isAndroid || animeName === 'Loose Episodes') {
            looseEpisodes.push(episode);
        } else {
            if (!animeGroups[animeName]) {
                animeGroups[animeName] = {
                    id: animeName,
                    name: animeName,
                    episodes: [],
                    lastDownloadDate: '',
                    totalSize: '0',
                    folderPath: '', 
                };
            }
            animeGroups[animeName].episodes.push(episode);
        }
    });

    Object.values(animeGroups).forEach(anime => {
        anime.episodes.sort((a, b) => new Date(b.downloadDate).getTime() - new Date(a.downloadDate).getTime());
        anime.lastDownloadDate = anime.episodes[0]?.downloadDate || '';
        const totalSizeBytes = anime.episodes.reduce((acc, ep) => acc + parseFloat(ep.size) * Math.pow(1024, ['Bytes', 'KB', 'MB', 'GB'].indexOf(ep.size.split(' ')[1])), 0);
        anime.totalSize = formatBytes(totalSizeBytes);
    });

    return [...Object.values(animeGroups), ...looseEpisodes];
};


// 4. --- UI COMPONENTS ---

const EpisodeItem: React.FC<{ episode: EpisodeOutput, isSubItem?: boolean, isAndroid: boolean }> = ({ episode, isSubItem = false, isAndroid }) => {
  const handleOpenFile = () => {
    browser.downloads.open(episode.downloadId);
  };

  const handleShowFolder = () => {
    browser.downloads.show(episode.downloadId);
  };

  return (
    <ListItem sx={{ pl: isSubItem ? 4 : 2 }}>
      <ListItemIcon>
        <Movie />
      </ListItemIcon>
      <ListItemText
        primary={episode.title}
        secondary={
          <Box component="span" sx={{ display: 'flex', flexDirection: 'column', fontSize: '0.8rem' }}>
            <Typography component="span" noWrap variant="caption">{`File: ${episode.filePath}`}</Typography>
            <Typography component="span" variant="caption">{`Downloaded: ${episode.downloadDate}`}</Typography>
            <Typography component="span" variant="caption">{`Size: ${episode.size}`}</Typography>
          </Box>
        }
        primaryTypographyProps={{ noWrap: true }}
      />
      {!isAndroid && (
        <>
            <Tooltip title="Open File">
                <IconButton onClick={handleOpenFile} size="small"><OpenInNew /></IconButton>
            </Tooltip>
            <Tooltip title="Show in Folder">
                <IconButton onClick={handleShowFolder} size="small"><FolderOpen /></IconButton>
            </Tooltip>
        </>
      )}
    </ListItem>
  );
};

const AnimeItem: React.FC<{ anime: AnimeOutput, isAndroid: boolean }> = ({ anime, isAndroid }) => {
  const [isOpen, setIsOpen] = useState(false);

  const handleShowFolder = () => {
    if(anime.episodes.length > 0) {
        browser.downloads.show(anime.episodes[0].downloadId);
    }
  };

  return (
    <>
      <ListItem>
        <ListItemIcon>
          <Folder />
        </ListItemIcon>
        <ListItemText
          primary={`${anime.name} (${anime.episodes.length} episodes)`}
          secondary={
            <Box component="span" sx={{ display: 'flex', flexDirection: 'column', fontSize: '0.8rem' }}>
              <Typography component="span" variant="caption">{`Last Download: ${anime.lastDownloadDate}`}</Typography>
              <Typography component="span" variant="caption">{`Total Size: ${anime.totalSize}`}</Typography>
            </Box>
          }
          primaryTypographyProps={{ noWrap: true }}
          onClick={() => setIsOpen(!isOpen)}
          sx={{cursor: 'pointer'}}
        />
        {!isAndroid && (
            <Tooltip title="Show in Folder">
                <IconButton onClick={handleShowFolder} size="small"><FolderOpen /></IconButton>
            </Tooltip>
        )}
        <IconButton onClick={() => setIsOpen(!isOpen)} size="small">
            {isOpen ? <ExpandLess /> : <ExpandMore />}
        </IconButton>
      </ListItem>
      <Collapse in={isOpen} timeout="auto" unmountOnExit>
        <List component="div" disablePadding>
          {anime.episodes.map(ep => <EpisodeItem key={ep.id} episode={ep} isSubItem isAndroid={isAndroid} />)}
        </List>
      </Collapse>
    </>
  );
};

// 5. --- MAIN OUTPUT PAGE COMPONENT ---

const OutputPage: React.FC = () => {
  const [outputData, setOutputData] = useState<(EpisodeOutput | AnimeOutput)[]>([]);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const checkPlatformAndLoad = async () => {
      const platformInfo = await browser.runtime.getPlatformInfo();
      const android = platformInfo.os === 'android';
      setIsAndroid(android);
      loadCompleted(android);
    };

    const loadCompleted = async (isAndroidPlatform: boolean) => {
      const completed = await getCompletedDownloads();
      const grouped = groupDownloads(completed.reverse(), isAndroidPlatform);
      setOutputData(grouped);
    };

    checkPlatformAndLoad();

    const handleStorageChange = (changes: Record<string, any>, areaName: string) => {
        if (areaName === 'local' && changes.completed_downloads) {
            checkPlatformAndLoad();
        }
    };

    browser.storage.onChanged.addListener(handleStorageChange);

    return () => {
        browser.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  return (
    <Box sx={{ width: '100%', margin: 'auto', bgcolor: 'background.paper', pl: 1, pr: 1, pt: '0px' }}>
        {outputData.length === 0 ? (
            <Typography sx={{textAlign: 'center', mt: 4}} >No completed downloads yet.</Typography>
        ) : (
            <List>
                {outputData.map(item => (
                <React.Fragment key={item.id}>
                    {isAnimeOutput(item) ? (
                    <AnimeItem anime={item} isAndroid={isAndroid} />
                    ) : (
                    <EpisodeItem episode={item} isAndroid={isAndroid} />
                    )}
                </React.Fragment>
                ))}
            </List>
        )}
    </Box>
  );
};

export default OutputPage;
