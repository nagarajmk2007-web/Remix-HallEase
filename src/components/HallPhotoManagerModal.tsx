import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, RefreshCw, Star, Trash2, Upload, X } from 'lucide-react';
import { HallEaseAPI } from '../api';
import type { Hall, HallPhoto } from '../types';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS_PER_HALL = 20;

interface QueuedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

interface HallPhotoManagerModalProps {
  hall: Hall;
  mode?: 'admin' | 'owner';
  onClose: () => void;
  onUpdated: (hall: Hall) => void;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Preset Asset';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function HallPhotoManagerModal({
  hall,
  mode = 'admin',
  onClose,
  onUpdated,
}: HallPhotoManagerModalProps) {
  const [photos, setPhotos] = useState<HallPhoto[]>([]);
  const [currentHall, setCurrentHall] = useState<Hall>(hall);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [caption, setCaption] = useState('');
  const [coverQueueIdx, setCoverQueueIdx] = useState<number>(-1);
  const [replaceTargetId, setReplaceTargetId] = useState<number | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const loadPhotos = useCallback(async () => {
    setLoading(true);
    try {
      const res =
        mode === 'owner'
          ? await HallEaseAPI.ownerGetPhotos()
          : await HallEaseAPI.getHallPhotos(hall.id);
      setPhotos(res.photos || []);
      setCurrentHall(res.hall);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load hall photos.');
    } finally {
      setLoading(false);
    }
  }, [hall.id, mode]);

  useEffect(() => {
    loadPhotos();
  }, [loadPhotos]);

  useEffect(() => {
    return () => {
      queue.forEach((q) => URL.revokeObjectURL(q.previewUrl));
    };
  }, [queue]);

  const handleSelectFiles = (e: ChangeEvent<HTMLInputElement>) => {
    setError('');
    setStatusMsg('');
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = MAX_PHOTOS_PER_HALL - photos.length - queue.length;
    if (remainingSlots <= 0) {
      setError(`Maximum of ${MAX_PHOTOS_PER_HALL} photos per hall reached. Delete or replace an existing photo first.`);
      return;
    }

    const accepted: QueuedPhoto[] = [];
    const errors: string[] = [];

    for (const file of files.slice(0, remainingSlots)) {
      if (!ALLOWED_EXT_RE.test(file.name) || (file.type && !ALLOWED_TYPES.has(file.type))) {
        errors.push(`${file.name}: Unsupported format (use JPG, JPEG, PNG, or WEBP).`);
        continue;
      }
      if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) {
        errors.push(`${file.name}: File must be under 5 MB.`);
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (files.length > remainingSlots) {
      errors.push(`Only ${remainingSlots} upload slot(s) remaining for this hall.`);
    }
    if (errors.length > 0) {
      setError(errors.join(' '));
    }
    if (accepted.length > 0) {
      setQueue((prev) => [...prev, ...accepted]);
    }
  };

  const removeQueuedPhoto = (id: string) => {
    setQueue((prev) => {
      const idx = prev.findIndex((item) => item.id === id);
      if (idx >= 0) URL.revokeObjectURL(prev[idx].previewUrl);
      const next = prev.filter((item) => item.id !== id);
      if (coverQueueIdx >= next.length) setCoverQueueIdx(-1);
      return next;
    });
  };

  const handleUploadQueue = async () => {
    if (queue.length === 0) return;
    setError('');
    setStatusMsg('');
    setBusy(true);
    try {
      const fd = new FormData();
      if (caption.trim()) fd.append('caption', caption.trim());
      if (coverQueueIdx >= 0 && coverQueueIdx < queue.length) {
        fd.append('cover_index', String(coverQueueIdx));
      }
      for (const item of queue) {
        fd.append('photos', item.file, item.file.name);
      }

      const res =
        mode === 'owner'
          ? await HallEaseAPI.ownerUploadPhotos(fd)
          : await HallEaseAPI.uploadHallPhotos(currentHall.id, fd);
      queue.forEach((q) => URL.revokeObjectURL(q.previewUrl));
      setQueue([]);
      setCaption('');
      setCoverQueueIdx(-1);
      setPhotos(res.photos || []);
      setCurrentHall(res.hall);
      onUpdated(res.hall);
      setStatusMsg(`Uploaded ${res.uploaded.length} photo(s) cleanly.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetCover = async (photoId: number) => {
    setError('');
    setStatusMsg('');
    setBusy(true);
    try {
      const res =
        mode === 'owner'
          ? await HallEaseAPI.ownerSetCoverPhoto(photoId)
          : await HallEaseAPI.setCoverPhoto(currentHall.id, photoId);
      setPhotos(res.photos || []);
      setCurrentHall(res.hall);
      onUpdated(res.hall);
      setStatusMsg('Main cover image updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cover image.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePhoto = async (photoId: number) => {
    setError('');
    setStatusMsg('');
    setBusy(true);
    try {
      const res =
        mode === 'owner'
          ? await HallEaseAPI.ownerDeletePhoto(photoId)
          : await HallEaseAPI.deleteHallPhoto(currentHall.id, photoId);
      setPhotos(res.photos || []);
      setCurrentHall(res.hall);
      onUpdated(res.hall);
      setStatusMsg('Photo deleted cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerReplace = (photoId: number) => {
    setReplaceTargetId(photoId);
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = replaceTargetId;
    setReplaceTargetId(null);
    if (!file || !targetId) return;

    setError('');
    setStatusMsg('');

    if (!ALLOWED_EXT_RE.test(file.name) || (file.type && !ALLOWED_TYPES.has(file.type))) {
      setError('Unsupported format. Allowed formats: JPG, JPEG, PNG, WEBP.');
      return;
    }
    if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) {
      setError('Replacement image must be under 5 MB.');
      return;
    }

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('photo', file, file.name);
      const res =
        mode === 'owner'
          ? await HallEaseAPI.ownerReplacePhoto(targetId, fd)
          : await HallEaseAPI.replaceHallPhoto(currentHall.id, targetId, fd);
      setPhotos(res.photos || []);
      setCurrentHall(res.hall);
      onUpdated(res.hall);
      setStatusMsg('Photo replaced cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to replace photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-mgr-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 sm:p-6"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[920px] max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="photo-mgr-title" className="text-lg font-semibold text-slate-900">
              Manage Hall Photos — {currentHall.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular">
              {photos.length} / {MAX_PHOTOS_PER_HALL} photos stored · Supports JPG, JPEG, PNG, WEBP up
              to 5 MB each
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo manager"
            className="w-8 h-8 rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex flex-col gap-6">
          {error && (
            <div className="px-4 py-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="px-4 py-2.5 rounded-md bg-teal-50 border border-teal-200 text-teal-800 text-xs font-medium">
              {statusMsg}
            </div>
          )}

          {/* Upload Area */}
          <section className="border border-dashed border-slate-300 rounded-lg p-5 bg-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <ImagePlus className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  <span>Upload Multiple Hall Photos</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Select multiple photos at once (10+ supported per hall). Preview thumbnails below
                  before saving to the gallery.
                </p>
              </div>
              <button
                type="button"
                disabled={busy || photos.length >= MAX_PHOTOS_PER_HALL}
                onClick={() => uploadInputRef.current?.click()}
                className="min-h-[38px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 disabled:opacity-55 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Choose Images</span>
              </button>
              <input
                ref={uploadInputRef}
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleSelectFiles}
                className="hidden"
              />
              <input
                ref={replaceInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleReplaceFile}
                className="hidden"
              />
            </div>

            {queue.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {queue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="bg-white border border-slate-200 rounded-md overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-[4/3] bg-slate-100">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeQueuedPhoto(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded bg-slate-900/75 text-white flex items-center justify-center hover:bg-slate-900 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="p-2 flex flex-col gap-1.5 text-[11px]">
                        <div className="font-medium text-slate-900 truncate">{item.file.name}</div>
                        <div className="tabular text-slate-500">
                          {formatFileSize(item.file.size)}
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer mt-0.5">
                          <input
                            type="checkbox"
                            checked={coverQueueIdx === idx}
                            onChange={() =>
                              setCoverQueueIdx(coverQueueIdx === idx ? -1 : idx)
                            }
                          />
                          <span>Set as cover</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[220px] flex flex-col gap-1">
                    <label
                      htmlFor="upload-caption"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Shared Photo Caption (Optional)
                    </label>
                    <input
                      id="upload-caption"
                      type="text"
                      maxLength={160}
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="e.g., Main stage seating & lighting setup"
                      className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleUploadQueue}
                    className="min-h-[38px] px-4 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-55 whitespace-nowrap cursor-pointer"
                  >
                    {busy ? 'Uploading...' : `Upload & Save ${queue.length} Photo(s)`}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Saved Photo Gallery Grid */}
          <section>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Saved Hall Gallery ({photos.length})
            </h3>
            {loading ? (
              <p className="text-xs text-slate-500">Loading hall gallery...</p>
            ) : photos.length === 0 ? (
              <div className="p-6 border border-slate-200 rounded-lg text-center text-xs text-slate-500">
                No uploaded photos yet. Use the upload area above to add hall photos.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className={`border rounded-lg overflow-hidden bg-white flex flex-col ${
                      photo.is_cover ? 'border-teal-700 ring-1 ring-teal-700/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-slate-100">
                      <img
                        src={photo.file_path}
                        alt={photo.caption || currentHall.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3 flex flex-col gap-2.5 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {photo.caption || 'Untitled Photo'}
                          </div>
                          <div className="tabular text-[11px] text-slate-500 mt-0.5">
                            {formatFileSize(photo.file_size)}
                          </div>
                        </div>
                        {photo.is_cover && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 shrink-0">
                            <Star className="w-3.5 h-3.5 fill-teal-700" aria-hidden="true" />
                            <span>Cover</span>
                          </span>
                        )}
                      </div>

                      <div className="mt-auto pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                        {!photo.is_cover && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSetCover(photo.id)}
                            className="min-h-[30px] px-2.5 py-1 rounded border border-teal-700/30 bg-teal-50 text-teal-800 text-[11px] font-semibold hover:bg-teal-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Star className="w-3 h-3" aria-hidden="true" />
                            <span>Set Cover</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleTriggerReplace(photo.id)}
                          className="min-h-[30px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                          <span>Replace</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeletePhoto(photo.id)}
                          className="min-h-[30px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-[11px] font-semibold hover:bg-red-50 inline-flex items-center gap-1 ml-auto cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
