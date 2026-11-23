import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { buildStaticMapUrl } from '../utils/staticMapUrlBuilder';

interface MiniMapPreviewProps {
  hallName: string;
  location: string;
  latitude: number;
  longitude: number;
}

export function MiniMapPreview({
  hallName,
  location,
  latitude,
  longitude,
}: MiniMapPreviewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const hasValidCoordinates =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

  const mapUrl = useMemo(() => {
    if (!hasValidCoordinates) return '';
    const coord = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
    return buildStaticMapUrl({
      center: coord,
      zoom: 14,
      size: '400x140',
      scale: 2,
      maptype: 'roadmap',
      markers: [`size:mid|color:0x0F766E|${coord}`],
    });
  }, [hasValidCoordinates, latitude, longitude]);

  if (!hasValidCoordinates) {
    return null;
  }

  const coordLabel = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;

  return (
    <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-50">
      <div className="px-2.5 py-1.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 truncate">
          <MapPin className="w-3 h-3 text-teal-700 shrink-0" aria-hidden="true" />
          <span className="truncate">{location}</span>
        </span>
        <span className="tabular text-slate-500 shrink-0">{coordLabel}</span>
      </div>

      {mapUrl && !imgFailed ? (
        <img
          src={mapUrl}
          alt={`Neighborhood street map around ${hallName} in ${location}`}
          width={400}
          height={140}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          onError={() => setImgFailed(true)}
          className="w-full h-[116px] object-cover block bg-slate-100"
        />
      ) : (
        <div className="h-[116px] px-3 flex flex-col items-center justify-center gap-1 text-center bg-slate-50">
          <MapPin className="w-4 h-4 text-teal-700" aria-hidden="true" />
          <div className="text-xs font-medium text-slate-700">{location}</div>
          <div className="tabular text-[11px] text-slate-500">{coordLabel}</div>
        </div>
      )}
    </div>
  );
}
