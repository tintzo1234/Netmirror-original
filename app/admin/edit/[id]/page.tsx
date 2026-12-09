'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  FaArrowLeft,
  FaCheck,
  FaEdit,
  FaFilm,
  FaLayerGroup,
  FaLink,
  FaPlay,
  FaPlus,
  FaSave,
  FaTimes,
  FaTrash,
  FaTv,
  FaUpload,
} from 'react-icons/fa';
import AdminGuard from '@/components/AdminGuard';
import Navbar from '@/components/Navbar';
import {
  addEpisode,
  deleteEpisode,
  getEpisodesByMovie,
  getMovieById,
  updateEpisode,
  updateMovie,
} from '@/lib/firestore';
import { uploadFile } from '@/lib/storage';

interface SeasonMeta {
  season: number;
  title: string;
  description?: string;
}

interface EpisodeDraft {
  season: number;
  episode: number;
  title: string;
  duration: string;
  description: string;
  videoUrl: string;
  thumbnail: string;
  downloadable: boolean;
  videoMode: 'url' | 'upload';
  videoFile: File | null;
}

function emptyEpisodeDraft(seasonNum: number, epNum: number, defaultThumb = ''): EpisodeDraft {
  return {
    season: seasonNum,
    episode: epNum,
    title: '',
    duration: '',
    description: '',
    videoUrl: '',
    thumbnail: defaultThumb,
    downloadable: true,
    videoMode: 'url',
    videoFile: null,
  };
}

export default function EditMoviePage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const [form, setForm] = useState<any>(null);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [fetching, setFetching] = useState(true);
  const [savingMovie, setSavingMovie] = useState(false);
  const [movieUploadPct, setMovieUploadPct] = useState<number | null>(null);
  const [movieVideoFile, setMovieVideoFile] = useState<File | null>(null);

  // Seasons state
  const [activeSeason, setActiveSeason] = useState<number>(1);
  const [showAddSeason, setShowAddSeason] = useState(false);
  const [newSeasonNum, setNewSeasonNum] = useState<number>(1);
  const [newSeasonTitle, setNewSeasonTitle] = useState('');
  const [newSeasonDesc, setNewSeasonDesc] = useState('');
  const [editingSeasonMeta, setEditingSeasonMeta] = useState(false);
  const [seasonEditTitle, setSeasonEditTitle] = useState('');
  const [seasonEditDesc, setSeasonEditDesc] = useState('');

  // Add Episode under active season
  const [showAddEp, setShowAddEp] = useState(false);
  const [newEp, setNewEp] = useState<EpisodeDraft>(() => emptyEpisodeDraft(1, 1));
  const [savingNewEp, setSavingNewEp] = useState(false);
  const [newEpProgress, setNewEpProgress] = useState<number | null>(null);

  // Edit existing episode
  const [editingEpId, setEditingEpId] = useState<string | null>(null);
  const [editEp, setEditEp] = useState<EpisodeDraft>(() => emptyEpisodeDraft(1, 1));
  const [savingEditEp, setSavingEditEp] = useState(false);
  const [editEpProgress, setEditEpProgress] = useState<number | null>(null);

  const loadContent = useCallback(async () => {
    if (!id) return;
    setFetching(true);
    try {
      const m: any = await getMovieById(id);
      setForm(m);
      if (m?.type === 'series') {
        const eps = await getEpisodesByMovie(id);
        setEpisodes(eps);
      } else {
        setEpisodes([]);
      }
    } catch (err) {
      console.error('Failed to load content:', err);
      toast.error('Failed to load content');
    } finally {
      setFetching(false);
    }
  }, [id]);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  // Merge seasonsMeta from movie doc with seasons present in episodes
  const seasonsList: SeasonMeta[] = useMemo(() => {
    const map = new Map<number, SeasonMeta>();
    const metaArr: SeasonMeta[] = Array.isArray(form?.seasonsMeta) ? form.seasonsMeta : [];
    for (const s of metaArr) {
      const num = Number(s.season);
      if (num > 0) {
        map.set(num, {
          season: num,
          title: s.title || `Season ${num}`,
          description: s.description || '',
        });
      }
    }
    for (const ep of episodes) {
      const num = Number(ep.season) || 1;
      if (!map.has(num)) {
        map.set(num, { season: num, title: `Season ${num}`, description: '' });
      }
    }
    if (form?.type === 'series' && map.size === 0) {
      map.set(1, { season: 1, title: 'Season 1', description: '' });
    }
    return Array.from(map.values()).sort((a, b) => a.season - b.season);
  }, [form?.seasonsMeta, form?.type, episodes]);

  useEffect(() => {
    if (seasonsList.length > 0 && !seasonsList.some((s) => s.season === activeSeason)) {
      setActiveSeason(seasonsList[0].season);
    }
  }, [seasonsList, activeSeason]);

  const activeSeasonMeta = useMemo(
    () => seasonsList.find((s) => s.season === activeSeason) || { season: activeSeason, title: `Season ${activeSeason}`, description: '' },
    [seasonsList, activeSeason]
  );

  const activeSeasonEpisodes = useMemo(
    () =>
      episodes
        .filter((e) => Number(e.season) === activeSeason)
        .sort((a, b) => Number(a.episode) - Number(b.episode)),
    [episodes, activeSeason]
  );

  const nextEpisodeNumber = useMemo(() => {
    const maxEp = activeSeasonEpisodes.reduce((max, e) => Math.max(max, Number(e.episode) || 0), 0);
    return maxEp + 1;
  }, [activeSeasonEpisodes]);

  useEffect(() => {
    setNewEp((prev) =>
      prev.title || prev.videoUrl || prev.videoFile
        ? { ...prev, season: activeSeason }
        : emptyEpisodeDraft(activeSeason, nextEpisodeNumber, form?.thumbnail || '')
    );
  }, [activeSeason, nextEpisodeNumber, form?.thumbnail]);
  function handleFormChange(e: any) {
    const { name, value, type, checked } = e.target;
    setForm((f: any) => ({ ...f, [name]: type === 'checkbox' ? checked : value }));
  }

  function handleImageToBase64(file: File | null, onLoad: (dataUrl: string) => void) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image size should be under 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => onLoad(reader.result as string);
    reader.readAsDataURL(file);
  }

  async function handleSaveMovie(e: React.FormEvent) {
    e.preventDefault();
    if (!form?.title?.trim()) {
      toast.error('Title is required');
      return;
    }
    setSavingMovie(true);
    try {
      let finalVideoUrl = (form.videoUrl || '').trim();
      if (movieVideoFile) {
        setMovieUploadPct(0);
        finalVideoUrl = await uploadFile(movieVideoFile, 'videos', (pct) => setMovieUploadPct(pct));
      }

      const payload: any = {
        title: form.title.trim(),
        description: (form.description || '').trim(),
        genre: (form.genre || '').trim(),
        year: form.year ? parseInt(String(form.year), 10) : null,
        rating: (form.rating || '').trim(),
        duration: (form.duration || '').trim(),
        type: form.type || 'movie',
        downloadable: Boolean(form.downloadable),
        thumbnail: (form.thumbnail || '').trim(),
        videoUrl: finalVideoUrl,
      };
      if (form.type === 'series' && !Array.isArray(form.seasonsMeta)) {
        payload.seasonsMeta = seasonsList;
      }

      await updateMovie(id, payload);
      setForm((prev: any) => ({ ...prev, ...payload }));
      setMovieVideoFile(null);
      setMovieUploadPct(null);
      toast.success('Content updated successfully!');
      if (form.type === 'series' && episodes.length === 0) {
        const eps = await getEpisodesByMovie(id);
        setEpisodes(eps);
      }
    } catch (err: any) {
      console.error('Update error:', err);
      toast.error(err.message || 'Failed to update content');
    } finally {
      setSavingMovie(false);
    }
  }

  async function saveSeasonsMeta(updated: SeasonMeta[]) {
    const sorted = [...updated].sort((a, b) => a.season - b.season);
    await updateMovie(id, { seasonsMeta: sorted });
    setForm((prev: any) => ({ ...prev, seasonsMeta: sorted }));
  }

  async function handleAddSeason(e: React.FormEvent) {
    e.preventDefault();
    const num = Math.max(1, Number(newSeasonNum) || 1);
    if (seasonsList.some((s) => s.season === num)) {
      toast.error(`Season ${num} already exists`);
      return;
    }
    try {
      const nextList = [
        ...seasonsList,
        {
          season: num,
          title: newSeasonTitle.trim() || `Season ${num}`,
          description: newSeasonDesc.trim(),
        },
      ];
      await saveSeasonsMeta(nextList);
      setActiveSeason(num);
      setShowAddSeason(false);
      setNewSeasonTitle('');
      setNewSeasonDesc('');
      toast.success(`Season ${num} added!`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to add season');
    }
  }

  async function handleUpdateSeasonMeta(e: React.FormEvent) {
    e.preventDefault();
    try {
      const nextList = seasonsList.map((s) =>
        s.season === activeSeason
          ? {
              ...s,
              title: seasonEditTitle.trim() || `Season ${activeSeason}`,
              description: seasonEditDesc.trim(),
            }
          : s
      );
      await saveSeasonsMeta(nextList);
      setEditingSeasonMeta(false);
      toast.success(`Season ${activeSeason} updated`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update season');
    }
  }

  async function handleDeleteSeason(seasonNum: number) {
    const seasonEps = episodes.filter((e) => Number(e.season) === seasonNum);
    if (
      !confirm(
        `Delete Season ${seasonNum} and all ${seasonEps.length} episode(s) inside it? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      for (const ep of seasonEps) {
        await deleteEpisode(ep.id);
      }
      const nextEpisodes = episodes.filter((e) => Number(e.season) !== seasonNum);
      setEpisodes(nextEpisodes);
      const nextSeasons = seasonsList.filter((s) => s.season !== seasonNum);
      await saveSeasonsMeta(nextSeasons);
      if (nextSeasons.length > 0) setActiveSeason(nextSeasons[0].season);
      toast.success(`Season ${seasonNum} deleted`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete season');
    }
  }

  async function handleCreateEpisode(e: React.FormEvent) {
    e.preventDefault();
    if (!newEp.title.trim()) {
      toast.error('Episode title is required');
      return;
    }
    if (!newEp.videoUrl.trim() && !newEp.videoFile) {
      toast.error('Please paste a Video Link or choose a Video File to upload');
      return;
    }
    setSavingNewEp(true);
    try {
      let finalVideoUrl = newEp.videoUrl.trim();
      if (newEp.videoFile) {
        setNewEpProgress(0);
        finalVideoUrl = await uploadFile(newEp.videoFile, 'ep-videos', (pct) => setNewEpProgress(pct));
      }

      const epPayload = {
        movieId: id,
        season: Number(activeSeason),
        episode: Number(newEp.episode) || nextEpisodeNumber,
        title: newEp.title.trim(),
        duration: newEp.duration.trim() || '45m',
        description: newEp.description.trim(),
        videoUrl: finalVideoUrl,
        thumbnail: newEp.thumbnail.trim() || form?.thumbnail || '',
        downloadable: newEp.downloadable,
      };

      const ref = await addEpisode(epPayload);
      setEpisodes((prev) => [...prev, { id: ref.id, ...epPayload }]);
      // Ensure activeSeason is persisted in seasonsMeta
      if (!form?.seasonsMeta?.some((s: SeasonMeta) => Number(s.season) === activeSeason)) {
        await saveSeasonsMeta(seasonsList);
      }
      setNewEp(emptyEpisodeDraft(activeSeason, (epPayload.episode || 1) + 1, form?.thumbnail || ''));
      setNewEpProgress(null);
      setShowAddEp(false);
      toast.success(`Episode ${epPayload.episode} added to Season ${activeSeason}!`);
    } catch (err: any) {
      console.error('Add episode error:', err);
      toast.error(err.message || 'Failed to add episode');
    } finally {
      setSavingNewEp(false);
    }
  }

  function startEditingEpisode(ep: any) {
    setEditingEpId(ep.id);
    setEditEp({
      season: Number(ep.season) || activeSeason,
      episode: Number(ep.episode) || 1,
      title: ep.title || '',
      duration: ep.duration || '',
      description: ep.description || '',
      videoUrl: ep.videoUrl || '',
      thumbnail: ep.thumbnail || '',
      downloadable: ep.downloadable !== false,
      videoMode: 'url',
      videoFile: null,
    });
    setEditEpProgress(null);
  }

  async function handleSaveEpisodeEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEpId) return;
    if (!editEp.title.trim()) {
      toast.error('Episode title is required');
      return;
    }
    if (!editEp.videoUrl.trim() && !editEp.videoFile) {
      toast.error('Video link or uploaded file is required');
      return;
    }

    setSavingEditEp(true);
    try {
      let finalVideoUrl = editEp.videoUrl.trim();
      if (editEp.videoFile) {
        setEditEpProgress(0);
        finalVideoUrl = await uploadFile(editEp.videoFile, 'ep-videos', (pct) => setEditEpProgress(pct));
      }

      const updatedFields = {
        season: Number(editEp.season) || activeSeason,
        episode: Number(editEp.episode) || 1,
        title: editEp.title.trim(),
        duration: editEp.duration.trim() || '45m',
        description: editEp.description.trim(),
        videoUrl: finalVideoUrl,
        thumbnail: editEp.thumbnail.trim(),
        downloadable: editEp.downloadable,
      };

      await updateEpisode(editingEpId, updatedFields);
      setEpisodes((prev) =>
        prev.map((item) => (item.id === editingEpId ? { ...item, ...updatedFields } : item))
      );
      setEditingEpId(null);
      setEditEpProgress(null);
      toast.success('Episode updated!');
    } catch (err: any) {
      console.error('Update episode error:', err);
      toast.error(err.message || 'Failed to update episode');
    } finally {
      setSavingEditEp(false);
    }
  }

  async function handleDeleteEpisode(epId: string, epTitle: string) {
    if (!confirm(`Delete episode "${epTitle}"?`)) return;
    try {
      await deleteEpisode(epId);
      setEpisodes((prev) => prev.filter((e) => e.id !== epId));
      if (editingEpId === epId) setEditingEpId(null);
      toast.success('Episode deleted');
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete episode');
    }
  }
  return (
    <AdminGuard
      requiredPassword="admin@3433"
      storageKey="netmirror_admin_auth"
      title="Admin Portal Lock"
    >
      <div className="min-h-screen bg-[#141414] text-white">
        <Navbar />
        <div className="pt-24 px-4 md:px-8 max-w-5xl mx-auto pb-20 space-y-8">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Link
                href="/admin"
                className="p-2.5 rounded-full bg-[#1f1f1f] hover:bg-[#303134] text-[#9aa0a6] hover:text-white transition-colors border border-[#333]"
              >
                <FaArrowLeft size={15} />
              </Link>
              <div>
                <h1 className="text-white text-2xl md:text-3xl font-bold flex items-center gap-2.5">
                  {form?.type === 'series' ? (
                    <FaTv className="text-[#E50914]" />
                  ) : (
                    <FaFilm className="text-[#4285F4]" />
                  )}
                  <span>{fetching ? 'Loading...' : `Manage: ${form?.title || 'Content'}`}</span>
                </h1>
                <p className="text-[#808080] text-xs sm:text-sm mt-0.5">
                  {form?.type === 'series'
                    ? 'Edit series details, create seasons separately, and upload/edit episodes'
                    : 'Edit movie metadata, poster thumbnail, and video stream'}
                </p>
              </div>
            </div>

            {form && (
              <Link
                href={`/watch/${id}`}
                className="flex items-center gap-2 bg-[#4285F4] hover:bg-[#3367D6] text-white px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors"
              >
                <FaPlay size={11} /> Preview Watch Page
              </Link>
            )}
          </div>

          {fetching ? (
            <div className="bg-[#1f1f1f] border border-[#333] rounded-2xl p-12 text-center text-[#9aa0a6]">
              Loading content...
            </div>
          ) : !form ? (
            <div className="bg-[#1f1f1f] border border-[#333] rounded-2xl p-12 text-center">
              <p className="text-white font-semibold mb-3">Content not found.</p>
              <Link href="/admin" className="text-[#4285F4] text-sm hover:underline">
                Back to Admin Panel
              </Link>
            </div>
          ) : (
            <>
              {/* 1. Content Details & Media Form */}
              <form
                onSubmit={handleSaveMovie}
                className="bg-[#1f1f1f] border border-[#333] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-[#2e2e2e] pb-3">
                  <h2 className="text-white font-bold text-lg">
                    {form.type === 'series' ? 'TV Series Details' : 'Movie Details & Video'}
                  </h2>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-[#2a2a2a] text-[#9aa0a6] border border-[#3a3a3a] uppercase font-semibold">
                    {form.type || 'movie'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">Title *</label>
                    <input
                      name="title"
                      value={form.title || ''}
                      onChange={handleFormChange}
                      required
                      className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#4285F4]"
                    />
                  </div>
                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">Type</label>
                    <select
                      name="type"
                      value={form.type || 'movie'}
                      onChange={handleFormChange}
                      className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#4285F4]"
                    >
                      <option value="movie">Movie</option>
                      <option value="series">TV Series</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">Genre</label>
                    <input
                      name="genre"
                      value={form.genre || ''}
                      onChange={handleFormChange}
                      className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#4285F4]"
                    />
                  </div>
                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">Year</label>
                    <input
                      name="year"
                      type="number"
                      value={form.year || ''}
                      onChange={handleFormChange}
                      className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#4285F4]"
                    />
                  </div>
                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">Rating</label>
                    <input
                      name="rating"
                      value={form.rating || ''}
                      onChange={handleFormChange}
                      className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#4285F4]"
                    />
                  </div>
                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">Duration</label>
                    <input
                      name="duration"
                      value={form.duration || ''}
                      onChange={handleFormChange}
                      placeholder={form.type === 'series' ? 'e.g. 2 Seasons' : 'e.g. 2h 15m'}
                      className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#4285F4]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">Description</label>
                  <textarea
                    name="description"
                    value={form.description || ''}
                    onChange={handleFormChange}
                    rows={3}
                    className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-[#4285F4] resize-none"
                  />
                </div>

                {/* Video & Thumbnail editing */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#2e2e2e]">
                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">
                      {form.type === 'series'
                        ? 'Series Trailer / Promo Link (Optional)'
                        : 'Video Stream Link (Drive / MP4 / YouTube)'}
                    </label>
                    <input
                      name="videoUrl"
                      value={form.videoUrl || ''}
                      onChange={handleFormChange}
                      placeholder="https://drive.google.com/file/d/... or .mp4"
                      className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-3.5 py-2.5 rounded-xl text-xs font-mono focus:outline-none focus:border-[#4285F4]"
                    />
                    <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#9aa0a6] hover:text-white cursor-pointer bg-[#2a2a2a] px-3 py-1.5 rounded-lg border border-[#3c4043]">
                      <FaUpload size={11} />
                      <span>{movieVideoFile ? movieVideoFile.name : 'Or Upload Video File'}</span>
                      <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => setMovieVideoFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                    {movieUploadPct !== null && (
                      <p className="text-xs text-[#4285F4] mt-1">Uploading video: {movieUploadPct}%</p>
                    )}
                  </div>

                  <div>
                    <label className="text-[#9aa0a6] text-xs font-medium mb-1.5 block">
                      Poster / Thumbnail URL or Upload
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        name="thumbnail"
                        value={form.thumbnail || ''}
                        onChange={handleFormChange}
                        placeholder="https://..."
                        className="w-full bg-[#2a2a2a] border border-[#3c4043] text-white px-3.5 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#4285F4]"
                      />
                      <label className="p-2.5 bg-[#2a2a2a] hover:bg-[#333] border border-[#3c4043] rounded-xl cursor-pointer text-[#9aa0a6] hover:text-white shrink-0">
                        <FaUpload size={12} />
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) =>
                            handleImageToBase64(e.target.files?.[0] || null, (url) =>
                              setForm((f: any) => ({ ...f, thumbnail: url }))
                            )
                          }
                          className="hidden"
                        />
                      </label>
                    </div>
                    {form.thumbnail && (
                      <img
                        src={form.thumbnail}
                        alt="Poster preview"
                        className="mt-2 w-28 h-16 object-cover rounded-lg border border-[#3c4043]"
                      />
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      name="downloadable"
                      checked={Boolean(form.downloadable)}
                      onChange={handleFormChange}
                      className="w-4 h-4 accent-[#E50914]"
                    />
                    <span className="text-white text-sm">Allow users to download</span>
                  </label>

                  <button
                    type="submit"
                    disabled={savingMovie}
                    className="flex items-center gap-2 bg-[#E50914] hover:bg-[#c40812] text-white font-semibold px-6 py-2.5 rounded-xl transition-colors disabled:opacity-50 text-sm"
                  >
                    <FaSave size={13} />
                    {savingMovie ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
              {/* 2. Netflix-Style Seasons & Episodes Studio (Series Only) */}
              {form.type === 'series' && (
                <div
                  id="seasons"
                  className="bg-[#1f1f1f] border border-[#333] rounded-2xl p-5 sm:p-6 space-y-6 shadow-xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2e2e2e] pb-4">
                    <div>
                      <h2 className="text-white font-bold text-xl flex items-center gap-2">
                        <FaLayerGroup className="text-[#E50914]" /> Seasons & Episodes
                      </h2>
                      <p className="text-[#808080] text-xs mt-1">
                        Create seasons separately, then add, upload, or edit episodes inside each season.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const maxS = seasonsList.reduce((m, s) => Math.max(m, s.season), 0);
                        setNewSeasonNum(maxS + 1);
                        setNewSeasonTitle(`Season ${maxS + 1}`);
                        setNewSeasonDesc('');
                        setShowAddSeason((v) => !v);
                      }}
                      className="flex items-center gap-2 bg-[#E50914] hover:bg-[#c40812] text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors"
                    >
                      <FaPlus size={11} /> Add Season
                    </button>
                  </div>

                  {/* Add New Season Form */}
                  {showAddSeason && (
                    <form
                      onSubmit={handleAddSeason}
                      className="bg-[#262626] border border-[#E50914]/40 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-white font-semibold text-sm">Create New Season</h3>
                        <button
                          type="button"
                          onClick={() => setShowAddSeason(false)}
                          className="text-[#808080] hover:text-white"
                        >
                          <FaTimes size={13} />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-3">
                          <label className="text-[#9aa0a6] text-xs mb-1 block">Season # *</label>
                          <input
                            type="number"
                            min={1}
                            value={newSeasonNum}
                            onChange={(e) =>
                              setNewSeasonNum(Math.max(1, parseInt(e.target.value, 10) || 1))
                            }
                            required
                            className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-sm font-bold text-center"
                          />
                        </div>
                        <div className="sm:col-span-9">
                          <label className="text-[#9aa0a6] text-xs mb-1 block">
                            Season Title (e.g. Season 2 or Part 2)
                          </label>
                          <input
                            type="text"
                            value={newSeasonTitle}
                            onChange={(e) => setNewSeasonTitle(e.target.value)}
                            placeholder={`Season ${newSeasonNum}`}
                            className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[#9aa0a6] text-xs mb-1 block">
                          Season Description (Optional)
                        </label>
                        <input
                          type="text"
                          value={newSeasonDesc}
                          onChange={(e) => setNewSeasonDesc(e.target.value)}
                          placeholder="Short summary for this season..."
                          className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-sm"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddSeason(false)}
                          className="px-4 py-2 rounded-lg bg-[#333] text-xs text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#c40812] text-xs font-semibold text-white"
                        >
                          Save Season
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Season Tabs */}
                  <div className="flex flex-wrap items-center gap-2">
                    {seasonsList.map((s) => {
                      const count = episodes.filter((e) => Number(e.season) === s.season).length;
                      const isActive = activeSeason === s.season;
                      return (
                        <button
                          key={s.season}
                          type="button"
                          onClick={() => {
                            setActiveSeason(s.season);
                            setEditingSeasonMeta(false);
                            setEditingEpId(null);
                          }}
                          className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors ${
                            isActive
                              ? 'bg-[#E50914] text-white shadow'
                              : 'bg-[#2a2a2a] text-[#ccc] hover:bg-[#333] border border-[#3a3a3a]'
                          }`}
                        >
                          <span>{s.title || `Season ${s.season}`}</span>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full ${
                              isActive ? 'bg-black/30 text-white' : 'bg-[#1a1a1a] text-[#9aa0a6]'
                            }`}
                          >
                            {count} ep{count === 1 ? '' : 's'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Season Controls Bar */}
                  <div className="bg-[#262626] border border-[#333] rounded-xl p-4 space-y-3">
                    {editingSeasonMeta ? (
                      <form onSubmit={handleUpdateSeasonMeta} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[#9aa0a6] text-xs mb-1 block">
                              Season {activeSeason} Title
                            </label>
                            <input
                              type="text"
                              value={seasonEditTitle}
                              onChange={(e) => setSeasonEditTitle(e.target.value)}
                              className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-[#9aa0a6] text-xs mb-1 block">
                              Season Description
                            </label>
                            <input
                              type="text"
                              value={seasonEditDesc}
                              onChange={(e) => setSeasonEditDesc(e.target.value)}
                              className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-sm"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingSeasonMeta(false)}
                            className="px-3 py-1.5 rounded-lg bg-[#333] text-xs text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-3 py-1.5 rounded-lg bg-[#4285F4] text-xs font-semibold text-white"
                          >
                            Save Season Info
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-white font-bold text-base">
                            {activeSeasonMeta.title}
                          </h3>
                          {activeSeasonMeta.description && (
                            <p className="text-[#9aa0a6] text-xs mt-0.5">
                              {activeSeasonMeta.description}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSeasonEditTitle(activeSeasonMeta.title);
                              setSeasonEditDesc(activeSeasonMeta.description || '');
                              setEditingSeasonMeta(true);
                            }}
                            className="flex items-center gap-1.5 bg-[#333] hover:bg-[#444] text-white px-3 py-1.5 rounded-lg text-xs font-medium"
                          >
                            <FaEdit size={11} /> Edit Season
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowAddEp((v) => !v)}
                            className="flex items-center gap-1.5 bg-[#4285F4] hover:bg-[#3367D6] text-white px-3 py-1.5 rounded-lg text-xs font-semibold"
                          >
                            <FaPlus size={11} /> Add / Upload Episode
                          </button>
                          <Link
                            href={`/admin/add-episode?movieId=${id}&season=${activeSeason}`}
                            className="flex items-center gap-1.5 bg-[#333] hover:bg-[#444] text-[#e8eaed] px-3 py-1.5 rounded-lg text-xs font-medium"
                          >
                            Bulk Add (+5)
                          </Link>
                          {seasonsList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSeason(activeSeason)}
                              className="flex items-center gap-1.5 bg-[#E50914]/15 hover:bg-[#E50914]/30 text-[#E50914] border border-[#E50914]/30 px-3 py-1.5 rounded-lg text-xs font-medium"
                            >
                              <FaTrash size={11} /> Delete Season
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  {/* Add / Upload Single Episode Form under Active Season */}
                  {showAddEp && (
                    <form
                      onSubmit={handleCreateEpisode}
                      className="bg-[#262626] border border-[#4285F4]/40 rounded-xl p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-[#333] pb-2.5">
                        <h4 className="text-white font-semibold text-sm">
                          Add Episode to {activeSeasonMeta.title}
                        </h4>
                        <button
                          type="button"
                          onClick={() => setShowAddEp(false)}
                          className="text-[#808080] hover:text-white"
                        >
                          <FaTimes size={13} />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-2">
                          <label className="text-[#9aa0a6] text-xs mb-1 block">Ep # *</label>
                          <input
                            type="number"
                            min={1}
                            value={newEp.episode}
                            onChange={(e) =>
                              setNewEp((p) => ({
                                ...p,
                                episode: Math.max(1, parseInt(e.target.value, 10) || 1),
                              }))
                            }
                            required
                            className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs font-bold text-center"
                          />
                        </div>
                        <div className="sm:col-span-7">
                          <label className="text-[#9aa0a6] text-xs mb-1 block">Episode Title *</label>
                          <input
                            type="text"
                            value={newEp.title}
                            onChange={(e) => setNewEp((p) => ({ ...p, title: e.target.value }))}
                            placeholder={`e.g. Episode ${newEp.episode}`}
                            required
                            className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="text-[#9aa0a6] text-xs mb-1 block">Duration</label>
                          <input
                            type="text"
                            value={newEp.duration}
                            onChange={(e) => setNewEp((p) => ({ ...p, duration: e.target.value }))}
                            placeholder="45m"
                            className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                          />
                        </div>
                      </div>

                      {/* Video URL or Upload */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[#9aa0a6] text-xs flex items-center gap-1.5">
                            <FaLink className="text-[#4285F4]" /> Video Link or Upload *
                          </label>
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setNewEp((p) => ({ ...p, videoMode: 'url' }))}
                              className={`px-2.5 py-0.5 rounded ${
                                newEp.videoMode === 'url'
                                  ? 'bg-[#4285F4] text-white font-semibold'
                                  : 'text-[#808080] hover:text-white'
                              }`}
                            >
                              Paste Link
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewEp((p) => ({ ...p, videoMode: 'upload' }))}
                              className={`px-2.5 py-0.5 rounded ${
                                newEp.videoMode === 'upload'
                                  ? 'bg-[#4285F4] text-white font-semibold'
                                  : 'text-[#808080] hover:text-white'
                              }`}
                            >
                              Upload Video
                            </button>
                          </div>
                        </div>

                        {newEp.videoMode === 'url' ? (
                          <input
                            type="url"
                            value={newEp.videoUrl}
                            onChange={(e) => setNewEp((p) => ({ ...p, videoUrl: e.target.value }))}
                            placeholder="https://drive.google.com/file/d/... or .mp4"
                            className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs font-mono"
                          />
                        ) : (
                          <label className="flex items-center gap-3 bg-[#1a1a1a] border border-dashed border-[#3c4043] hover:border-[#4285F4] rounded-lg px-4 py-3 cursor-pointer">
                            <FaUpload className="text-[#808080]" />
                            <span className="text-xs text-[#ccc] truncate">
                              {newEp.videoFile
                                ? newEp.videoFile.name
                                : 'Choose video file (MP4, WebM)'}
                            </span>
                            <input
                              type="file"
                              accept="video/*"
                              onChange={(e) =>
                                setNewEp((p) => ({ ...p, videoFile: e.target.files?.[0] || null }))
                              }
                              className="hidden"
                            />
                          </label>
                        )}
                        {newEpProgress !== null && (
                          <div className="w-full bg-[#333] rounded-full h-2 overflow-hidden mt-1">
                            <div
                              className="bg-[#4285F4] h-2 transition-all"
                              style={{ width: `${newEpProgress}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[#9aa0a6] text-xs mb-1 block">
                            Episode Thumbnail URL / Upload
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={newEp.thumbnail}
                              onChange={(e) =>
                                setNewEp((p) => ({ ...p, thumbnail: e.target.value }))
                              }
                              placeholder="Image URL or upload"
                              className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                            />
                            <label className="p-2 bg-[#333] hover:bg-[#444] rounded-lg cursor-pointer shrink-0">
                              <FaUpload size={11} />
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  handleImageToBase64(e.target.files?.[0] || null, (url) =>
                                    setNewEp((p) => ({ ...p, thumbnail: url }))
                                  )
                                }
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>
                        <div>
                          <label className="text-[#9aa0a6] text-xs mb-1 block">Description</label>
                          <input
                            type="text"
                            value={newEp.description}
                            onChange={(e) =>
                              setNewEp((p) => ({ ...p, description: e.target.value }))
                            }
                            placeholder="Brief episode summary..."
                            className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <label className="flex items-center gap-2 cursor-pointer text-xs text-[#ccc]">
                          <input
                            type="checkbox"
                            checked={newEp.downloadable}
                            onChange={(e) =>
                              setNewEp((p) => ({ ...p, downloadable: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 accent-[#4285F4]"
                          />
                          <span>Allow download</span>
                        </label>
                        <button
                          type="submit"
                          disabled={savingNewEp}
                          className="flex items-center gap-2 bg-[#4285F4] hover:bg-[#3367D6] text-white px-5 py-2 rounded-lg text-xs font-semibold disabled:opacity-50"
                        >
                          <FaCheck size={11} />
                          {savingNewEp
                            ? newEpProgress !== null
                              ? `Uploading ${newEpProgress}%...`
                              : 'Saving...'
                            : `Save Episode to Season ${activeSeason}`}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Episodes List in Active Season */}
                  <div className="space-y-3">
                    {activeSeasonEpisodes.length === 0 ? (
                      <div className="bg-[#181818] border border-dashed border-[#333] rounded-xl p-8 text-center">
                        <p className="text-[#9aa0a6] text-sm mb-3">
                          No episodes in {activeSeasonMeta.title} yet.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowAddEp(true)}
                          className="inline-flex items-center gap-2 bg-[#4285F4] hover:bg-[#3367D6] text-white px-4 py-2 rounded-lg text-xs font-semibold"
                        >
                          <FaPlus size={10} /> Add First Episode to Season {activeSeason}
                        </button>
                      </div>
                    ) : (
                      activeSeasonEpisodes.map((ep) => {
                        const isEditing = editingEpId === ep.id;
                        return (
                          <div
                            key={ep.id}
                            className="bg-[#262626] border border-[#333] rounded-xl p-4 space-y-3"
                          >
                            {isEditing ? (
                              <form onSubmit={handleSaveEpisodeEdit} className="space-y-3">
                                <div className="flex items-center justify-between border-b border-[#333] pb-2">
                                  <span className="text-sm font-semibold text-[#4285F4]">
                                    Editing Episode {ep.episode}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setEditingEpId(null)}
                                    className="text-[#808080] hover:text-white"
                                  >
                                    <FaTimes size={13} />
                                  </button>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
                                  <div className="sm:col-span-2">
                                    <label className="text-[#9aa0a6] text-[11px] mb-1 block">
                                      Season #
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      value={editEp.season}
                                      onChange={(e) =>
                                        setEditEp((p) => ({
                                          ...p,
                                          season: Math.max(1, parseInt(e.target.value, 10) || 1),
                                        }))
                                      }
                                      className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-2.5 py-2 rounded-lg text-xs font-bold text-center"
                                    />
                                  </div>
                                  <div className="sm:col-span-2">
                                    <label className="text-[#9aa0a6] text-[11px] mb-1 block">
                                      Ep #
                                    </label>
                                    <input
                                      type="number"
                                      min={1}
                                      value={editEp.episode}
                                      onChange={(e) =>
                                        setEditEp((p) => ({
                                          ...p,
                                          episode: Math.max(1, parseInt(e.target.value, 10) || 1),
                                        }))
                                      }
                                      className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-2.5 py-2 rounded-lg text-xs font-bold text-center"
                                    />
                                  </div>
                                  <div className="col-span-2 sm:col-span-5">
                                    <label className="text-[#9aa0a6] text-[11px] mb-1 block">
                                      Title *
                                    </label>
                                    <input
                                      type="text"
                                      value={editEp.title}
                                      onChange={(e) =>
                                        setEditEp((p) => ({ ...p, title: e.target.value }))
                                      }
                                      required
                                      className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                                    />
                                  </div>
                                  <div className="col-span-2 sm:col-span-3">
                                    <label className="text-[#9aa0a6] text-[11px] mb-1 block">
                                      Duration
                                    </label>
                                    <input
                                      type="text"
                                      value={editEp.duration}
                                      onChange={(e) =>
                                        setEditEp((p) => ({ ...p, duration: e.target.value }))
                                      }
                                      className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                                    />
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between">
                                    <label className="text-[#9aa0a6] text-[11px]">
                                      Video Link or Upload New File
                                    </label>
                                    <div className="flex gap-1.5 text-[11px]">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditEp((p) => ({ ...p, videoMode: 'url' }))
                                        }
                                        className={`px-2 py-0.5 rounded ${
                                          editEp.videoMode === 'url'
                                            ? 'bg-[#4285F4] text-white'
                                            : 'text-[#808080]'
                                        }`}
                                      >
                                        Link
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditEp((p) => ({ ...p, videoMode: 'upload' }))
                                        }
                                        className={`px-2 py-0.5 rounded ${
                                          editEp.videoMode === 'upload'
                                            ? 'bg-[#4285F4] text-white'
                                            : 'text-[#808080]'
                                        }`}
                                      >
                                        Upload
                                      </button>
                                    </div>
                                  </div>
                                  {editEp.videoMode === 'url' ? (
                                    <input
                                      type="url"
                                      value={editEp.videoUrl}
                                      onChange={(e) =>
                                        setEditEp((p) => ({ ...p, videoUrl: e.target.value }))
                                      }
                                      className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs font-mono"
                                    />
                                  ) : (
                                    <label className="flex items-center gap-2 bg-[#1a1a1a] border border-dashed border-[#3c4043] rounded-lg px-3 py-2.5 cursor-pointer text-xs text-[#ccc]">
                                      <FaUpload />
                                      <span className="truncate">
                                        {editEp.videoFile
                                          ? editEp.videoFile.name
                                          : 'Choose replacement video file'}
                                      </span>
                                      <input
                                        type="file"
                                        accept="video/*"
                                        onChange={(e) =>
                                          setEditEp((p) => ({
                                            ...p,
                                            videoFile: e.target.files?.[0] || null,
                                          }))
                                        }
                                        className="hidden"
                                      />
                                    </label>
                                  )}
                                  {editEpProgress !== null && (
                                    <p className="text-xs text-[#4285F4]">
                                      Uploading: {editEpProgress}%
                                    </p>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={editEp.thumbnail}
                                      onChange={(e) =>
                                        setEditEp((p) => ({ ...p, thumbnail: e.target.value }))
                                      }
                                      placeholder="Thumbnail URL"
                                      className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                                    />
                                    <label className="p-2 bg-[#333] hover:bg-[#444] rounded-lg cursor-pointer shrink-0">
                                      <FaUpload size={11} />
                                      <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) =>
                                          handleImageToBase64(e.target.files?.[0] || null, (url) =>
                                            setEditEp((p) => ({ ...p, thumbnail: url }))
                                          )
                                        }
                                        className="hidden"
                                      />
                                    </label>
                                  </div>
                                  <input
                                    type="text"
                                    value={editEp.description}
                                    onChange={(e) =>
                                      setEditEp((p) => ({ ...p, description: e.target.value }))
                                    }
                                    placeholder="Description"
                                    className="w-full bg-[#1a1a1a] border border-[#3c4043] text-white px-3 py-2 rounded-lg text-xs"
                                  />
                                </div>

                                <div className="flex items-center justify-between pt-1">
                                  <label className="flex items-center gap-2 text-xs text-[#ccc] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={editEp.downloadable}
                                      onChange={(e) =>
                                        setEditEp((p) => ({ ...p, downloadable: e.target.checked }))
                                      }
                                      className="w-3.5 h-3.5 accent-[#4285F4]"
                                    />
                                    <span>Downloadable</span>
                                  </label>
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingEpId(null)}
                                      className="px-3 py-1.5 rounded-lg bg-[#333] text-xs text-white"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={savingEditEp}
                                      className="px-4 py-1.5 rounded-lg bg-[#4285F4] hover:bg-[#3367D6] text-xs font-semibold text-white disabled:opacity-50"
                                    >
                                      {savingEditEp ? 'Saving...' : 'Save Episode'}
                                    </button>
                                  </div>
                                </div>
                              </form>
                            ) : (
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-start sm:items-center gap-3 min-w-0">
                                  <div className="relative w-24 h-14 rounded-lg overflow-hidden bg-[#1a1a1a] shrink-0 border border-[#333]">
                                    {ep.thumbnail ? (
                                      <img
                                        src={ep.thumbnail}
                                        alt={ep.title}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-[#555]">
                                        <FaPlay size={12} />
                                      </div>
                                    )}
                                    <span className="absolute bottom-1 left-1 bg-black/80 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                                      E{ep.episode}
                                    </span>
                                  </div>

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h4 className="text-white font-semibold text-sm truncate">
                                        {ep.episode}. {ep.title}
                                      </h4>
                                      {ep.duration && (
                                        <span className="text-[11px] text-[#9aa0a6] bg-[#1a1a1a] px-2 py-0.5 rounded">
                                          {ep.duration}
                                        </span>
                                      )}
                                      {ep.downloadable && (
                                        <span className="text-[10px] text-green-400 bg-green-500/10 px-2 py-0.5 rounded">
                                          Download
                                        </span>
                                      )}
                                    </div>
                                    {ep.description && (
                                      <p className="text-[#9aa0a6] text-xs mt-0.5 line-clamp-1">
                                        {ep.description}
                                      </p>
                                    )}
                                    <p className="text-[#666] text-[11px] font-mono truncate mt-0.5">
                                      {ep.videoUrl}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                  <button
                                    type="button"
                                    onClick={() => startEditingEpisode(ep)}
                                    className="flex items-center gap-1.5 bg-[#333] hover:bg-[#444] text-white px-3 py-1.5 rounded-lg text-xs font-medium"
                                  >
                                    <FaEdit size={11} /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEpisode(ep.id, ep.title)}
                                    className="p-2 bg-[#333] hover:bg-[#E50914]/20 text-[#9aa0a6] hover:text-[#E50914] rounded-lg transition-colors"
                                    title="Delete Episode"
                                  >
                                    <FaTrash size={12} />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AdminGuard>
  );
}