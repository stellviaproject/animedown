import {
    List,
    ListItem,
    ListItemText,
    Typography,
    Box,
    IconButton,
    Collapse,
    ListItemIcon,
    Grid,
    Checkbox,
    Tooltip
} from '@mui/material';
import {
    ExpandLess,
    ExpandMore,
    Link as LinkIcon,
    ContentCopy,
    Tv,
    Movie as EpisodeIcon
} from '@mui/icons-material';
import React, { useState } from 'react';
import { AnimeSource, Cloud, EpisodeSource } from '../../models/source';

export function getEpisodeNumber(title: string): string {
    const match = title.match(/Episodio\s+\d+/i);
    if (match) {
        return match[0];
    }
    const matchEnglish = title.match(/Episode\s+\d+/i);
    if (matchEnglish) {
        return matchEnglish[0];
    }
    return '';
}

const CloudItem: React.FC<{ cloud: Cloud }> = ({ cloud }) => {
    const handleCopy = () => {
        navigator.clipboard.writeText(cloud.url).catch(err => console.error('Failed to copy: ', err));
    };

    return (
        <ListItem sx={{ pl: 8 }}>
            <ListItemIcon sx={{ minWidth: 32 }}><LinkIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary={cloud.name} secondary={cloud.url} primaryTypographyProps={{ fontWeight: 'bold' }} secondaryTypographyProps={{ noWrap: true, fontSize: '0.8rem' }} />
            <IconButton size="small" onClick={handleCopy}><ContentCopy fontSize="small" /></IconButton>
        </ListItem>
    );
};

export const EpisodeItem: React.FC<{ episode: EpisodeSource, contained?: boolean, onToggle?: (id: number) => void, checked?: boolean }> = ({ episode, contained, onToggle, checked }) => {
    const [isOpen, setIsOpen] = useState(false);

    const handleToggle = () => {
        if (onToggle) {
            onToggle(episode.id);
        }
    };

    return (
        <>
            <ListItem>
                {onToggle && <Checkbox checked={checked} onChange={handleToggle} />}
                <Box component='button' onClick={() => setIsOpen(!isOpen)} sx={{ display: 'flex', alignItems: 'center', width: '100%', border: 'none', background: 'none', padding: 0, margin: 0, cursor: 'pointer' }}>
                    <ListItemIcon><EpisodeIcon /></ListItemIcon>
                    <Tooltip title={episode.title} placement="top-start">
                        <ListItemText
                            primary={contained ? getEpisodeNumber(episode.title) : episode.title}
                            slotProps={{
                                primary: {
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    textAlign: 'start'
                                }
                            }}
                        />
                    </Tooltip>
                    {isOpen ? <ExpandLess /> : <ExpandMore />}
                </Box>
            </ListItem>
            <Collapse in={isOpen} timeout="auto" unmountOnExit>
                <List component="div" disablePadding>
                    {Array.isArray(episode.clouds) && episode.clouds.map(cloud => <CloudItem key={cloud.id} cloud={cloud} />)}
                </List>
            </Collapse>
        </>
    );
};

export const AnimePage: React.FC<{
    anime: AnimeSource;
    selectedIds?: Set<number>;
    onToggleEpisode?: (episodeId: number) => void;
}> = ({ anime, selectedIds, onToggleEpisode }) => {
    return <Box p={1}>
        <Grid container spacing={1} display='flex' alignItems='center'>
            <Grid size={8}>
                <Box sx={{ p: 2, display: 'flex', alignItems: 'center' }}>
                    <Tv sx={{ mr: 1 }} />
                    <Typography noWrap variant="h6">{anime.title}</Typography>
                </Box>
            </Grid>
            <Grid size={4}>
                <Typography noWrap variant="h6">{`${anime.episodeCount} episodes`}</Typography>
            </Grid>
        </Grid>

        <List component="div" disablePadding>
            {anime.episodes.map(ep => (
                <EpisodeItem
                    key={ep.id}
                    episode={ep}
                    contained
                    onToggle={onToggleEpisode ? () => onToggleEpisode(ep.id) : undefined}
                    checked={selectedIds?.has(ep.id)}
                />
            ))}
        </List>
    </Box>
}