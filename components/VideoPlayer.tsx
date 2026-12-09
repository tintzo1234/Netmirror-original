'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamicComponent from 'next/dynamic';
import {
  FaArrowLeft,
  FaCompress,
  FaDownload,
  FaExpand,
  FaPlay,
  FaStepBackward,
  FaStepForward,
} from 'react-icons/fa';
import { MdAspectRatio } from 'react-icons/md';
import { getGoogleDriveEmbedUrl } from '@/lib/video';

const ReactPlayer = dynamicComponent(() => import('react-player'), { ssr: false });

type RatioMode = 'auto' | '16:9' | '21:9' | '4:3' | 'fill';

const RATIO_ORDER: RatioMode[] = ['auto', '16:9', '21:9', '4:3', 'fill'];
const RATIO_LABELS: Record<RatioMode, string> = {
  auto: 'Auto',
  '16:9': '16:9',
  '21:9': '21:9',
  '4:3': '4:3',
  fill: 'Fill',
};

const STORAGE_KEY = 'netmirror_player_ratio';

interface VideoPlayerProps {
  rawUrl?: string | null;
  title: string;
  subtitle?: string;
  downloadUrl?: string;
  onBack?: () => void;
  hasPrevEpisode?: boolean;
  onPrevEpisode?: () => void;
  hasNextEpisode?: boolean;
  onNextEpisode?: () => void;
}

export default function VideoPlayer({
  rawUrl,
  title,
  subtitle,
  downloadUrl,
  onBack,
  hasPrevEpisode,
  onPrevEpisode,
  hasNextEpisode,
  onNextEpisode,
}: VideoPlayerProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<RatioMode>('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });

  const driveEmbedUrl = useMemo(() => getGoogleDriveEmbedUrl(rawUrl), [rawUrl]);

  // Load saved ratio preference per device
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as RatioMode | null;
      if (saved && RATIO_ORDER.includes(saved)) {
        setRatio(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Track device viewport size & orientation for Auto device-aware ratio
  useEffect(() => {
    const update = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(
        document.fullscreenElement ||
          (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
      );
      setIsFullscreen(active);
      if (!active) {
        try {
          (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
        } catch {
          // Ignore unsupported browsers
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const cycleRatio = useCallback(() => {
    setRatio((prev) => {
      const idx = RATIO_ORDER.indexOf(prev);
      const next = RATIO_ORDER[(idx + 1) % RATIO_ORDER.length];
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (
        document.fullscreenElement ||
        (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
      ) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else {
          (document as unknown as { webkitExitFullscreen?: () => void }).webkitExitFullscreen?.();
        }
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
        try {
          await (
            screen.orientation as unknown as { lock?: (o: string) => Promise<void> }
          )?.lock?.('landscape');
        } catch {
          // Ignore on desktop / iOS
        }
      } else if (
        (el as unknown as { webkitRequestFullscreen?: () => Promise<void> }).webkitRequestFullscreen
      ) {
        await (el as unknown as { webkitRequestFullscreen: () => Promise<void> }).webkitRequestFullscreen();
      }
    } catch (err) {
      console.error('Fullscreen error:', err);
    }
  }, []);

  // Compute stage class based on current device & ratio preference
  const stageClass = useMemo(() => {
    if (isFullscreen) {
      return 'flex-1 w-full h-full min-h-0';
    }

    if (ratio === '16:9') {
      return 'w-full max-w-[calc(84dvh*16/9)] aspect-video mx-auto';
    }
    if (ratio === '21:9') {
      return 'w-full max-w-[calc(84dvh*21/9)] aspect-[21/9] mx-auto';
    }
    if (ratio === '4:3') {
      return 'w-full max-w-[calc(84dvh*4/3)] aspect-[4/3] mx-auto';
    }
    if (ratio === 'fill') {
      return 'w-full h-[calc(100dvh-54px)] min-h-[240px]';
    }

    // Auto mode: adapt smoothly to Mobile Portrait, Mobile Landscape, Tablet, PC & TV
    const isLandscape = viewport.w > viewport.h;
    const isShortLandscape = isLandscape && viewport.h <= 540; // Mobile landscape
    const isMobilePortrait = !isLandscape && viewport.w < 640;

    if (isShortLandscape) {
      return 'w-full h-[calc(100dvh-52px)] min-h-[200px]';
    }
    if (isMobilePortrait) {
      return 'w-full aspect-video min-h-[210px]';
    }
    if (viewport.w < 1024) {
      // Tablet
      return 'w-full aspect-video max-h-[75dvh] mx-auto';
    }
    // PC & Smart TV
    return 'w-full h-[calc(100dvh-56px)] max-h-[85dvh] min-h-[400px]';
  }, [isFullscreen, ratio, viewport]);

  const focusRing =
    'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#4285F4] transition-all';

  return (
    <div
      ref={wrapperRef}
      className={`w-full bg-black flex flex-col ${isFullscreen ? 'h-screen w-screen' : ''}`}
    >
      {/* Top Bar (above player — never overlaps mobile or TV controls) */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-[#141414] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {onBack && (
            <button
              onClick={onBack}
              aria-label="Back"
              className={`flex items-center gap-1.5 text-white hover:text-[#4285F4] bg-[#262626] hover:bg-[#303134] px-3 py-1.5 rounded-full border border-white/15 text-xs sm:text-sm font-medium shrink-0 ${focusRing}`}
            >
              <FaArrowLeft size={12} />
              <span className="hidden sm:inline">Back</span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="text-white font-semibold text-xs sm:text-sm md:text-base truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[#9aa0a6] text-[11px] sm:text-xs truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {hasPrevEpisode && onPrevEpisode && (
            <button
              onClick={onPrevEpisode}
              title="Previous Episode"
              aria-label="Previous Episode"
              className={`hidden sm:flex items-center justify-center bg-[#262626] hover:bg-[#303134] text-white p-2 rounded-full border border-white/15 ${focusRing}`}
            >
              <FaStepBackward size={12} />
            </button>
          )}
          {hasNextEpisode && onNextEpisode && (
            <button
              onClick={onNextEpisode}
              title="Next Episode"
              aria-label="Next Episode"
              className={`hidden sm:flex items-center justify-center bg-[#262626] hover:bg-[#303134] text-white p-2 rounded-full border border-white/15 ${focusRing}`}
            >
              <FaStepForward size={12} />
            </button>
          )}

          {/* Device Ratio / Fit Switcher */}
          <button
            onClick={cycleRatio}
            title="Change Player Aspect Ratio"
            aria-label={`Aspect Ratio: ${RATIO_LABELS[ratio]}`}
            className={`flex items-center gap-1 bg-[#262626] hover:bg-[#303134] text-white px-2.5 sm:px-3 py-1.5 rounded-full border border-white/15 text-[11px] sm:text-xs font-medium ${focusRing}`}
          >
            <MdAspectRatio size={15} className="text-[#4285F4]" />
            <span>{RATIO_LABELS[ratio]}</span>
          </button>

          {/* Fullscreen Toggle */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className={`flex items-center justify-center bg-[#262626] hover:bg-[#303134] text-white p-2 rounded-full border border-white/15 ${focusRing}`}
          >
            {isFullscreen ? <FaCompress size={13} /> : <FaExpand size={13} />}
          </button>

          {/* Download Button */}
          {downloadUrl && (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              aria-label="Download"
              className={`flex items-center gap-1.5 bg-[#4285F4] hover:bg-[#3367D6] text-white px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold ${focusRing}`}
            >
              <FaDownload size={12} />
              <span className="hidden sm:inline">Download</span>
            </a>
          )}
        </div>
      </div>

      {/* Responsive Player Cinema Stage */}
      <div className="w-full bg-black flex items-center justify-center flex-1 min-h-0">
        {rawUrl ? (
          <div className={`relative bg-black overflow-hidden ${stageClass}`}>
            {driveEmbedUrl ? (
              <iframe
                src={driveEmbedUrl}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0 block"
              />
            ) : (
              <ReactPlayer
                url={rawUrl}
                playing
                controls
                playsinline
                width="100%"
                height="100%"
                config={{
                  file: {
                    attributes: {
                      playsInline: true,
                    },
                  },
                }}
              />
            )}
          </div>
        ) : (
          <div className="w-full aspect-video max-h-[75dvh] flex flex-col items-center justify-center bg-[#0a0a0a] px-6 text-center">
            <div className="w-16 h-16 rounded-full bg-[#4285F4]/20 text-[#4285F4] flex items-center justify-center mb-4">
              <FaPlay size={22} className="ml-1" />
            </div>
            <p className="text-white text-xl font-bold mb-1">{title}</p>
            <p className="text-[#9aa0a6] text-sm">Video not available yet.</p>
          </div>
        )}
      </div>
    </div>
  );
}