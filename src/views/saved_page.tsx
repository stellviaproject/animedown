import React, { useState, useEffect, useMemo } from 'react';
import { List, Box, Typography, TextField, InputAdornment, Button } from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';
import { AnimeSource, EpisodeSource } from '../models/source';
import { SavedAnimePage } from './components/saved_components';
import { EpisodeItem } from './components/source_components';
import { getSavedSourcesFromListener, deleteSavedSourcesFromListener, listenSavedSourcesChanges } from '../listeners/saved_listeners';
import { scrapeAndDownload } from '../listeners/scrape_listeners';

const SavedPage: React.FC = () => {
    const [savedSources, setSavedSources] = useState<(AnimeSource | EpisodeSource)[]>([]);
    const [loading, setLoading] = useState(true);
    // Cargar la selección inicial desde sessionStorage
    const [selectedIds, setSelectedIds] = useState<Set<string | number>>(() => {
        const saved = sessionStorage.getItem('saved_selection');
        return saved ? new Set(JSON.parse(saved)) : new Set();
    });
    const [searchTerm, setSearchTerm] = useState('');

    // Guardar la selección en sessionStorage cada vez que cambie
    useEffect(() => {
        sessionStorage.setItem('saved_selection', JSON.stringify(Array.from(selectedIds)));
    }, [selectedIds]);

    const fetchSavedSources = () => {
        setLoading(true);
        getSavedSourcesFromListener().then(sources => {
            setSavedSources(sources);
            setLoading(false);
        });
    };

    useEffect(() => {
        fetchSavedSources();
        const release = listenSavedSourcesChanges(()=>{
            fetchSavedSources()
        })
        return ()=>{
            release()
        }
    }, []);

    const handleToggleAnime = (anime: AnimeSource) => {
        const newSelectedIds = new Set(selectedIds);
        const episodeIds = anime.episodes.map(ep => ep.id);
        const allSelected = episodeIds.every(id => newSelectedIds.has(id));

        if (allSelected) {
            episodeIds.forEach(id => newSelectedIds.delete(id));
            newSelectedIds.delete(anime.id);
        } else {
            episodeIds.forEach(id => newSelectedIds.add(id));
            newSelectedIds.add(anime.id);
        }
        setSelectedIds(newSelectedIds);
    };

    const handleToggleEpisode = (episodeId: number, animeId: string) => {
        const newSelectedIds = new Set(selectedIds);
        if (newSelectedIds.has(episodeId)) {
            newSelectedIds.delete(episodeId);
        } else {
            newSelectedIds.add(episodeId);
        }

        const anime = savedSources.find(s => s.id === animeId) as AnimeSource;
        if (anime) {
            const episodeIds = anime.episodes.map(ep => ep.id);
            const allSelected = episodeIds.every(id => newSelectedIds.has(id));
            if (allSelected) {
                newSelectedIds.add(anime.id);
            } else {
                newSelectedIds.delete(anime.id);
            }
        }

        setSelectedIds(newSelectedIds);
    };

    const handleToggleSingleEpisode = (episodeId: number) => {
        const newSelectedIds = new Set(selectedIds);
        if (newSelectedIds.has(episodeId)) {
            newSelectedIds.delete(episodeId);
        } else {
            newSelectedIds.add(episodeId);
        }
        setSelectedIds(newSelectedIds);
    }

    const handleDelete = () => {
        deleteSavedSourcesFromListener(selectedIds).then(() => {
            fetchSavedSources()
            setSelectedIds(new Set());
        });
    };

    const handleSelectAll = () => {
        const allIds = new Set<string | number>();
        savedSources.forEach(source => {
            allIds.add(source.id);
            if ('episodes' in source) {
                (source as AnimeSource).episodes.forEach(ep => allIds.add(ep.id));
            }
        });

        if (selectedIds.size === allIds.size) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(allIds);
        }
    };

    const handleScrapeAndDownload = () => {
        const selectedSources = savedSources.map(source => {
            if (selectedIds.has(source.id)) {
                return source;
            }
            if ('episodes' in source) {
                const anime = source as AnimeSource;
                const selectedEpisodes = anime.episodes.filter(ep => selectedIds.has(ep.id));
                if (selectedEpisodes.length > 0) {
                    return { ...anime, episodes: selectedEpisodes, episodeCount: selectedEpisodes.length };
                }
            }
            return null;
        }).filter(Boolean) as (AnimeSource | EpisodeSource)[];

        if (selectedSources.length > 0) {
            scrapeAndDownload(selectedSources);
            setSelectedIds(new Set()); // Deseleccionar todo después de enviar
        }
    };

    const filteredSources = useMemo(() => {
        if (!searchTerm) {
            return savedSources;
        }
        const lowerCaseSearchTerm = searchTerm.toLowerCase();
        return savedSources.filter(source => {
            if ('episodes' in source) { // It's an AnimeSource
                const anime = source as AnimeSource;
                if (anime.title.toLowerCase().includes(lowerCaseSearchTerm)) {
                    return true;
                }
                return anime.episodes.some(ep =>
                    ep.title.toLowerCase().includes(lowerCaseSearchTerm)
                );
            } else { // It's an EpisodeSource
                const episode = source as EpisodeSource;
                return episode.title.toLowerCase().includes(lowerCaseSearchTerm);
            }
        });
    }, [savedSources, searchTerm]);

    if (loading) {
        return <Box p={2}><Typography>Loading saved items...</Typography></Box>;
    }

    if (savedSources.length === 0) {
        return <Box p={2}><Typography>No saved items yet.</Typography></Box>;
    }

    const allIds = new Set<string | number>();
    savedSources.forEach(source => {
        allIds.add(source.id);
        if ('episodes' in source) {
            (source as AnimeSource).episodes.forEach(ep => allIds.add(ep.id));
        }
    });
    const allSelected = selectedIds.size === allIds.size && allIds.size > 0;

    return (
        <Box sx={{ width: '98%', marginLeft: '1%', pb: 10 }}>
            <TextField
                fullWidth
                label="Search"
                variant="outlined"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                InputProps={{
                    startAdornment: (
                        <InputAdornment position="start">
                            <SearchIcon />
                        </InputAdornment>
                    ),
                }}
                sx={{ mb: '0px', mt: 2 }}
            />
            <List>
                {filteredSources.map(source => (
                    <Box key={source.id} sx={{ mb: 2, border: '1px solid #ddd', borderRadius: '4px' }}>
                        {'episodes' in source ?
                            <SavedAnimePage
                                anime={source as AnimeSource}
                                selectedIds={selectedIds}
                                onToggleAnime={handleToggleAnime}
                                onToggleEpisode={handleToggleEpisode}
                            /> :
                            <EpisodeItem
                                episode={source as EpisodeSource}
                                onToggle={() => handleToggleSingleEpisode(source.id as number)}
                                checked={selectedIds.has(source.id)}
                            />
                        }
                    </Box>
                ))}
            </List>
            <Box
                sx={{
                    position: 'fixed',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    p: 2,
                    bgcolor: 'background.paper',
                    borderTop: '1px solid',
                    borderColor: 'divider',
                    display: 'flex',
                    justifyContent: 'space-around',
                    gap: 2
                }}
            >
                <Button
                    variant="outlined"
                    color="secondary"
                    sx={{ flex: 1 }}
                    disabled={selectedIds.size === 0}
                    onClick={handleDelete}
                >
                    Delete
                </Button>
                <Button
                    variant="outlined"
                    color="primary"
                    sx={{ flex: 1 }}
                    onClick={handleSelectAll}
                >
                    {allSelected ? 'Deselect All' : 'Select All'}
                </Button>
                <Button
                    variant="contained"
                    color="primary"
                    sx={{ flex: 1 }}
                    disabled={selectedIds.size === 0}
                    onClick={handleScrapeAndDownload}
                >
                    Scrape & Download
                </Button>
            </Box>
        </Box>
    );
};

export default SavedPage;
