'use client';

import { useEffect, useRef, useState } from 'react';

const WORLD_SIZE = 256;
const DEFAULT_CENTER = { latitude: 35.7, longitude: 51.4 };
const project = (point, zoom) => {
  const size = WORLD_SIZE * 2 ** zoom;
  const latitude = Math.max(-85.0511, Math.min(85.0511, point.latitude)) * Math.PI / 180;
  return {
    x: (point.longitude + 180) / 360 * size,
    y: (1 - Math.log(Math.tan(latitude) + 1 / Math.cos(latitude)) / Math.PI) / 2 * size,
  };
};
const unproject = (x, y, zoom) => {
  const size = WORLD_SIZE * 2 ** zoom;
  return {
    longitude: x / size * 360 - 180,
    latitude: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / size))) * 180 / Math.PI,
  };
};

export default function RescuerCoverageMap({ latitude, longitude, radiusKm, onPick }) {
  const host = useRef(null);
  const gesture = useRef(null);
  const [width, setWidth] = useState(640);
  const [height, setHeight] = useState(340);
  const [view, setView] = useState({ ...DEFAULT_CENTER, zoom: 9 });
  const hasPoint = Number.isFinite(latitude) && Number.isFinite(longitude);

  useEffect(() => {
    if (!host.current || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width);
      setHeight(entry.contentRect.height);
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (hasPoint) setView((current) => ({ ...current, latitude, longitude, zoom: Math.min(current.zoom, 12) }));
  }, [latitude, longitude, hasPoint]);

  const zoom = view.zoom;
  const center = project(view, zoom);
  const left = center.x - width / 2;
  const top = center.y - height / 2;
  const tiles = [];
  const minX = Math.floor(left / WORLD_SIZE);
  const maxX = Math.floor((left + width) / WORLD_SIZE);
  const minY = Math.floor(top / WORLD_SIZE);
  const maxY = Math.floor((top + height) / WORLD_SIZE);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const count = 2 ** zoom;
      if (y < 0 || y >= count) continue;
      const wrappedX = ((x % count) + count) % count;
      tiles.push(
        <img
          key={`${zoom}-${x}-${y}`}
          src={`https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`}
          alt=""
          draggable="false"
          referrerPolicy="no-referrer"
          style={{ position: 'absolute', width: WORLD_SIZE, height: WORLD_SIZE, maxWidth: 'none', left: x * WORLD_SIZE - left, top: y * WORLD_SIZE - top }}
        />
      );
    }
  }

  const point = hasPoint ? { latitude, longitude } : null;
  const projectedPoint = point ? project(point, zoom) : null;
  const markerX = projectedPoint ? projectedPoint.x - left : null;
  const markerY = projectedPoint ? projectedPoint.y - top : null;
  const metersPerPixel = point ? 156543.03392 * Math.cos(point.latitude * Math.PI / 180) / 2 ** zoom : 1;
  const circleRadius = point ? Math.min(1200, radiusKm * 1000 / metersPerPixel) : 0;

  function handlePointerDown(event) {
    if (event.target.closest('button, a')) return;
    gesture.current = { x: event.clientX, y: event.clientY, center, zoom, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    if (!gesture.current) return;
    const start = gesture.current;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) start.moved = true;
    if (start.moved) setView({ ...unproject(start.center.x - dx, start.center.y - dy, start.zoom), zoom: start.zoom });
  }

  function handlePointerUp(event) {
    const start = gesture.current;
    if (!start) return;
    if (!start.moved) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const worldX = start.center.x - width / 2 + event.clientX - bounds.left;
      const worldY = start.center.y - height / 2 + event.clientY - bounds.top;
      onPick(unproject(worldX, worldY, start.zoom));
    }
    gesture.current = null;
  }

  return (
    <div className="rescuer-map-wrap">
      <div
        ref={host}
        className="rescuer-coverage-map"
        role="application"
        aria-label="برای انتخاب مرکز محدوده روی نقشه کلیک کنید؛ برای حرکت نقشه آن را بکشید."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { gesture.current = null; }}
      >
        {tiles}
        {point ? (
          <>
            <div className="rescuer-map-radius" style={{ width: circleRadius * 2, height: circleRadius * 2, left: markerX - circleRadius, top: markerY - circleRadius }} />
            <span className="rescuer-map-pin" style={{ left: markerX, top: markerY }} aria-label="مرکز محدودهٔ فعالیت" />
          </>
        ) : <div className="rescuer-map-prompt">برای تعیین نقطهٔ دقیق، روی نقشه کلیک کنید.</div>}
        <div className="rescuer-map-controls">
          <button type="button" aria-label="بزرگ‌نمایی" disabled={zoom >= 18} onClick={() => setView((current) => ({ ...current, zoom: Math.min(18, current.zoom + 1) }))}>+</button>
          <button type="button" aria-label="کوچک‌نمایی" disabled={zoom <= 4} onClick={() => setView((current) => ({ ...current, zoom: Math.max(4, current.zoom - 1) }))}>−</button>
          {point ? <button type="button" onClick={() => setView((current) => ({ ...current, latitude, longitude, zoom: 9 }))}>نمایش محدوده</button> : null}
        </div>
        <a className="rescuer-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
      </div>
      <p className="text-sm text-muted">مرکز و شعاع پوشش با دایرهٔ نارنجی مشخص می‌شود. برای تغییر مرکز، نقطهٔ دیگری روی نقشه انتخاب کنید.</p>
    </div>
  );
}
