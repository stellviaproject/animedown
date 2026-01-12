import { Button } from "@mui/material";
import React, { useState, useEffect } from "react";
import {
  List,
  ListItem,
  ListItemText,
  Typography,
  Box,
  IconButton,
  Collapse,
  ListItemIcon,
  CircularProgress,
  Alert,
  Grid,
  Stack,
} from "@mui/material";
import {
  AnimeSource,
  EpisodeSource,
  PageType,
  RecognitionStatus,
} from "../models/source";
import {
  getPageInfo,
  getRecognizitionStatus,
  listenPageInfoProgress,
  addSavedSourceFromListener,
  getWillLoading,
} from "../listeners/source_listener";
import { Progress } from "../utils/interfaces";
import { AnimePage, EpisodeItem } from "./components/source_components";
import { scrapeAndDownload } from "../listeners/scrape_listeners";

// --- 4. MAIN SOURCE PAGE COMPONENT ---

const SourcePage: React.FC = () => {
  const [status, setStatus] = useState<RecognitionStatus>("loading");
  const [pageData, setPageData] = useState<AnimeSource | EpisodeSource | null>(
    null,
  );
  const [pageType, setPageType] = useState<PageType | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState(false);
  // Cargar la selección inicial desde sessionStorage
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Guardar la selección en sessionStorage cada vez que cambie
  useEffect(() => {
    if (pageData) {
      sessionStorage.setItem(
        "source_selection",
        JSON.stringify({ id: pageData.id, selection: Array.from(selectedIds) }),
      );
    }
  }, [selectedIds]);

  const fetchData = () => {
    getRecognizitionStatus()
      .then(async (newStatus) => {
        setStatus(newStatus);
        if (newStatus === "unrecognized") {
          return;
        }
        if (newStatus === "recognized") {
          setLoading(await getWillLoading());
          const release = listenPageInfoProgress(async (p: Progress) => {
            setLoading(true);
            setProgress(p);
          });
          getPageInfo()
            .then((info) => {
              if (info.status === "failed") {
                setStatus("failed");
              } else {
                setPageType(info.pageType);
                const source = info.animeSource || info.episodeSource;
                setPageData(source);
                if (
                  "episodes" in source &&
                  selectedIds.size !== (source as AnimeSource).episodes.length
                ) {
                  const saved_selection =
                    sessionStorage.getItem("source_selection");
                  if (saved_selection) {
                    const selection_data = JSON.parse(saved_selection) as {
                      id: string | number;
                      selection: Array<number>;
                    };
                    if (selection_data.id === source.id) {
                      setSelectedIds(new Set(selection_data.selection));
                    } else {
                      setSelectedIds(
                        new Set(
                          info.animeSource.episodes.map<number>((ep) => ep.id),
                        ),
                      );
                    }
                  } else {
                    setSelectedIds(
                      new Set(
                        info.animeSource.episodes.map<number>((ep) => ep.id),
                      ),
                    );
                  }
                }
              }
              release();
            })
            .finally(() => {
              setLoading(false);
            });
        }
      })
      .catch(() => setStatus("failed"));
  };

  const handleToggleEpisode = (episodeId: number) => {
    const newSelectedIds = new Set(selectedIds);
    if (newSelectedIds.has(episodeId)) {
      newSelectedIds.delete(episodeId);
    } else {
      newSelectedIds.add(episodeId);
    }
    setSelectedIds(newSelectedIds);
  };

  const handleSave = () => {
    if (pageData) {
      if (pageType === "anime") {
        if (selectedIds.size > 0) {
          const anime = pageData as AnimeSource;
          const selectedEpisodes = anime.episodes.filter((ep) =>
            selectedIds.has(ep.id),
          );
          const newAnimeSource: AnimeSource = {
            ...anime,
            episodes: selectedEpisodes,
            episodeCount: selectedEpisodes.length,
          };
          addSavedSourceFromListener(newAnimeSource).then(() => {
            setIsSaved(true);
            setTimeout(() => setIsSaved(false), 2000); // Reset after 2s
          });
        }
      } else {
        addSavedSourceFromListener(pageData).then(() => {
          setIsSaved(true);
          setTimeout(() => setIsSaved(false), 2000); // Reset after 2s
        });
      }
    }
  };

  const handleScrapeAndDownload = () => {
    if (pageData) {
      if (pageType === "anime") {
        if (selectedIds.size > 0) {
          const anime = pageData as AnimeSource;
          const selectedEpisodes = anime.episodes.filter((ep) =>
            selectedIds.has(ep.id),
          );
          const newAnimeSource: AnimeSource = {
            ...anime,
            episodes: selectedEpisodes,
            episodeCount: selectedEpisodes.length,
          };
          scrapeAndDownload([newAnimeSource]);
        }
      } else {
        scrapeAndDownload([pageData]);
      }
    }
  };

  const handleSelectAll = () => {
    if (pageType === "anime" && pageData) {
      const anime = pageData as AnimeSource;
      const allEpisodeIds = anime.episodes.map((ep) => ep.id);

      // Si ya están todos seleccionados, deseleccionar todos. Si no, seleccionar todos.
      if (selectedIds.size === allEpisodeIds.length) {
        setSelectedIds(new Set());
      } else {
        setSelectedIds(new Set(allEpisodeIds));
      }
    }
  };

  useEffect(() => {
    fetchData(); // Fetch data on initial load

    const params = new URLSearchParams(window.location.search);
    const isTab = params.get("context") === "tab";
    if (isTab) {
      const listener = (message: { type: string }) => {
        if (message.type === "StateChanged") {
          fetchData();
        }
      };
      browser.runtime.onMessage.addListener(listener);

      return () => {
        browser.runtime.onMessage.removeListener(listener);
      };
    }
  }, []);

  const renderContent = () => {
    if (status === "loading") {
      return (
        <Box
          sx={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            p: 4,
            minHeight: "150px",
          }}
        >
          <CircularProgress />
        </Box>
      );
    }

    if (status === "failed") {
      return (
        <Alert severity="error" sx={{ m: 2 }}>
          <Stack spacing={2}>
            <div>Failed to get page information.</div>
            <Button variant="outlined" color="error" onClick={fetchData}>
              Retry
            </Button>
          </Stack>
        </Alert>
      );
    }

    if (status === "unrecognized") {
      return (
        <Alert severity="warning" sx={{ m: 2 }}>
          This page is not a recognized anime source.
        </Alert>
      );
    }

    if (status === "recognized") {
      if (loading) {
        return (
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              p: 4,
              minHeight: "150px",
            }}
          >
            <CircularProgress />
            {progress && (
              <Typography
                sx={{ mt: 2 }}
              >{`Loading episode ${progress.progress + 1} of ${progress.total}...`}</Typography>
            )}
          </Box>
        );
      }

      if (pageData) {
        return (
          <Box>
            <Alert severity="success" sx={{ m: 2, mb: 0 }}>
              Page recognized as an anime source.
            </Alert>
            {pageType === "anime" ? (
              <AnimePage
                anime={pageData as AnimeSource}
                selectedIds={selectedIds}
                onToggleEpisode={handleToggleEpisode}
              />
            ) : (
              <EpisodeItem episode={pageData as EpisodeSource} />
            )}
          </Box>
        );
      }
    }
    return null;
  };

  const buttonsDisabled = !(status === "recognized" && !loading);
  const allSelected =
    pageType === "anime" &&
    pageData &&
    "episodes" in pageData &&
    selectedIds.size === (pageData as AnimeSource).episodes.length;

  return (
    <Box pb={10}>
      {renderContent()}
      <Box
        sx={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          p: 2,
          bgcolor: "background.paper",
          borderTop: "1px solid",
          borderColor: "divider",
          display: "flex",
          justifyContent: "space-around",
          gap: 2,
        }}
      >
        <Button
          variant="outlined"
          color="primary"
          sx={{ flex: 1 }}
          disabled={
            buttonsDisabled ||
            isSaved ||
            (pageType === "anime" && selectedIds.size == 0)
          }
          onClick={handleSave}
        >
          {isSaved ? "Saved" : "Save"}
        </Button>
        {pageType === "anime" && (
          <Button
            variant="outlined"
            color="secondary"
            sx={{ flex: 1 }}
            disabled={buttonsDisabled}
            onClick={handleSelectAll}
          >
            {allSelected ? "Unselect All" : "Select All"}
          </Button>
        )}
        <Button
          variant="contained"
          color="primary"
          sx={{ flex: 1 }}
          disabled={
            buttonsDisabled || (pageType === "anime" && selectedIds.size === 0)
          }
          onClick={handleScrapeAndDownload}
        >
          Scrape & Download
        </Button>
      </Box>
    </Box>
  );
};

export default SourcePage;
