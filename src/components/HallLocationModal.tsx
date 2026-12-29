import { useState, type FormEvent } from 'react';
import { Crosshair, ExternalLink, MapPin, Search, X } from 'lucide-react';
import { HallEaseAPI } from '../api';
import type { Hall } from '../types';
import { buildGoogleMapsDirectionsUrl, LeafletMap } from './LeafletMap';

interface HallLocationModalProps {
  hall: Hall;
  mode?: 'admin' | 'owner';
  onClose: () => void;
  onSaved: (hall: Hall) => void;
}

export function HallLocationModal({
  hall,
  mode = 'admin',
  onClose,
  onSaved,
}: HallLocationModalProps) {
  const [name, setName] = useState(hall.name || '');
  const [location, setLocation] = useState(hall.location || '');
  const [fullAddress, setFullAddress] = useState(hall.full_address || '');
  const [villageOrTown, setVillageOrTown] = useState(hall.village_or_town || '');
  const [city, setCity] = useState(hall.city || '');
  const [district, setDistrict] = useState(hall.district || '');
  const [stateName, setStateName] = useState(hall.state || '');
  const [pinCode, setPinCode] = useState(hall.pin_code || '');
  const [latitude, setLatitude] = useState(hall.latitude || 12.9716);
  const [longitude, setLongitude] = useState(hall.longitude || 77.5946);

  const [recenterNonce, setRecenterNonce] = useState(0);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleLocateAddress = async () => {
    setError('');
    setNotice('');
    const query = [fullAddress, villageOrTown, city, district, stateName, pinCode]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    if (!query) {
      setError('Enter an address, town, or district before searching on the map.');
      return;
    }
    setLookupBusy(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!resp.ok) throw new Error('Geocoding service unavailable.');
      const data = (await resp.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (!Array.isArray(data) || data.length === 0) {
        setNotice('No exact address match found. Click or drag the marker directly on the map.');
      } else {
        const lat = Number(parseFloat(data[0].lat).toFixed(6));
        const lng = Number(parseFloat(data[0].lon).toFixed(6));
        setLatitude(lat);
        setLongitude(lng);
        setRecenterNonce((n) => n + 1);
        setNotice(`Pin centered near ${data[0].display_name.slice(0, 72)}...`);
      }
    } catch {
      setNotice('Unable to reach Nominatim lookup right now. Click or drag the map pin manually.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        location: location.trim(),
        full_address: fullAddress.trim(),
        village_or_town: villageOrTown.trim(),
        city: city.trim(),
        district: district.trim(),
        state: stateName.trim(),
        pin_code: pinCode.trim(),
        latitude: Number(latitude),
        longitude: Number(longitude),
      };
      const res =
        mode === 'owner'
          ? await HallEaseAPI.ownerUpdateHallLocation(payload)
          : await HallEaseAPI.updateHallLocation(hall.id, payload);
      onSaved(res.hall);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update hall location.');
    } finally {
      setBusy(false);
    }
  };

  const directionsUrl = buildGoogleMapsDirectionsUrl(
    latitude,
    longitude,
    [fullAddress, villageOrTown, district, stateName, pinCode].filter(Boolean).join(', ')
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="loc-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 sm:p-6"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[820px] max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="loc-modal-title" className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span>Update Hall Location & Coordinates</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Update structured civic address fields and place the OpenStreetMap marker accurately.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location editor"
            className="w-8 h-8 rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-hall-name">
                Hall Name
              </label>
              <input
                id="loc-hall-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-area">
                Area / Precinct Summary
              </label>
              <input
                id="loc-area"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Downtown Civic Plaza"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm"
              />
            </div>

            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-full-addr">
                Full Street Address
              </label>
              <input
                id="loc-full-addr"
                type="text"
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                placeholder="14 Kasturba Road, Cubbon Park Precinct"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-town">
                Village or Town
              </label>
              <input
                id="loc-town"
                type="text"
                value={villageOrTown}
                onChange={(e) => setVillageOrTown(e.target.value)}
                placeholder="Shivajinagar"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-city">
                City
              </label>
              <input
                id="loc-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Bengaluru"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-district">
                District
              </label>
              <input
                id="loc-district"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="Bengaluru Urban"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-state">
                State
              </label>
              <input
                id="loc-state"
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="Karnataka"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-pin">
                PIN Code
              </label>
              <input
                id="loc-pin"
                type="text"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder="560001"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-lat">
                Latitude
              </label>
              <input
                id="loc-lat"
                type="number"
                step="any"
                min={-90}
                max={90}
                required
                value={latitude}
                onChange={(e) => setLatitude(Number(e.target.value))}
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="loc-lng">
                Longitude
              </label>
              <input
                id="loc-lng"
                type="number"
                step="any"
                min={-180}
                max={180}
                required
                value={longitude}
                onChange={(e) => setLongitude(Number(e.target.value))}
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={lookupBusy}
                onClick={handleLocateAddress}
                className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                <span>{lookupBusy ? 'Searching OSM...' : 'Find Address on Map'}</span>
              </button>

              <button
                type="button"
                onClick={() => setRecenterNonce((n) => n + 1)}
                className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                <span>Center &amp; Zoom Pin</span>
              </button>
            </div>

            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5"
            >
              <span>Preview Google Maps Navigation</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            </a>
          </div>

          {notice && (
            <div className="px-3 py-2 rounded-md bg-teal-50 text-teal-800 text-xs">{notice}</div>
          )}

          <LeafletMap
            latitude={latitude}
            longitude={longitude}
            editable
            highContrastMarker
            autoZoomOnOpen
            recenterNonce={recenterNonce}
            zoom={17}
            heightClass="h-[260px]"
            onCoordinateChange={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
            }}
          />

          {error && (
            <div className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
            >
              {busy ? 'Saving Location...' : 'Save Hall Location'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
