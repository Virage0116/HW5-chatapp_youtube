import { useRef } from 'react';
import {
  LineChart,
  BarChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

const ACCENT = 'rgba(99,102,241,0.85)';
const ACCENT_FILL = 'rgba(99,102,241,0.65)';

function MetricTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  return (
    <div
      style={{
        background: 'rgba(15,15,35,0.92)',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 10,
        padding: '0.65rem 0.9rem',
        fontSize: '0.82rem',
        fontFamily: 'Inter,sans-serif',
        color: '#e2e8f0',
        boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
        maxWidth: 280,
      }}
    >
      <p style={{ margin: '0 0 0.25rem', fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {item?.label || label}
      </p>
      <p style={{ margin: 0, color: ACCENT }}>
        {payload[0]?.name}: <strong>{Number(payload[0]?.value).toLocaleString()}</strong>
      </p>
    </div>
  );
}

function exportChartPng(svgContainer, filename) {
  const svg = svgContainer?.querySelector('svg');
  if (!svg) return;
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const svgData = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width * 2;
    canvas.height = img.height * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#0f0f23';
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.drawImage(img, 0, 0);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

export default function MetricTimeChart({ data, metric, title, chartStyle = 'line', enlarged = false, onEnlarge }) {
  const ref = useRef(null);
  if (!data?.length) return null;

  const height = enlarged ? 480 : 280;
  const chartTitle = title || `${metric} Over Time`;
  const Chart = chartStyle === 'bar' ? BarChart : LineChart;

  return (
    <div ref={ref} className={`metric-chart-wrap${enlarged ? ' metric-chart-enlarged' : ''}`}>
      <div className="metric-chart-header">
        <span className="metric-chart-title">{chartTitle}</span>
        <button
          className="metric-chart-dl"
          onClick={(e) => {
            e.stopPropagation();
            exportChartPng(ref.current, `${metric}-vs-time.png`);
          }}
        >
          ⬇ Download
        </button>
      </div>
      <div
        className="metric-chart-body"
        onClick={!enlarged && onEnlarge ? onEnlarge : undefined}
        style={!enlarged ? { cursor: 'zoom-in' } : undefined}
      >
        <ResponsiveContainer width="100%" height={height}>
          <Chart data={data} margin={{ top: 8, right: 20, left: 0, bottom: enlarged ? 72 : 48 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: enlarged ? 11 : 10, fontFamily: 'Inter,sans-serif' }}
              axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
              tickLine={false}
              angle={-35}
              textAnchor="end"
              interval={enlarged ? 0 : 'preserveStartEnd'}
            />
            <YAxis
              tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11, fontFamily: 'Inter,sans-serif' }}
              axisLine={false}
              tickLine={false}
              width={60}
              tickFormatter={(v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v)}
            />
            <Tooltip content={<MetricTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
            {chartStyle === 'bar' ? (
              <Bar dataKey="value" name={metric} fill={ACCENT_FILL} radius={[4, 4, 0, 0]} />
            ) : (
              <Line type="monotone" dataKey="value" name={metric} stroke={ACCENT} strokeWidth={2} dot={{ r: 3, fill: ACCENT }} activeDot={{ r: 5 }} />
            )}
          </Chart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
