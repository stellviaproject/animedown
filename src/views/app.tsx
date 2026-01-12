import React, { useRef, useEffect } from 'react';
import { HashRouter as Router, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { Box, CssBaseline, AppBar, Toolbar, Typography, IconButton, Button, Paper } from '@mui/material';
import { OpenInNew } from '@mui/icons-material';
import DownloadPage from './download_page';
import ScrappingPage from './scrapping_page';
import OutputPage from './output_page';
import SourcePage from './source_page';
import ConfigurationPage from './configuration_page';
import SavedPage from './saved_page';
import { CloudPage } from './cloud_page';

// The main UI content, extracted into its own component
const AppContent: React.FC<{ isTab: boolean }> = ({ isTab }) => {
    const navContainerRef = useRef<HTMLElement | null>(null);
    const scrollIntervalRef = useRef<number | null>(null);

    useEffect(() => {
        if (navContainerRef.current) {
            navContainerRef.current.scrollLeft = 0;
        }
    }, []);

    const handleOpenInNewTab = () => {
        if (chrome && chrome.tabs) {
            const extensionUrl = chrome.runtime.getURL('popup.html?context=tab');
            chrome.tabs.create({ url: extensionUrl });
        } else {
            window.open('/popup.html?context=tab', '_blank');
        }
    };

    const stopScrolling = () => {
        if (scrollIntervalRef.current) {
            clearInterval(scrollIntervalRef.current);
            scrollIntervalRef.current = null;
        }
    };

    const startScrolling = (direction: 'left' | 'right') => {
        stopScrolling();
        const scrollAmount = direction === 'left' ? -5 : 5;
        scrollIntervalRef.current = setInterval(() => {
            if (navContainerRef.current) {
                navContainerRef.current.scrollLeft += scrollAmount;
            }
        }, 15);
    };

    const handleMouseMove = (event: React.MouseEvent<HTMLElement>) => {
        if (!navContainerRef.current) return;
        const { left, width } = navContainerRef.current.getBoundingClientRect();
        const mouseX = event.clientX - left;
        const scrollZone = width * 0.2;

        if (mouseX < scrollZone) {
            startScrolling('left');
        } else if (mouseX > width - scrollZone) {
            startScrolling('right');
        } else {
            stopScrolling();
        }
    };

    const navButtonSx = {
        color: 'white',
        textDecoration: 'none',
        fontWeight: 'normal',
        padding: '6px 16px',
        borderRadius: '4px',
        '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.1)' },
        '&.active': { backgroundColor: 'rgba(0, 0, 0, 0.3)', fontWeight: 'bold' }
    };

    return (
        <Router>
            <CssBaseline />
            <AppBar position="sticky">
                <Toolbar>
                    <img src="/icon.png" alt="logo" style={{ height: '32px', marginRight: '16px' }} />
                    <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>Anime Downloader</Typography>
                    {!isTab && (
                        <IconButton color="inherit" aria-label="open in new tab" onClick={handleOpenInNewTab}>
                            <OpenInNew />
                        </IconButton>
                    )}
                </Toolbar>
                <Box
                    onMouseMove={handleMouseMove}
                    onMouseLeave={stopScrolling}
                    ref={navContainerRef}
                    sx={{
                        display: 'flex',
                        justifyContent: 'flex-start',
                        bgcolor: 'primary.dark',
                        overflowX: 'auto',
                        padding: '0 8px',
                        '&::-webkit-scrollbar': { display: 'none' },
                        msOverflowStyle: 'none',
                        scrollbarWidth: 'none',
                    }}
                >
                    <nav style={{ display: 'inline-flex', whiteSpace: 'nowrap' }}>
                        <Button component={NavLink} to="/source" sx={navButtonSx}>Source</Button>
                        <Button component={NavLink} to="/cloud" sx={navButtonSx}>Cloud</Button>
                        <Button component={NavLink} to="/saved" sx={navButtonSx}>Saved</Button>
                        <Button component={NavLink} to="/scrapping" sx={navButtonSx}>Scraping</Button>
                        <Button component={NavLink} to="/downloads" sx={navButtonSx}>Downloads</Button>
                        <Button component={NavLink} to="/output" sx={navButtonSx}>Output</Button>
                        <Button component={NavLink} to="/config" sx={navButtonSx}>Configuration</Button>
                    </nav>
                </Box>
            </AppBar>
            <Box sx={{ p: '0px', overflowY: 'auto', flexGrow: 1 }}>
                <Routes>
                    <Route path="/" element={<Navigate to="/source" />} />
                    <Route path="/source" element={<SourcePage />} />
                    <Route path="/cloud" element={<CloudPage />} />
                    <Route path="/saved" element={<SavedPage />} />
                    <Route path="/scrapping" element={<ScrappingPage />} />
                    <Route path="/downloads" element={<DownloadPage />} />
                    <Route path="/output" element={<OutputPage />} />
                    <Route path="/config" element={<ConfigurationPage />} />
                </Routes>
            </Box>
        </Router>
    );
}

// This component checks the context and wraps AppContent in the appropriate container.
const App: React.FC = () => {
    const params = new URLSearchParams(window.location.search);
    const isTab = params.get('context') === 'tab';

    if (isTab) {
        return (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-start', minHeight: '100vh', bgcolor: 'grey.200', p: 2 }}>
                <Paper elevation={5} sx={{ width: '100%', maxWidth: '1400px', height: 'calc(100vh - 32px)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                    <AppContent isTab={isTab} />
                </Paper>
            </Box>
        );
    }

    return (
        <Box sx={{ width: '400px', height: '600px', display: 'flex', flexDirection: 'column' }}>
            <AppContent isTab={isTab} />
        </Box>
    );
}

export default App;