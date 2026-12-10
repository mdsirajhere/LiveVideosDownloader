import {
  EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource,
  Input, MP4, Mp4OutputFormat, Output, StreamTarget, UrlSource, WEBM
} from './vendor/mediabunny.min.mjs';

function openInput(url) {
  const source = new UrlSource(url, {
    maxCacheSize: 12 * 1024 * 1024,
    getRetryDelay: attempts => attempts < 2 ? 1 : null,
    fetchFn: (input, options) => fetch(input, {
      ...options,
      signal: AbortSignal.any([options?.signal, AbortSignal.timeout(30000)].filter(Boolean))
    })
  });
  return new Input({ formats: [MP4, WEBM], source });
}

async function copyPackets(track, destination) {
  const decoderConfig = await track.getDecoderConfig();
  if (!decoderConfig) throw new Error('The source could not provide its decoder configuration.');
  let first = true;
  for await (const packet of new EncodedPacketSink(track).packets()) {
    await destination.add(packet, first ? { decoderConfig } : undefined);
    first = false;
  }
  if (first) throw new Error('One of the media tracks was empty.');
  destination.close();
}

export async function combineMp4Tracks({ videoUrl, audioUrl, tier }, writable) {
  const videoInput = openInput(videoUrl);
  const audioInput = openInput(audioUrl);
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'fragmented' }),
    target: new StreamTarget(writable, { chunked: true, chunkSize: 1024 * 1024 })
  });
  try {
    const [video, audio] = await Promise.all([videoInput.getPrimaryVideoTrack(), audioInput.getPrimaryAudioTrack()]);
    if (!video || !audio) throw new Error('The source could not provide both video and audio.');
    const [width, height] = await Promise.all([video.getDisplayWidth(), video.getDisplayHeight()]);
    if (tier && Math.abs(Math.min(width, height) - tier) > 8) throw new Error('The source did not return the selected resolution.');
    const videoSource = new EncodedVideoPacketSource(await video.getCodec());
    const audioSource = new EncodedAudioPacketSource(await audio.getCodec());
    output.addVideoTrack(videoSource);
    output.addAudioTrack(audioSource);
    await output.start();
    await Promise.all([copyPackets(video, videoSource), copyPackets(audio, audioSource)]);
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  } finally {
    videoInput.dispose();
    audioInput.dispose();
  }
}
