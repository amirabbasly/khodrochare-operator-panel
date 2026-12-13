'use client';

import { useEffect, useRef, useState } from 'react';

const DEFAULT_CENTER = [35.7, 51.4];
const PIN_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42" aria-hidden="true">
    <path d="M17 1C8.2 1 1 8.1 1 16.8 1 28 17 41 17 41s16-13 16-24.2C33 8.1 25.8 1 17 1Z" fill="#e96822" stroke="#fff" stroke-width="2"/>
    <circle cx="17" cy="16.5" r="6" fill="#fff"/>
  </svg>`;

export default function RescuerCoverageMap({ latitude, longitude, radiusKm, onPick }) {
  const host = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const circle = useRef(null);
  const onPickRef = useRef(onPick);
  const centerRef = useRef(null);
  const [mapError, setMapError] = useState(false);

  useEffect(() => { onPickRef.current = onPick; }, [onPick]);

  useEffect(() => {
    let disposed = false;
    let instance;
    import('leaflet').then(({ default: L }) => {
      if (disposed || !host.current) return;
      const hasPoint = Number.isFinite(latitude) && Number.isFinite(longitude);
      const initialCenter = hasPoint ? [latitude, longitude] : DEFAULT_CENTER;
      instance = L.map(host.current, {
        center: initialCenter,
        zoom: hasPoint ? 11 : 9,
        zoomControl: false,
        attributionControl: true,
        scrollWheelZoom: true,
      });
      setMapError(false);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(instance);
      L.control.zoom({ position: 'topleft' }).addTo(instance);
      instance.on('click', (event) => {
        onPickRef.current({ latitude: event.latlng.lat, longitude: event.latlng.lng });
      });
      map.current = instance;
      centerRef.current = hasPoint ? `${latitude},${longitude}` : null;
      if (hasPoint) {
        const icon = L.divIcon({ className: 'rescuer-leaflet-marker', html: PIN_ICON, iconSize: [34, 42], iconAnchor: [17, 41] });
        marker.current = L.marker(initialCenter, { icon, draggable: true }).addTo(instance);
        marker.current.on('dragend', () => {
          const point = marker.current.getLatLng();
          onPickRef.current({ latitude: point.lat, longitude: point.lng });
        });
        circle.current = L.circle(initialCenter, { radius: Number(radiusKm || 60) * 1000, color: '#e96822', weight: 2, fillColor: '#f28a4b', fillOpacity: 0.16 }).addTo(instance);
      }
      window.setTimeout(() => instance?.invalidateSize(), 0);
    }).catch(() => {
      if (!disposed) setMapError(true);
    });

    return () => {
      disposed = true;
      instance?.remove();
      map.current = null;
      marker.current = null;
      circle.current = null;
    };
    // Create one Leaflet instance for each mounted map container.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const hasPoint = Number.isFinite(latitude) && Number.isFinite(longitude);
    if (!hasPoint) {
      marker.current?.remove();
      circle.current?.remove();
      marker.current = null;
      circle.current = null;
      centerRef.current = null;
      return;
    }
    import('leaflet').then(({ default: L }) => {
      if (!map.current) return;
      const point = [latitude, longitude];
      const signature = `${latitude},${longitude}`;
      const moved = centerRef.current !== signature;
      const icon = L.divIcon({ className: 'rescuer-leaflet-marker', html: PIN_ICON, iconSize: [34, 42], iconAnchor: [17, 41] });
      if (!marker.current) {
        marker.current = L.marker(point, { icon, draggable: true }).addTo(instance);
        marker.current.on('dragend', () => {
          const position = marker.current.getLatLng();
          onPickRef.current({ latitude: position.lat, longitude: position.lng });
        });
      } else {
        marker.current.setLatLng(point);
        marker.current.setIcon(icon);
      }
      if (!circle.current) circle.current = L.circle(point, { color: '#e96822', weight: 2, fillColor: '#f28a4b', fillOpacity: 0.16 }).addTo(instance);
      circle.current.setLatLng(point);
      circle.current.setRadius(Number(radiusKm || 60) * 1000);
      if (moved) {
        instance.setView(point, Math.min(instance.getZoom(), 11), { animate: false });
        centerRef.current = signature;
      }
    });
  }, [latitude, longitude, radiusKm]);

  return (
    <div className="rescuer-map-wrap">
      <div ref={host} className="rescuer-coverage-map" role="application" aria-label="نقشه محدوده فعالیت امدادگر؛ برای انتخاب مرکز روی نقشه کلیک کنید یا نشانگر را جابه‌جا کنید." />
      <p className="text-sm text-muted">برای تعیین مرکز، روی نقشه کلیک کنید یا نشانگر را بکشید. دایرهٔ نارنجی محدودهٔ پوشش {radiusKm} کیلومتری را نشان می‌دهد.</p>
      {mapError ? <p className="rescuer-map-error" role="alert">نقشه بارگذاری نشد؛ اتصال اینترنت را بررسی کنید.</p> : null}
    </div>
  );
}
