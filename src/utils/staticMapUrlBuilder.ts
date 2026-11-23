export interface StaticMapConfig {
  center: string;
  zoom: number;
  size: string;
  maptype?: 'roadmap' | 'satellite' | 'terrain' | 'hybrid';
  markers?: string[];
  style?: string[];
  scale?: 1 | 2;
}

/**
 * Constructs a Google Maps Static API URL for neighborhood preview thumbnails.
 */
export function buildStaticMapUrl(config: StaticMapConfig): string {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return '';
  }

  const params = new URLSearchParams();
  params.append('center', config.center);
  params.append('zoom', String(config.zoom));
  params.append('size', config.size);
  params.append('key', apiKey);
  params.append('solution_id', 'gmp_mcp_codeassist_v1_aistudio');

  if (config.maptype) {
    params.append('maptype', config.maptype);
  }
  if (config.scale) {
    params.append('scale', String(config.scale));
  }
  if (config.markers && config.markers.length > 0) {
    for (const marker of config.markers) {
      params.append('markers', marker);
    }
  }
  if (config.style && config.style.length > 0) {
    for (const s of config.style) {
      params.append('style', s);
    }
  }

  return `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`;
}
