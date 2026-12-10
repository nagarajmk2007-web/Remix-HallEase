import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Images, X } from 'lucide-react';
import type { HallPhoto } from '../types';

interface HallGalleryProps {
  hallName: string;
  coverUrl: string;
  photos: HallPhoto[];
}

export function HallGallery({ hallName, coverUrl, photos }: HallGalleryProps) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const items: { id: number | string; url: string; caption: string; isCover: boolean }[] =
    photos.length > 0
      ? photos.map((p) => ({
          id: p.id,
          url: p.file_path,
          caption: p.caption || hallName,
          isCover: p.is_cover,
        }))
      : [
          {
            id: 'cover-fallback',
            url: coverUrl,
            caption: `${hallName} — Main View`,
            isCover: true,
          },
        ];

  const primary = items[0];
  const secondary = items.slice(1, 5);
  const extraCount = items.length > 5 ? items.length - 5 : 0;

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % items.length));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + items.length) % items.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, items.length]);

  return (
    <>
      <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
        {items.length === 1 ? (
          <button
            type="button"
            onClick={() => setLightboxIdx(0)}
            className="w-full aspect-[16/9] block overflow-hidden cursor-pointer group focus:outline-none"
          >
            <img
              src={primary.url}
              alt={primary.caption}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          </button>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-1.5 bg-slate-200">
            <button
              type="button"
              onClick={() => setLightboxIdx(0)}
              className="md:col-span-2 md:row-span-2 aspect-[16/10] md:aspect-auto md:h-[360px] overflow-hidden bg-slate-100 cursor-pointer group relative focus:outline-none"
            >
              <img
                src={primary.url}
                alt={primary.caption}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>
            <div className="hidden md:grid md:col-span-2 grid-cols-2 gap-1.5 h-[360px]">
              {secondary.map((photo, idx) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setLightboxIdx(idx + 1)}
                  className="overflow-hidden bg-slate-100 cursor-pointer group relative focus:outline-none"
                >
                  <img
                    src={photo.url}
                    alt={photo.caption}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  {idx === secondary.length - 1 && extraCount > 0 && (
                    <div className="absolute inset-0 bg-slate-900/45 flex items-center justify-center text-white text-sm font-semibold">
                      +{extraCount} more photos
                    </div>
                  )}
                </button>
              ))}
              {secondary.length < 4 &&
                Array.from({ length: 4 - secondary.length }).map((_, i) => (
                  <div
                    key={`spacer-${i}`}
                    className="bg-slate-50 flex items-center justify-center text-xs text-slate-400"
                  >
                    Additional hall gallery slot
                  </div>
                ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setLightboxIdx(0)}
          className="absolute bottom-3.5 right-3.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/95 hover:bg-white border border-slate-300 text-xs font-semibold text-slate-900 shadow-sm cursor-pointer"
        >
          <Images className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
          <span className="tabular">
            {items.length} {items.length === 1 ? 'Photo' : 'Photos'}
          </span>
        </button>
      </div>

      {items.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="w-20 h-14 rounded-md overflow-hidden border border-slate-200 hover:border-teal-700 shrink-0 cursor-pointer focus:outline-none"
              title={item.caption}
            >
              <img src={item.url} alt={item.caption} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {lightboxIdx !== null && items[lightboxIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hall photo gallery viewer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxIdx(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col items-center justify-center p-4 sm:p-8"
        >
          <div className="w-full max-w-5xl flex items-center justify-between text-white mb-4">
            <div className="text-sm font-medium truncate pr-4">
              {items[lightboxIdx].caption}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="tabular text-xs text-slate-300">
                {lightboxIdx + 1} / {items.length}
              </span>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label="Close gallery viewer"
                className="w-9 h-9 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-5xl flex items-center justify-center">
            {items.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIdx((lightboxIdx - 1 + items.length) % items.length)
                }
                aria-label="Previous photo"
                className="absolute left-2 sm:left-4 z-10 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow-md cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={items[lightboxIdx].url}
              alt={items[lightboxIdx].caption}
              className="max-h-[76vh] max-w-full rounded-lg object-contain bg-slate-900"
            />

            {items.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % items.length)}
                aria-label="Next photo"
                className="absolute right-2 sm:right-4 z-10 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow-md cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
