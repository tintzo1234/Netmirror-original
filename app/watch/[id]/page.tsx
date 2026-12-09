'use client';
export const dynamic = 'force-dynamic';
import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { getMovieById, getEpisodesByMovie, logWatchHistory } from '@/lib/firestore';
import { FaPlay } from 'react-icons/fa';
import VideoPlayer from '@/components/VideoPlayer';
import { getDownloadUrl } from '@/lib/video';

export default function WatchPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const [movie, setMovie] = useState<any>(null);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [currentEp, setCurrentEp] = useState<any>(null);
  const [season, setSeason] = useState<number>(1);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !user) router.push('/login');
  }, [user, loading, router]);

  useEffect(() => {
    if (!id || !user) return;
    async function load() {
      try {
        const m: any = await getMovieById(id);
        setMovie(m);
        if (m?.type === 'series') {
          const eps = await getEpisodesByMovie(id);
          setEpisodes(eps);
          if (eps.length > 0) {
            setCurrentEp(eps[0]);
            setSeason(Number((eps[0] as any).season) || 1);
          }
        }
        if (m) {
          logWatchHistory(user!.uid, id, m.type || 'movie', m.title).catch((err) =>
            console.error('Watch history log error:', err)
          );
        }
      } catch (err) {
        console.error('Watch page load error:', err);
      } finally {
        setFetching(false);
      }
    }
    load();
  }, [id, user]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-[#4285F4] text-4xl font-black animate-pulse">NETMIRROR</div>
      </div>
    );
  }

  if (fetching) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  if (!movie) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-white">Content not found.</div>
      </div>
    );
  }

  const rawVideoUrl = movie.type === 'series' ? currentEp?.videoUrl : movie.videoUrl;
  const seasonsMeta: Array<{ season: number; title?: string; description?: string }> =
    Array.isArray(movie.seasonsMeta) ? movie.seasonsMeta : [];
  const seasons = Array.from(new Set(episodes.map((e: any) => Number(e.season)))).sort(
    (a, b) => a - b
  );
  const seasonEps = episodes.filter((e: any) => Number(e.season) === season);
  const activeSeasonInfo = seasonsMeta.find((s) => Number(s.season) === season);

  const currentEpIndex = episodes.findIndex((e: any) => e.id === currentEp?.id);
  const prevEp = currentEpIndex > 0 ? episodes[currentEpIndex - 1] : null;
  const nextEp =
    currentEpIndex >= 0 && currentEpIndex < episodes.length - 1
      ? episodes[currentEpIndex + 1]
      : null;

  const selectEpisode = (ep: any) => {
    setCurrentEp(ep);
    if (ep?.season) setSeason(Number(ep.season));
  };

  const downloadLink = getDownloadUrl(rawVideoUrl);
  const subtitle = currentEp
    ? `S${currentEp.season}:E${currentEp.episode} — ${currentEp.title}`
    : undefined;

  return (
    <div className="min-h-screen bg-black">
      {/* Device-Adaptive Video Player (Mobile, Tablet, PC & TV) */}
      <VideoPlayer
        rawUrl={rawVideoUrl}
        title={movie.title}
        subtitle={subtitle}
        downloadUrl={downloadLink}
        onBack={() => router.back()}
        hasPrevEpisode={Boolean(prevEp)}
        onPrevEpisode={prevEp ? () => selectEpisode(prevEp) : undefined}
        hasNextEpisode={Boolean(nextEp)}
        onNextEpisode={nextEp ? () => selectEpisode(nextEp) : undefined}
      />

      {/* Episodes panel (series only) */}
      {movie.type === 'series' && episodes.length > 0 && (
        <div className="bg-[#202124] px-4 sm:px-6 py-6 border-t border-[#3c4043]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-white font-bold text-xl">
                {activeSeasonInfo?.title || `Season ${season}`}
              </h2>
              {activeSeasonInfo?.description && (
                <p className="text-[#9aa0a6] text-xs mt-1">{activeSeasonInfo.description}</p>
              )}
            </div>
            <span className="text-xs text-[#9aa0a6]">
              {seasonEps.length} Episode{seasonEps.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 mb-4">
            {seasons.map((s) => {
              const meta = seasonsMeta.find((m) => Number(m.season) === s);
              return (
                <button
                  key={s}
                  onClick={() => setSeason(s)}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-[#4285F4] ${
                    season === s
                      ? 'bg-[#4285F4] text-white'
                      : 'bg-[#303134] text-[#9aa0a6] hover:bg-[#3c4043]'
                  }`}
                >
                  {meta?.title || `Season ${s}`}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {seasonEps.map((ep: any) => (
              <button
                key={ep.id}
                onClick={() => selectEpisode(ep)}
                className={`flex items-start gap-3 p-3 rounded-xl text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-[#4285F4] ${
                  currentEp?.id === ep.id
                    ? 'bg-[#4285F4]/20 border border-[#4285F4]'
                    : 'bg-[#303134] hover:bg-[#3c4043]'
                }`}
              >
                {ep.thumbnail ? (
                  <img
                    src={ep.thumbnail}
                    alt={ep.title}
                    className="w-24 h-14 object-cover rounded-lg flex-none"
                  />
                ) : (
                  <div className="w-24 h-14 bg-[#202124] rounded-lg flex-none flex items-center justify-center">
                    <FaPlay className="text-[#9aa0a6]" size={12} />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-white text-sm font-medium truncate">
                      E{ep.episode}: {ep.title}
                    </p>
                    {ep.duration && (
                      <span className="text-[11px] text-[#9aa0a6] shrink-0">{ep.duration}</span>
                    )}
                  </div>
                  <p className="text-[#9aa0a6] text-xs mt-1 line-clamp-2">{ep.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Movie Details (shown for movies only; series shows Seasons & Episodes above) */}
      {movie.type !== 'series' && (
        <div className="bg-[#202124] px-4 sm:px-6 py-8 border-t border-[#3c4043]">
          <div className="max-w-4xl">
            <h2 className="text-white font-bold text-2xl sm:text-3xl mb-2">{movie.title}</h2>
            <div className="flex items-center flex-wrap gap-3 mb-4 text-sm text-[#9aa0a6]">
              {movie.rating && <span className="text-green-400 font-bold">{movie.rating}</span>}
              {movie.year && <span>{movie.year}</span>}
              {movie.genre && (
                <span className="bg-[#303134] px-3 py-1 rounded-full text-xs font-medium text-white border border-[#3c4043]">
                  {movie.genre}
                </span>
              )}
              {movie.duration && <span>{movie.duration}</span>}
            </div>
            {movie.description && (
              <p className="text-[#e8eaed] leading-relaxed text-sm max-w-2xl">{movie.description}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}