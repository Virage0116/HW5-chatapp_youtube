import { useState, useRef } from 'react';
import './YouTubeDownload.css';

const API = process.env.REACT_APP_API_URL || '';

export default function YouTubeDownload() {
  const [channelUrl, setChannelUrl] = useState('');
  const [maxVideos, setMaxVideos] = useState(10);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [statusMessage, setStatusMessage] = useState('');
  const [result, setResult] = useState(null);
  const [channelTitle, setChannelTitle] = useState('');
  const [error, setError] = useState('');
  const esRef = useRef(null);

  const handleDownload = () => {
    if (esRef.current) esRef.current.close();
    setLoading(true);
    setError('');
    setResult(null);
    setProgress({ current: 0, total: 0 });
    setStatusMessage('Connecting…');
    setChannelTitle('');

    const params = new URLSearchParams({
      url: channelUrl.trim(),
      maxVideos: String(Math.min(Math.max(1, maxVideos), 100)),
    });

    const es = new EventSource(`${API}/api/youtube/channel-videos?${params}`);
    esRef.current = es;

    es.onmessage = (event) => {
      const d = JSON.parse(event.data);
      switch (d.type) {
        case 'status':
          setStatusMessage(d.message);
          break;
        case 'start':
          setProgress({ current: 0, total: d.total });
          setChannelTitle(d.channelTitle);
          setStatusMessage(`Downloading ${d.total} videos from ${d.channelTitle}…`);
          break;
        case 'progress':
          setProgress({ current: d.current, total: d.total });
          setStatusMessage(`(${d.current}/${d.total}) ${d.videoTitle}`);
          break;
        case 'complete':
          setResult(d.data);
          setChannelTitle(d.channelTitle || channelTitle);
          setLoading(false);
          setStatusMessage(`Done! Downloaded data for ${d.data.length} videos.`);
          es.close();
          break;
        case 'error':
          setError(d.message);
          setLoading(false);
          es.close();
          break;
        default:
          break;
      }
    };

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) return;
      setError('Connection lost — check that the server is running.');
      setLoading(false);
      es.close();
    };
  };

  const handleCancel = () => {
    if (esRef.current) esRef.current.close();
    setLoading(false);
    setStatusMessage('Cancelled.');
  };

  const handleSaveJson = () => {
    if (!result) return;
    const name = channelTitle
      ? channelTitle.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()
      : 'youtube-channel';
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}_data.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pct = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <div className="yt-page">
      <div className="yt-card">
        <div className="yt-header">
          <span className="yt-icon">▶</span>
          <div>
            <h2>YouTube Channel Download</h2>
            <p className="yt-subtitle">Download video metadata &amp; transcripts as JSON</p>
          </div>
        </div>

        <div className="yt-form">
          <label className="yt-label">Channel URL</label>
          <input
            type="url"
            className="yt-input"
            placeholder="https://www.youtube.com/@channel"
            value={channelUrl}
            onChange={(e) => setChannelUrl(e.target.value)}
            disabled={loading}
          />

          <label className="yt-label">Max Videos</label>
          <input
            type="number"
            className="yt-input yt-input-short"
            min="1"
            max="100"
            value={maxVideos}
            onChange={(e) => setMaxVideos(parseInt(e.target.value) || 10)}
            disabled={loading}
          />
          <p className="yt-hint">1–100 (default 10)</p>

          <div className="yt-actions">
            <button
              className="yt-btn yt-btn-primary"
              onClick={handleDownload}
              disabled={loading || !channelUrl.trim()}
            >
              {loading ? 'Downloading…' : 'Download Channel Data'}
            </button>
            {loading && (
              <button className="yt-btn yt-btn-cancel" onClick={handleCancel}>
                Cancel
              </button>
            )}
          </div>
        </div>

        {(loading || statusMessage) && (
          <div className="yt-progress-section">
            <div className="yt-progress-track">
              <div className="yt-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <p className="yt-status">{statusMessage}</p>
          </div>
        )}

        {error && <p className="yt-error">{error}</p>}

        {result && (
          <div className="yt-result">
            <p className="yt-result-summary">
              <strong>{result.length}</strong> video{result.length !== 1 ? 's' : ''} ready
              {channelTitle ? ` from ${channelTitle}` : ''}
            </p>
            <button className="yt-btn yt-btn-save" onClick={handleSaveJson}>
              Save as JSON
            </button>

            <div className="yt-preview">
              <p className="yt-preview-title">Preview (first 3):</p>
              {result.slice(0, 3).map((v, i) => (
                <div key={i} className="yt-preview-item">
                  <span className="yt-preview-name">{v.title}</span>
                  <span className="yt-preview-meta">
                    {v.duration} · {v.viewCount.toLocaleString()} views
                    {v.transcript ? ' · transcript ✓' : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
