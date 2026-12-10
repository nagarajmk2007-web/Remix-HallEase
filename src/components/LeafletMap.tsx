import { useEffect, useRef } from 'react';
import L from 'leaflet';

function createVenueMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'hallease-map-pin',
    html: `<div style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 6px rgba(15,23,42,0.35));">
      <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="#0F766E" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/>
        <circle cx="12" cy="10" r="3" fill="#FFFFFF" stroke="#0F766E" stroke-width="1.5"/>
      </svg>
    </div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 30],
    popupAnchor: [0, -28],
  });
}

function createHighContrastMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'hallease-map-pin-hc',
    html: `<div style="position:relative;width:48px;height:52px;display:flex;align-items:flex-start;justify-content:center;">
      <span class="hallease-pin-ring"></span>
      <span style="position:absolute;left:50%;bottom:1px;transform:translateX(-50%);width:10px;height:4px;border-radius:9999px;background:rgba(15,23,42,0.55);"></span>
      <svg xmlns="http://www.w3.org/2000/svg" width="44" height="46" viewBox="0 0 36 40" style="position:relative;z-index:2;filter:drop-shadow(0 4px 10px rgba(15,23,42,0.55));">
        <path d="M18 2C10.268 2 4 8.268 4 16c0 9.6 11.4 19.8 13.15 21.3a1.3 1.3 0 0 0 1.7 0C20.6 35.8 32 25.6 32 16c0-7.732-6.268-14-14-14z" fill="#DC2626" stroke="#0F172A" stroke-width="2.6"/>
        <path d="M18 3.6C11.15 3.6 5.6 9.15 5.6 16c0 8.2 9.8 17.5 12.4 19.85C20.6 33.5 30.4 24.2 30.4 16c0-6.85-5.55-12.4-12.4-12.4z" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>
        <circle cx="18" cy="15.5" r="5.5" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.6"/>
        <circle cx="18" cy="15.5" r="2.3" fill="#DC2626"/>
      </svg>
    </div>`,
    iconSize: [48, 52],
    iconAnchor: [24, 48],
    popupAnchor: [0, -44],
  });
}

export function buildGoogleMapsDirectionsUrl(
  latitude: number,
  longitude: number,
  fallbackAddress?: string
): string {
  const hasCoords =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0);
  const dest = hasCoords
    ? `${latitude.toFixed(6)},${longitude.toFixed(6)}`
    : fallbackAddress || '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

interface LeafletMapProps {
  latitude: number;
  longitude: number;
  title?: string;
  subtitle?: string;
  zoom?: number;
  heightClass?: string;
  editable?: boolean;
  interactive?: boolean;
  highContrastMarker?: boolean;
  autoZoomOnOpen?: boolean;
  recenterNonce?: number;
  onCoordinateChange?: (lat: number, lng: number) => void;
}

export function LeafletMap({
  latitude,
  longitude,
  title,
  subtitle,
  zoom = 15,
  heightClass = 'h-[320px]',
  editable = false,
  interactive = true,
  highContrastMarker = false,
  autoZoomOnOpen = false,
  recenterNonce = 0,
  onCoordinateChange,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const callbackRef = useRef(onCoordinateChange);
  const initialCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    callbackRef.current = onCoordinateChange;
  }, [onCoordinateChange]);

  const safeLat =
    Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 && (latitude !== 0 || longitude !== 0)
      ? latitude
      : 12.9716;
  const safeLng =
    Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 && (latitude !== 0 || longitude !== 0)
      ? longitude
      : 77.5946;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    initialCoordsRef.current = { lat: safeLat, lng: safeLng };
    const startZoom = autoZoomOnOpen ? Math.max(zoom - 4, 11) : zoom;

    const map = L.map(el, {
      center: [safeLat, safeLng],
      zoom: startZoom,
      zoomControl: interactive,
      dragging: interactive,
      scrollWheelZoom: false,
      doubleClickZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
      attributionControl: interactive,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const marker = L.marker([safeLat, safeLng], {
      icon: highContrastMarker ? createHighContrastMarkerIcon() : createVenueMarkerIcon(),
      draggable: editable,
    }).addTo(map);

    if (title && !editable && interactive) {
      const popupEl = document.createElement('div');
      popupEl.style.fontSize = '12px';
      const strong = document.createElement('strong');
      strong.textContent = title;
      popupEl.appendChild(strong);
      if (subtitle) {
        const sub = document.createElement('div');
        sub.style.color = '#475569';
        sub.style.marginTop = '2px';
        sub.textContent = subtitle;
        popupEl.appendChild(sub);
      }
      marker.bindPopup(popupEl);
    }

    if (editable) {
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        callbackRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });
      map.on('click', (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        callbackRef.current?.(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
      const target = initialCoordsRef.current ?? { lat: safeLat, lng: safeLng };
      if (autoZoomOnOpen) {
        map.flyTo([target.lat, target.lng], zoom, { animate: true, duration: 0.7 });
      } else {
        map.setView([target.lat, target.lng], zoom, { animate: false });
      }
    }, 110);

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(el);

    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Initialize map instance once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, interactive, highContrastMarker]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    marker.setLatLng([safeLat, safeLng]);
    map.panTo([safeLat, safeLng], { animate: true });
  }, [safeLat, safeLng]);

  useEffect(() => {
    if (recenterNonce === 0) return;
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    marker.setLatLng([safeLat, safeLng]);
    map.invalidateSize();
    map.flyTo([safeLat, safeLng], zoom, { animate: true, duration: 0.65 });
  }, [recenterNonce, safeLat, safeLng, zoom]);

  return (
    <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      {editable && (
        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600 flex items-center justify-between gap-2">
          <span>Click anywhere on the map or drag the pin to place hall marker.</span>
          <span className="tabular font-medium text-slate-700 shrink-0">
            {safeLat.toFixed(6)}, {safeLng.toFixed(6)}
          </span>
        </div>
      )}
    </div>
  );
}
