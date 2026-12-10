import { MapPin } from 'lucide-react';
import { LeafletMap } from './LeafletMap';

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
  const hasValidCoordinates =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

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

      <div aria-label={`Neighborhood map for ${hallName}`}>
        <LeafletMap
          latitude={latitude}
          longitude={longitude}
          zoom={14}
          heightClass="h-[116px] border-0 rounded-none"
          interactive={false}
          editable={false}
        />
      </div>
    </div>
  );
}
