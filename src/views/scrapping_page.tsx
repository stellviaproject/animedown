import React, { useState, useEffect } from 'react';
import {
    List, ListItem, ListItemText, CircularProgress, LinearProgress, Typography, Box, IconButton, Collapse, ListItemIcon, Button, Menu, MenuItem
} from '@mui/material';
import {
    ExpandLess, ExpandMore, MoreVert, PlayArrow, Replay, Cancel, Delete, CheckCircle, Error, PauseCircle
} from '@mui/icons-material';
import { AnimeSource, EpisodeSource, ScrapeStatus } from '../models/source';
import {
    getScrappingQueueFromListener, isScrapping, listenScrapeQueueProgress, startScrapping,
    deleteScrapeItem, cancelScrapeItem, retryScrapeItem
} from '../listeners/scrape_listeners';

// --- 1. TYPE DEFINITIONS & HELPERS ---

function isAnimeSource(item: EpisodeSource | AnimeSource): item is AnimeSource {
    return (item as AnimeSource).episodes !== undefined;
}

const statusIcons: Record<ScrapeStatus, React.ReactElement> = {
    pending: <PlayArrow fontSize="small" color="action" />,
    scraping: <CircularProgress size={20} />,
    scraped: <CheckCircle fontSize="small" color="success" />,
    cancelled: <PauseCircle fontSize="small" color="disabled" />,
    failed: <Error fontSize="small" color="error" />,
    completed: <CheckCircle fontSize="small" color="success" />
};

// --- 2. ACTIONS MENU COMPONENT ---
interface ActionsMenuProps {
    item: EpisodeSource | AnimeSource;
}

const ActionsMenu: React.FC<ActionsMenuProps> = ({ item }) => {
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);

    const handleOpenMenu = (event: React.MouseEvent<HTMLElement>) => {
        setAnchorEl(event.currentTarget);
    };

    const handleCloseMenu = () => {
        setAnchorEl(null);
    };

    const handleDelete = () => {
        deleteScrapeItem(item.id);
        handleCloseMenu();
    };

    const handleCancel = () => {
        cancelScrapeItem(item.id);
        handleCloseMenu();
    };

    const handleRetry = () => {
        retryScrapeItem(item.id);
        handleCloseMenu();
    };

    const canCancel = item.status === 'pending' || item.status === 'scraping' || ('episodes' in item && item.episodes.some(e => e.status === 'pending' || e.status === 'scraping'));
    const canRetry = item.status === 'failed' || item.status === 'cancelled' || ('episodes' in item && item.episodes.some(e => e.status === 'failed' || e.status === 'cancelled'));

    return (
        <>
            <IconButton size="small" onClick={handleOpenMenu}>
                <MoreVert />
            </IconButton>
            <Menu anchorEl={anchorEl} open={open} onClose={handleCloseMenu}>
                {canCancel && <MenuItem onClick={handleCancel}><Cancel sx={{ mr: 1 }} />Cancel</MenuItem>}
                {canRetry && <MenuItem onClick={handleRetry}><Replay sx={{ mr: 1 }} />Retry</MenuItem>}
                <MenuItem onClick={handleDelete}><Delete sx={{ mr: 1 }} />Delete</MenuItem>
            </Menu>
        </>
    );
};


// --- 3. EPISODE ITEM COMPONENT ---
interface EpisodeItemProps {
    episode: EpisodeSource;
    isSubItem?: boolean;
}

const EpisodeItem: React.FC<EpisodeItemProps> = ({ episode, isSubItem = false }) => {
    return (
        <ListItem sx={{ pl: isSubItem ? 4 : 2 }}>
            <ListItemIcon sx={{ minWidth: 40 }}>{statusIcons[episode.status]}</ListItemIcon>
            <ListItemText
                primary={episode.title}
                secondary={episode.status.charAt(0).toUpperCase() + episode.status.slice(1)}
                primaryTypographyProps={{ noWrap: true }}
            />
            <ActionsMenu item={episode} />
        </ListItem>
    );
};

// --- 4. ANIME ITEM COMPONENT ---
interface AnimeItemProps {
    anime: AnimeSource;
}

const AnimeItem: React.FC<AnimeItemProps> = ({ anime }) => {
    const [isOpen, setIsOpen] = useState(true);

    const scrapingEpisode = anime.episodes.find(e => e.status === 'scraping');
    const isScraping = !!scrapingEpisode;
    const totalCount = anime.episodes.length;
    const doneCount = anime.episodes.filter(e => e.status === 'scraped' || e.status === 'completed').length;

    const getOverallStatus = () => {
        if (anime.status) return anime.status;
        if (isScraping) return 'scraping';
        const hasFailures = anime.episodes.some(e => e.status === 'failed');
        if (hasFailures) return 'failed';
        if (doneCount === totalCount) return 'completed';
        return 'pending';
    }

    const overallStatus = getOverallStatus();

    const getSecondaryText = () => {
        if (scrapingEpisode) return `Scraping: ${scrapingEpisode.title}`;
        if (overallStatus === 'failed') return `Failed. ${doneCount}/${totalCount} episodes scraped.`;
        if (overallStatus === 'completed') return `Completed: ${doneCount}/${totalCount} episodes.`;
        return `Waiting. ${doneCount}/${totalCount} episodes scraped.`;
    };

    return (
        <>
            <ListItem>
                <ListItemIcon sx={{ minWidth: 40 }}>
                    <IconButton size="small" onClick={() => setIsOpen(!isOpen)}>
                        {isOpen ? <ExpandLess /> : <ExpandMore />}
                    </IconButton>
                </ListItemIcon>
                <Box sx={{ width: '100%', mr: 1, minWidth: 0 }}>
                    <Typography variant="body1" noWrap>{anime.title}</Typography>
                    {(isScraping || overallStatus === 'pending' && doneCount > 0) &&
                        <LinearProgress variant="determinate" value={(doneCount / totalCount) * 100} sx={{ mt: 1 }} />
                    }
                    <Typography variant="caption" color="text.secondary">
                        {getSecondaryText()}
                    </Typography>
                </Box>
                <ActionsMenu item={anime} />
            </ListItem>
            <Collapse in={isOpen} timeout="auto" unmountOnExit>
                <List component="div" disablePadding>
                    {anime.episodes.map((episode) => (
                        <EpisodeItem key={episode.id} episode={episode} isSubItem={true} />
                    ))}
                </List>
            </Collapse>
        </>
    );
};


// --- 5. MAIN SCRAPPING PAGE COMPONENT ---
const ScrappingPage: React.FC = () => {
    const [items, setItems] = useState<(EpisodeSource | AnimeSource)[]>([]);
    const [isScrappingActive, setIsScrappingActive] = useState(false);

    useEffect(() => {
        const fetchQueue = async () => {
            const currentQueue = await getScrappingQueueFromListener();
            setItems(currentQueue || []);
            const scrappingStatus = await isScrapping();
            setIsScrappingActive(scrappingStatus);
        };

        fetchQueue();

        const unsubscribe = listenScrapeQueueProgress(async (updatedQueue) => {
            setItems(updatedQueue || []);
            const scrappingStatus = await isScrapping();
            setIsScrappingActive(scrappingStatus);
        });

        return unsubscribe;
    }, []);

    return (
        <Box sx={{ width: '100%', margin: 'auto', bgcolor: 'background.paper', pl: 1, pr: 1, pt: '0px' }}>
            {!isScrappingActive && items.some(item => item.status === 'pending' || ('episodes' in item && item.episodes.some(e => e.status === 'pending'))) && (
                <Box sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
                    <Button variant="contained" onClick={startScrapping} fullWidth>
                        Start Scrapping
                    </Button>
                </Box>
            )}
            <List>
                {items.map((item) => (
                    <React.Fragment key={item.id}>
                        {isAnimeSource(item) ? (
                            <AnimeItem anime={item} />
                        ) : (
                            <EpisodeItem episode={item} />
                        )}
                    </React.Fragment>
                ))}
                {items.length === 0 && (
                    <ListItem>
                        <ListItemText primary="All scraping tasks are complete." sx={{ textAlign: 'center' }} />
                    </ListItem>
                )}
            </List>
        </Box>
    );
};

export default ScrappingPage;