import {
    List,
    ListItem,
    ListItemText,
    Collapse,
    ListItemIcon,
    Box,
    Checkbox,
    Tooltip,
    Typography,
    Grid
} from '@mui/material';
import {
    ExpandLess,
    ExpandMore,
    Tv
} from '@mui/icons-material';
import React, { useState } from 'react';
import { AnimeSource } from '../../models/source';
import { EpisodeItem as SourceEpisodeItem } from './source_components';

export const SavedAnimePage: React.FC<{
    anime: AnimeSource;
    selectedIds: Set<number | string>;
    onToggleAnime: (anime: AnimeSource) => void;
    onToggleEpisode: (episodeId: number, animeId: string) => void;
}> = ({ anime, selectedIds, onToggleAnime, onToggleEpisode }) => {
    const [isOpen, setIsOpen] = useState(false);

    const episodeIds = anime.episodes.map(ep => ep.id);
    const selectedEpisodeCount = episodeIds.filter(id => selectedIds.has(id)).length;
    const isAllSelected = selectedEpisodeCount === episodeIds.length && episodeIds.length > 0;
    const isSomeSelected = selectedEpisodeCount > 0 && selectedEpisodeCount < episodeIds.length;

    const handleToggleAnime = () => {
        onToggleAnime(anime);
    };

    return (
        <Box sx={{ bgcolor: 'action.hover', borderRadius: 1 }}>
            <ListItem>
                <Grid container display='flex' width='100%'>
                    <Grid size={{ xs: 2, md: 1, lg: 1, sm: 1, xl: 1 }}>
                        <Checkbox
                            checked={isAllSelected}
                            indeterminate={isSomeSelected}
                            onChange={handleToggleAnime}
                        />
                    </Grid>
                    <Grid size={{ xs: 10, md: 11, lg: 11, sm: 11, xl: 11 }} alignContent='center'>
                        <Box component="button" onClick={() => setIsOpen(!isOpen)} sx={{ display: 'flex', alignItems: 'center', width: '100%', border: 'none', background: 'none', padding: 0, margin: 0, cursor: 'pointer' }}>
                            <Tooltip title={`${anime.title} (${anime.episodeCount} episodes)`} placement="top-start">
                                <ListItemText
                                    primary={
                                        <Box display='flex' alignItems='center'>
                                            <Tv sx={{ mr: 1 }} />
                                            <Typography
                                                component="span"
                                                sx={{
                                                    whiteSpace: 'nowrap',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    flexGrow: 1,
                                                    textAlign: 'left'
                                                }}
                                            >
                                                {anime.title}
                                            </Typography>
                                            <Typography
                                                component="span"
                                                variant="body2"
                                                color="text.secondary"
                                                sx={{
                                                    whiteSpace: 'nowrap',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    ml: 1,
                                                    flexShrink: 0,
                                                }}
                                            >
                                                ({anime.episodeCount})
                                            </Typography>
                                            <Box marginLeft='auto'>{isOpen ? <ExpandLess /> : <ExpandMore />}</Box>
                                        </Box>
                                    }
                                />
                            </Tooltip>
                            {/* <Grid container width='100%'>
                                <Grid textAlign='start' size={{ xs: 8, sm: 11, xl: 11 }}>
                                    
                                </Grid>
                                <Grid size={{ xs: 1 }}>
                                    
                                </Grid>
                            </Grid> */}
                        </Box>
                    </Grid>
                </Grid>
            </ListItem>
            <Collapse in={isOpen} timeout="auto" unmountOnExit>
                <List component="div" disablePadding>
                    {anime.episodes.map(ep => (
                        <Box key={ep.id} sx={{ pl: 4 }}>
                            <SourceEpisodeItem
                                episode={ep}
                                contained
                                onToggle={() => onToggleEpisode(ep.id, anime.id)}
                                checked={selectedIds.has(ep.id)}
                            />
                        </Box>
                    ))}
                </List>
            </Collapse>
        </Box>
    );
};