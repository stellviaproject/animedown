import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Slider, TextField, Button, List, ListItem,
  ListItemText, IconButton, Paper, Grid, Divider, Tooltip,
  Select, MenuItem, FormControl, InputLabel
} from '@mui/material';
import { ArrowUpward, ArrowDownward, Delete, Add, Save, Restore } from '@mui/icons-material';
import { defaultConfig, ExtensionConfig, CloudType, CloudMap } from '../models/configuration';
import { saveConfig, loadConfig } from '../listeners/configuration_listener';
import { Checkbox, FormControlLabel } from '@mui/material';

const ConfigurationPage: React.FC = () => {
  const [config, setConfig] = useState<ExtensionConfig>(defaultConfig);
  const [newCloud, setNewCloud] = useState<CloudType | ''>('');

  useEffect(() => {
    loadConfig().then((config) => {
      setConfig(config);
    });
  }, []);

  const handleConfigChange = (name: keyof ExtensionConfig, value: any) => {
    setConfig(prev => ({ ...prev, [name]: value }));
  };

  const handleCloudMove = (index: number, direction: 'up' | 'down') => {
    const newPriority = [...config.cloudPriority];
    const to = direction === 'up' ? index - 1 : index + 1;
    if (to < 0 || to >= newPriority.length) return;
    [newPriority[index], newPriority[to]] = [newPriority[to], newPriority[index]];
    handleConfigChange('cloudPriority', newPriority);
  };

  const handleCloudRemove = (index: number) => {
    const newPriority = config.cloudPriority.filter((_, i) => i !== index);
    handleConfigChange('cloudPriority', newPriority);
  };

  const handleCloudAdd = () => {
    if (newCloud && !config.cloudPriority.includes(newCloud)) {
      handleConfigChange('cloudPriority', [...config.cloudPriority, newCloud]);
      setNewCloud('');
    }
  };

  const handleSave = () => {
    saveConfig(config);
  };

  const handleReset = () => {
    setConfig(defaultConfig);
  };

  const availableClouds = Object.keys(CloudMap).filter(
    (key) => !config.cloudPriority.includes(key as CloudType)
  ) as CloudType[];

  return (
    <Box sx={{ width: '100%', margin: 'auto', bgcolor: 'background.paper', pl: 1, pr: 1, pt: '0px' }}>
      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography gutterBottom>Concurrent Downloads: <strong>{config.concurrentDownloads}</strong></Typography>
        <Slider value={config.concurrentDownloads} onChange={(_, val) => handleConfigChange('concurrentDownloads', val)} step={1} marks min={1} max={5} valueLabelDisplay="auto" />

        {/* <Typography gutterBottom sx={{ mt: 2 }}>Concurrent Scrapes: <strong>{config.concurrentScrapes}</strong></Typography>
        <Slider value={config.concurrentScrapes} onChange={(_, val) => handleConfigChange('concurrentScrapes', val)} step={1} marks min={1} max={5} valueLabelDisplay="auto" /> */}
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography gutterBottom>Download Cloud Priority</Typography>
        <List dense>
          {config.cloudPriority.map((cloud, index) => (
            <ListItem key={cloud} secondaryAction={
              <>
                <Tooltip title="Move Up"><IconButton edge="end" size="small" onClick={() => handleCloudMove(index, 'up')} disabled={index === 0}><ArrowUpward /></IconButton></Tooltip>
                <Tooltip title="Move Down"><IconButton edge="end" size="small" onClick={() => handleCloudMove(index, 'down')} disabled={index === config.cloudPriority.length - 1}><ArrowDownward /></IconButton></Tooltip>
                <Tooltip title="Remove"><IconButton edge="end" size="small" onClick={() => handleCloudRemove(index)}><Delete /></IconButton></Tooltip>
              </>
            }>
              <ListItemText primary={`${index + 1}. ${CloudMap[cloud]}`} />
            </ListItem>
          ))}
        </List>
        <Box sx={{ display: 'flex', mt: 1 }}>
          <FormControl fullWidth sx={{ mr: 1 }} size="small">
            <InputLabel>Add Cloud</InputLabel>
            <Select
              value={newCloud}
              label="Add Cloud"
              onChange={(e) => setNewCloud(e.target.value as CloudType)}
            >
              {availableClouds.map((key) => (
                <MenuItem key={key} value={key}>
                  {CloudMap[key]}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button variant="contained" onClick={handleCloudAdd} startIcon={<Add />} disabled={!newCloud}>Add</Button>
        </Box>
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <FormControlLabel
          control={<Checkbox checked={config.useXDM} onChange={(e) => handleConfigChange('useXDM', e.target.checked)} />}
          label="Use Xtreme Download Manager (XDM)"
        />
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Grid container spacing={2}  display='flex' flexDirection='row'>
          <Grid size={{xs:12, sm:6}} >
            <TextField label="Output Sub-folder" fullWidth variant="outlined" value={config.outputFolder} onChange={(e) => handleConfigChange('outputFolder', e.target.value)} helperText="Relative to browser's download folder" />
          </Grid>
          <Grid size={{xs:12, sm:6}}>
            <TextField label="Request Timeout (seconds)" fullWidth type="number" variant="outlined" value={config.requestTimeout} onChange={(e) => handleConfigChange('requestTimeout', parseInt(e.target.value, 10) || 0)} />
          </Grid>
        </Grid>
      </Paper>

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, mt: 2 }}>
        <Button variant="outlined" color="secondary" onClick={handleReset} startIcon={<Restore />}>Reset to Defaults</Button>
        <Button variant="contained" color="primary" onClick={handleSave} startIcon={<Save />}>Save Configuration</Button>
      </Box>
    </Box>
  );
};

export default ConfigurationPage;