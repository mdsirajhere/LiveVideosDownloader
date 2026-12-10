import { combineMp4Tracks } from './mux-media.mjs';

const status = document.getElementById('status');
const progress = document.getElementById('progress');
const filenameLabel = document.getElementById('filename');

async function waitForDownload(id) {
  let listener;
  try {
    return await new Promise((resolve, reject) => {
      function finish(state) {
        if (state === 'complete') resolve();
        if (state === 'interrupted') reject(new Error('Your browser could not save the MP4.'));
      }
      listener = delta => {
        if (delta.id === id) finish(delta.state?.current);
      };
      chrome.downloads.onChanged.addListener(listener);
      chrome.downloads.search({ id }).then(([item]) => finish(item?.state), reject);
    });
  } finally {
    if (listener) chrome.downloads.onChanged.removeListener(listener);
  }
}

async function saveQualityDownload() {
  const jobId = location.hash.slice(1);
  const job = await chrome.runtime.sendMessage({ action: 'takeYouTubeQualityJob', jobId });
  if (!job) throw new Error('This request expired. Start it again from Live Video Downloader.');
  const { format, filename } = job;
  filenameLabel.textContent = filename;

  const root = await navigator.storage.getDirectory();
  const directory = await root.getDirectoryHandle('quality-downloads', { create: true });
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for await (const [name, entry] of directory.entries()) {
    if (entry.kind === 'file' && (await entry.getFile()).lastModified < cutoff) {
      await directory.removeEntry(name).catch(() => {});
    }
  }
  const tempName = `${jobId}.mp4`;
  let objectUrl;
  try {
    const file = await directory.getFileHandle(tempName, { create: true });
    await combineMp4Tracks(format, await file.createWritable());
    objectUrl = URL.createObjectURL(await file.getFile());
    const id = await chrome.downloads.download({ url: objectUrl, filename, saveAs: false });
    status.textContent = 'Saving the MP4 to your downloads.';
    await waitForDownload(id);
    document.querySelector('h1').textContent = 'Download complete';
    status.textContent = 'Your MP4 contains both video and audio.';
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    await directory.removeEntry(tempName).catch(() => {});
  }
}

try {
  await saveQualityDownload();
} catch (err) {
  document.querySelector('h1').textContent = 'Download unavailable';
  console.warn('Could not prepare the selected media quality:', err?.message || err);
  status.textContent = err?.message
    ? `${err.message} Try another quality or re-open the link.`
    : 'The companion could not save this quality. Try another quality or Best available.';
} finally {
  progress.hidden = true;
}
