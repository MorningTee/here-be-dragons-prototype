// Persistence: world map in localStorage, export/import as JSON, and the run log.
import { serializeMap, deserializeMap, createStarterMap } from './map.js';

const KEY_MAP = 'hbd.map';
const KEY_LOG = 'hbd.runlog';

export function loadMap() {
  try {
    const raw = localStorage.getItem(KEY_MAP);
    if (raw) return deserializeMap(JSON.parse(raw));
  } catch (err) {
    console.warn('Saved map unreadable, using starter map.', err);
  }
  return createStarterMap();
}

export function saveMap(map) {
  localStorage.setItem(KEY_MAP, JSON.stringify(serializeMap(map)));
}

export function loadLog() {
  try {
    const raw = localStorage.getItem(KEY_LOG);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Run log unreadable.', err);
  }
  return [];
}

export function saveLog(log) {
  localStorage.setItem(KEY_LOG, JSON.stringify(log));
}

const KEY_CAMPAIGN = 'hbd.campaign';

// Campaign = the runs on one map until a Dragon is slain.
export function loadCampaign() {
  const fresh = { number: 1, runs: 0, totalScore: 0, won: false, unknownsWithoutDragon: 0 };
  try {
    const raw = localStorage.getItem(KEY_CAMPAIGN);
    if (raw) return { ...fresh, ...JSON.parse(raw) }; // older saves lack newer fields
  } catch (err) {
    console.warn('Campaign state unreadable.', err);
  }
  return fresh;
}

export function saveCampaign(c) {
  localStorage.setItem(KEY_CAMPAIGN, JSON.stringify(c));
}

export function resetAll() {
  localStorage.removeItem(KEY_MAP);
  localStorage.removeItem(KEY_LOG);
  localStorage.removeItem(KEY_CAMPAIGN);
}

function download(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

export function exportMap(map) {
  download(`hbd-map-${stamp()}.json`, serializeMap(map));
}

export function downloadLog(log) {
  download(`hbd-runlog-${stamp()}.json`, log);
}

// Opens a file picker; resolves with a validated map (or rejects with an Error).
export function pickMapFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files && input.files[0];
      if (!file) return reject(new Error('No file chosen.'));
      try {
        resolve(deserializeMap(JSON.parse(await file.text())));
      } catch (err) {
        reject(err);
      }
    };
    input.click();
  });
}
