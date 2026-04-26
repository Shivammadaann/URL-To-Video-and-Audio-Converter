import { useState, useEffect, type CSSProperties } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Music, 
  Video, 
  Link as LinkIcon, 
  Loader2, 
  AlertCircle,
  User,
  Cookie,
  RefreshCw,
  ShieldCheck,
  Globe2,
  Sparkles,
  ArrowDownToLine,
  CircleHelp,
  ClipboardPaste,
  SearchCheck,
  SlidersHorizontal
} from 'lucide-react';

interface VideoQuality {
  height: number;
  label: string;
  filesize: number | null;
  filesizeEstimated?: boolean;
}

interface VideoInfo {
  title: string;
  thumbnail: string;
  duration: number;
  uploader: string;
  source: string;
  qualities?: VideoQuality[];
}

interface BrowserCookieSource {
  id: string;
  label: string;
  available: boolean;
}

interface BrowserCookieSettings {
  source: string;
  resolvedSource: string | null;
  sources: BrowserCookieSource[];
}

const formatBytes = (bytes: number | null, estimated = false) => {
  if (!bytes) return 'Unknown size';
  const mb = bytes / (1024 * 1024);
  const formatted = mb < 1024 ? `${mb.toFixed(1)} MB` : `${(mb / 1024).toFixed(2)} GB`;
  return estimated ? `~${formatted}` : formatted;
};

const fadeUp = {
  hidden: { opacity: 0, y: 22 },
  visible: { opacity: 1, y: 0 }
};

const staggerGroup = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.08
    }
  }
};

const smoothSpring = {
  type: 'spring',
  stiffness: 260,
  damping: 26
} as const;

const equalizerPattern = [
  82, 88, 92, 28, 56, 67, 22, 74, 44, 92, 86, 62,
  34, 30, 28, 75, 90, 88, 64, 36, 52, 70, 28, 78,
  96, 68, 22, 34, 48, 80, 84, 26, 58, 72, 44, 92,
  96, 88, 56, 72, 38, 26, 66, 84, 88, 30, 42, 54
];

const equalizerBars = Array.from({ length: 144 }, (_, index) => ({
  height: equalizerPattern[index % equalizerPattern.length],
  delay: -((index % 17) * 0.11),
  duration: 1.35 + (index % 9) * 0.09
}));

function LiveEqualizerBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden opacity-80">
      <div className="absolute inset-0 animate-gradient-drift bg-[linear-gradient(115deg,rgba(255,255,255,0.38),rgba(34,211,238,0.13),rgba(244,114,182,0.14),rgba(255,255,255,0.3))]" />
      <div className="absolute inset-0 bg-[linear-gradient(rgba(109,88,255,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(109,88,255,0.055)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:linear-gradient(to_bottom,black,transparent_82%)]" />
      <div className="absolute left-0 right-0 top-8 h-28 overflow-hidden opacity-65 [mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)]">
        <div className="equalizer-track flex h-full min-w-[1800px] items-end gap-3 px-4">
          {equalizerBars.map((bar, index) => (
            <span
              key={`top-${index}`}
              className="equalizer-bar"
              style={{
                '--bar-height': `${bar.height}%`,
                '--bar-delay': `${bar.delay}s`,
                '--bar-duration': `${bar.duration}s`
              } as CSSProperties}
            />
          ))}
        </div>
      </div>
      <div className="absolute left-0 top-44 h-28 w-[58rem] overflow-hidden opacity-45 [mask-image:linear-gradient(to_right,transparent,black_8%,black_88%,transparent)]">
        <div className="equalizer-track equalizer-track-slow flex h-full min-w-[1150px] items-end gap-3 px-4">
          {equalizerBars.slice(18, 96).map((bar, index) => (
            <span
              key={`middle-${index}`}
              className="equalizer-bar"
              style={{
                '--bar-height': `${Math.max(18, bar.height - 12)}%`,
                '--bar-delay': `${bar.delay - 0.25}s`,
                '--bar-duration': `${bar.duration + 0.22}s`
              } as CSSProperties}
            />
          ))}
        </div>
      </div>
      <div className="absolute bottom-10 right-0 h-24 w-[46rem] overflow-hidden opacity-35 [mask-image:linear-gradient(to_right,transparent,black_12%,black_92%,transparent)]">
        <div className="equalizer-track equalizer-track-reverse flex h-full min-w-[900px] items-end gap-3 px-4">
          {equalizerBars.slice(42, 108).map((bar, index) => (
            <span
              key={`bottom-${index}`}
              className="equalizer-bar"
              style={{
                '--bar-height': `${Math.max(16, bar.height - 24)}%`,
                '--bar-delay': `${bar.delay - 0.5}s`,
                '--bar-duration': `${bar.duration + 0.38}s`
              } as CSSProperties}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
  const [activeTab, setActiveTab] = useState<'video' | 'audio'>('video');
  const [audioFormat, setAudioFormat] = useState('mp3');
  const [videoQuality, setVideoQuality] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [cookieSettings, setCookieSettings] = useState<BrowserCookieSettings | null>(null);
  const [selectedCookieSource, setSelectedCookieSource] = useState('auto');
  const [loadingCookieSettings, setLoadingCookieSettings] = useState(false);
  const [savingCookies, setSavingCookies] = useState(false);
  const [cookieSettingsError, setCookieSettingsError] = useState<string | null>(null);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  const getCookieSourceLabel = (sourceId: string | null) => {
    if (!sourceId) return null;
    if (sourceId === 'auto') return 'Auto-detect';
    if (sourceId === 'none') return 'No cookies';
    return cookieSettings?.sources.find((source) => source.id === sourceId)?.label || sourceId;
  };

  const loadCookieSettings = async () => {
    setLoadingCookieSettings(true);
    setCookieSettingsError(null);
    try {
      const res = await fetch('/api/settings/browser-cookies');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load browser cookie settings');

      setCookieSettings(data);
      setSelectedCookieSource(data.source || 'auto');
    } catch (err: any) {
      setCookieSettingsError(err?.message || 'Could not load browser cookie settings.');
    } finally {
      setLoadingCookieSettings(false);
    }
  };

  useEffect(() => {
    loadCookieSettings();
  }, []);

  const saveCookies = async () => {
    setSavingCookies(true);
    setCookieSettingsError(null);
    try {
      const res = await fetch('/api/settings/browser-cookies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: selectedCookieSource })
      });
      const data = await res.json();
      if (res.ok) {
        setCookieSettings(data);
        setShowSettings(false);
      } else {
        setCookieSettingsError(data.error || 'Failed to save browser cookie settings.');
      }
    } catch (err: any) {
      setCookieSettingsError(err?.message || 'Error connecting to server.');
    } finally {
      setSavingCookies(false);
    }
  };

  const openCookieSettings = () => {
    setShowSettings(true);
    loadCookieSettings();
  };

  const fetchInfo = async () => {
    if (!url) return;
    setLoading(true);
    setError(null);
    setVideoInfo(null);
    
    try {
      const response = await fetch(`/api/info?url=${encodeURIComponent(url)}`);
      const data = await response.json();
      if (response.ok) {
        setVideoInfo(data);
        if (data.qualities && data.qualities.length > 0) {
          setVideoQuality(data.qualities[0].height);
        } else {
          setVideoQuality(null);
        }
      } else {
        setError(data.error || 'Failed to fetch video info');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not connect to server. Ensure URL is valid.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!url) return;
    const endpoint = activeTab === 'video' ? '/api/download/video' : '/api/download/audio';
    let params = `url=${encodeURIComponent(url)}`;
    if (activeTab === 'audio') {
      params += `&format=${audioFormat}`;
    } else if (activeTab === 'video' && videoQuality) {
      params += `&quality=${videoQuality}`;
    }
    window.location.href = `${endpoint}?${params}`;
  };

  const autoResolvedCookieLabel = getCookieSourceLabel(cookieSettings?.resolvedSource || null);
  const selectedBrowserSourceId =
    selectedCookieSource === 'auto'
      ? cookieSettings?.resolvedSource || null
      : selectedCookieSource === 'none'
        ? null
        : cookieSettings?.sources.find((source) => source.id === selectedCookieSource && source.available)?.id || null;
  const selectedCookieLabel = getCookieSourceLabel(selectedBrowserSourceId);
  const cookieSourceOptions = [
    { id: 'auto', label: 'Auto-detect', available: true },
    ...(cookieSettings?.sources || []),
    { id: 'none', label: 'No cookies', available: true }
  ];
  const supportedSites = [
    { name: 'YouTube', tone: 'bg-[#ff0000] text-white' },
    { name: 'Vimeo', tone: 'bg-[#1ab7ea] text-white' },
    { name: 'TikTok', tone: 'bg-slate-950 text-white' },
    { name: 'Instagram', tone: 'bg-fuchsia-500 text-white' },
    { name: 'Facebook', tone: 'bg-[#1877f2] text-white' },
    { name: 'X', tone: 'bg-slate-900 text-white' },
    { name: 'Twitch', tone: 'bg-[#9146ff] text-white' },
    { name: 'SoundCloud', tone: 'bg-[#ff5500] text-white' },
    { name: 'Reddit', tone: 'bg-[#ff4500] text-white' },
    { name: 'Dailymotion', tone: 'bg-[#00aaff] text-white' },
    { name: 'Bilibili', tone: 'bg-[#00aeec] text-white' },
    { name: 'More sites', tone: 'bg-white text-brand-text border border-brand-primary/15' }
  ];
  const howItWorksSteps = [
    {
      icon: ClipboardPaste,
      title: 'Paste a media URL',
      body: 'Copy a public media page URL from a supported website and paste it into the converter.'
    },
    {
      icon: SearchCheck,
      title: 'Analyze available formats',
      body: 'The app reads available video, audio, resolution, and size options using the local yt-dlp engine.'
    },
    {
      icon: SlidersHorizontal,
      title: 'Choose output and download',
      body: 'Select video quality or audio format, then download the media file directly from your browser.'
    }
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-[radial-gradient(circle_at_top_left,#d7dcff_0,#eef1ff_32%,#f8fbff_62%,#e6ecff_100%)] text-slate-800 font-sans selection:bg-brand-primary/30">
        <LiveEqualizerBackground />
        <motion.div
          initial="hidden"
          animate="visible"
          variants={staggerGroup}
          className="relative z-10 max-w-6xl mx-auto px-6 py-8"
        >
          {/* Header */}
          <motion.header variants={fadeUp} className="flex items-center justify-between pb-4 border-b border-brand-primary/15 mb-20">
            <div className="flex items-center gap-3">
              <motion.div
                animate={{ rotate: [0, 8, -8, 0] }}
                transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                className="w-10 h-10 rounded-2xl bg-white/70 border border-white/60 shadow-sm flex items-center justify-center text-brand-primary"
              >
                <Sparkles className="w-5 h-5" />
              </motion.div>
              <h1 className="text-xl font-bold text-brand-text">Media Converter</h1>
            </div>
            <div className="flex items-center gap-3">
              <motion.button
                onClick={() => setShowHowItWorks(true)}
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                className="bg-white/65 backdrop-blur-md px-4 py-2.5 rounded-full text-brand-text font-semibold text-sm hover:bg-white/90 transition-all shadow-sm border border-brand-primary/10 flex items-center gap-2"
              >
                <CircleHelp className="w-4 h-4" />
                <span>How it Works</span>
              </motion.button>
              <div className="hidden sm:flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-brand-text/50">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
                Ready
              </div>
            </div>
          </motion.header>

          <motion.main variants={staggerGroup} className="max-w-4xl mx-auto space-y-16">
            {/* Hero Section */}
            <motion.div variants={fadeUp} className="text-center space-y-6">
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, delay: 0.12 }}
                className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/55 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-text/70 shadow-sm backdrop-blur-md"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-primary opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-primary" />
                </span>
                Fast media extraction
              </motion.div>
              <h2 className="text-5xl md:text-6xl font-bold text-brand-text tracking-tight">
                URL to Media Converter
              </h2>
              <p className="text-brand-text/70 text-lg md:text-xl max-w-3xl mx-auto leading-relaxed">
                High-performance media extractor. Download high-quality videos or convert content to pure audio from any source.
              </p>
            </motion.div>

            {/* Main Action Area */}
            <motion.div variants={fadeUp} className="space-y-8">
              {/* Input Container */}
              <motion.div
                whileHover={{ y: -2 }}
                transition={smoothSpring}
                className="relative group max-w-4xl mx-auto"
              >
                <div className="absolute inset-0 bg-brand-primary/15 blur-2xl rounded-[40px] -z-10 opacity-0 group-focus-within:opacity-100 transition-opacity duration-500" />
                <div className="bg-white/50 backdrop-blur-xl rounded-[2.5rem] p-3 shadow-xl border border-white/60 flex items-center gap-3 transition-all duration-500 group-focus-within:shadow-2xl group-focus-within:shadow-brand-primary/15 group-focus-within:border-brand-primary/25">
                  <div className="pl-5 text-brand-text/40">
                    <LinkIcon className="w-8 h-8" />
                  </div>
                  <input 
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="Paste URL here"
                    className="flex-1 bg-white rounded-full py-4 px-6 focus:outline-none text-brand-text text-lg placeholder:text-brand-text/30"
                  />
                </div>
              </motion.div>

              {/* Analyze Button */}
              <div className="flex justify-center">
                <motion.button 
                  onClick={fetchInfo}
                  disabled={loading || !url}
                  whileHover={url && !loading ? { y: -2, scale: 1.02 } : undefined}
                  whileTap={url && !loading ? { scale: 0.96 } : undefined}
                  className="relative overflow-hidden bg-brand-primary hover:bg-brand-secondary text-white px-12 py-4 rounded-full text-lg font-bold transition-all shadow-lg shadow-brand-primary/30 disabled:opacity-50 disabled:scale-95 flex items-center gap-3"
                >
                  <span className="absolute inset-0 translate-x-[-120%] bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 hover:translate-x-[120%]" />
                  {loading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Analyzing
                    </>
                  ) : 'Analyze'}
                </motion.button>
              </div>

              <AnimatePresence>
                {loading && (
                  <motion.div
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={smoothSpring}
                    className="mx-auto max-w-2xl rounded-3xl border border-white/60 bg-white/45 p-5 shadow-lg backdrop-blur-xl"
                  >
                    <div className="flex items-center gap-4">
                      <div className="relative h-12 w-12 shrink-0 rounded-2xl bg-brand-primary/10 text-brand-primary flex items-center justify-center">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span className="absolute inset-0 rounded-2xl border border-brand-primary/20 animate-pulse" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-sm font-bold text-brand-text">Reading formats and sizes</span>
                          <span className="text-xs font-bold text-brand-text/50">Live</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/70">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-brand-primary via-cyan-400 to-brand-secondary"
                            initial={{ x: '-100%' }}
                            animate={{ x: ['-100%', '120%'] }}
                            transition={{ duration: 1.35, repeat: Infinity, ease: 'easeInOut' }}
                          />
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Error State */}
              <AnimatePresence>
                {error && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="flex items-center justify-center gap-3 p-4 text-rose-500 font-medium text-center"
                  >
                    <AlertCircle className="w-5 h-5 shrink-0" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {/* Result Area */}
            <AnimatePresence>
              {videoInfo && (
                <motion.div 
                  initial={{ opacity: 0, y: 34, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -18, scale: 0.98 }}
                  transition={smoothSpring}
                  whileInView={{ y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  className="bg-white/65 backdrop-blur-xl rounded-[2.5rem] overflow-hidden shadow-2xl shadow-brand-primary/10 border border-white/60"
                >
                  {/* Tabs */}
                  <div className="flex p-2 bg-brand-primary/5">
                    <motion.button 
                      onClick={() => setActiveTab('video')}
                      whileTap={{ scale: 0.98 }}
                      className={`relative flex-1 py-4 px-6 rounded-2xl flex items-center justify-center gap-2 transition-all overflow-hidden ${
                        activeTab === 'video' ? 'text-brand-primary font-bold' : 'text-slate-500 hover:text-slate-700 font-medium'
                      }`}
                    >
                      {activeTab === 'video' && (
                        <motion.span
                          layoutId="active-tab-pill"
                          transition={smoothSpring}
                          className="absolute inset-0 rounded-2xl bg-white shadow-sm"
                        />
                      )}
                      <Video className="relative w-5 h-5" />
                      <span className="relative">Video</span>
                    </motion.button>
                    <motion.button 
                      onClick={() => setActiveTab('audio')}
                      whileTap={{ scale: 0.98 }}
                      className={`relative flex-1 py-4 px-6 rounded-2xl flex items-center justify-center gap-2 transition-all overflow-hidden ${
                        activeTab === 'audio' ? 'text-brand-primary font-bold' : 'text-slate-500 hover:text-slate-700 font-medium'
                      }`}
                    >
                      {activeTab === 'audio' && (
                        <motion.span
                          layoutId="active-tab-pill"
                          transition={smoothSpring}
                          className="absolute inset-0 rounded-2xl bg-white shadow-sm"
                        />
                      )}
                      <Music className="relative w-5 h-5" />
                      <span className="relative">Audio</span>
                    </motion.button>
                  </div>
                  
                    <motion.div layout className="p-6 md:p-8 space-y-8">
                      <div className="flex flex-col md:flex-row gap-6">
                        <motion.div
                          whileHover={{ scale: 1.015 }}
                          transition={smoothSpring}
                          className="w-full md:w-[320px] lg:w-[380px] aspect-[16/9] bg-black rounded p-0.5 overflow-hidden shadow-sm relative shrink-0"
                        >
                          <img 
                            src={videoInfo.thumbnail} 
                            alt={videoInfo.title}
                            className="w-full h-full object-cover transition-transform duration-700 hover:scale-105 rounded-sm"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent" />
                        </motion.div>
                        
                        <div className="flex-1 space-y-3">
                          <motion.h3 layout className="text-2xl md:text-[28px] font-bold text-brand-text leading-tight line-clamp-3">
                            {videoInfo.title}
                          </motion.h3>
                          <div className="flex flex-wrap items-center gap-4 text-sm font-medium">
                            <span className="flex items-center gap-1.5 text-brand-text">
                              <User className="w-5 h-5 text-brand-primary/60 outline outline-1 outline-brand-primary/30 rounded-full" />
                              {videoInfo.uploader}
                            </span>
                            <span className="flex items-center gap-1 font-bold text-slate-800 text-lg">
                                {/* YouTube / Source logo text */}
                                <div className="bg-[#ff0000] text-white p-0.5 rounded-[4px] px-1.5 text-[10px] items-center flex justify-center mt-1">▶</div> 
                                <span className="tracking-tighter">{videoInfo.source === 'youtube' ? 'YouTube' : videoInfo.source}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Options */}
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={activeTab}
                          initial={{ opacity: 0, x: activeTab === 'video' ? -18 : 18 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: activeTab === 'video' ? 18 : -18 }}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                          className="space-y-4 pt-4"
                        >
                          {activeTab === 'video' && videoInfo.qualities && videoInfo.qualities.length > 0 && (
                            <div className="space-y-3">
                              <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Resolution</label>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                {videoInfo.qualities.map((q, index) => (
                                  <motion.button
                                    key={q.height}
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: index * 0.035 }}
                                    whileHover={{ y: -3, scale: 1.02 }}
                                    whileTap={{ scale: 0.97 }}
                                    onClick={() => setVideoQuality(q.height)}
                                    className={`relative overflow-hidden py-5 rounded-[1rem] flex flex-col items-center justify-center gap-1.5 transition-all border ${
                                      videoQuality === q.height 
                                        ? 'bg-brand-primary border-brand-primary text-white shadow-md shadow-brand-primary/25' 
                                        : 'bg-white/85 border-brand-primary/10 text-slate-600 hover:border-brand-primary/30 hover:bg-white'
                                    }`}
                                  >
                                    {videoQuality === q.height && (
                                      <motion.span layoutId="selected-quality-glow" className="absolute inset-0 bg-white/10" />
                                    )}
                                    <span className="relative text-lg font-bold tracking-tight">{q.label}</span>
                                    <span className={`relative text-[11px] font-bold ${videoQuality === q.height ? 'text-white/80' : 'text-slate-400'}`}>
                                      {formatBytes(q.filesize, q.filesizeEstimated)}
                                    </span>
                                  </motion.button>
                                ))}
                              </div>
                            </div>
                          )}
                          {activeTab === 'audio' && (
                            <div className="space-y-3">
                              <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Output Format</label>
                              <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
                                {['mp3', 'wav', 'm4a'].map((fmt, index) => (
                                  <motion.button
                                    key={fmt}
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: index * 0.045 }}
                                    whileHover={{ y: -3, scale: 1.02 }}
                                    whileTap={{ scale: 0.97 }}
                                    onClick={() => setAudioFormat(fmt)}
                                    className={`py-4 rounded-xl text-base font-bold transition-all border break-words ${
                                      audioFormat === fmt 
                                        ? 'bg-brand-primary border-brand-primary text-white shadow-md shadow-brand-primary/25' 
                                        : 'bg-white/85 border-brand-primary/10 text-slate-600 hover:border-brand-primary/30 hover:bg-white'
                                    }`}
                                  >
                                    {fmt.toUpperCase()}
                                  </motion.button>
                                ))}
                              </div>
                            </div>
                          )}
                        </motion.div>
                      </AnimatePresence>

                      <div className="flex justify-center pt-8 pb-4">
                        <motion.button 
                          onClick={handleDownload}
                          whileHover={{ y: -2, scale: 1.02 }}
                          whileTap={{ scale: 0.96 }}
                          className="relative overflow-hidden bg-[#a35cff] hover:bg-brand-secondary text-white px-16 py-3.5 rounded-full font-bold text-[17px] tracking-wide transition-all shadow-[0_8px_20px_rgb(139,92,246,0.25)] active:shadow-md flex items-center gap-2"
                        >
                          <ArrowDownToLine className="w-5 h-5" />
                          Download
                        </motion.button>
                      </div>
                    </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.main>

          <motion.footer
            variants={fadeUp}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.25 }}
            className="mt-20 border-t border-brand-primary/15 py-8"
          >
            <div className="flex flex-col items-center justify-between gap-5 sm:flex-row">
              <div className="text-center sm:text-left">
                <div className="text-sm font-bold text-brand-text">URL to Media Converter</div>
                <div className="text-xs font-medium text-brand-text/50">Total Tech Lab</div>
              </div>
              <motion.button 
                onClick={openCookieSettings}
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                className="bg-white/65 backdrop-blur-md px-5 py-2.5 rounded-full text-brand-text font-semibold text-sm hover:bg-white/90 transition-all shadow-sm border border-brand-primary/10 flex items-center gap-2"
              >
                <Cookie className="w-4 h-4" />
                <span>Browser Cookies</span>
              </motion.button>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {[
                {
                  title: 'Terms of Service',
                  body: 'Use this tool only for content you own, have permission to download, or are legally allowed to access. You are responsible for complying with the terms of each source platform.'
                },
                {
                  title: 'Privacy Policy',
                  body: 'URLs and browser-cookie access are processed locally by this app server for media analysis and download requests. Browser cookies are read at runtime and are not pasted into the interface.'
                },
                {
                  title: 'Copyright Claims',
                  body: 'If you believe this tool is being used with copyrighted material without authorization, stop using the related download and contact the relevant content host or rights owner.'
                }
              ].map((section) => (
                <motion.section
                  key={section.title}
                  whileHover={{ y: -2 }}
                  transition={smoothSpring}
                  className="rounded-2xl border border-white/60 bg-white/45 p-5 text-left shadow-sm backdrop-blur-md"
                >
                  <h3 className="text-sm font-black uppercase tracking-[0.16em] text-brand-text">
                    {section.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    {section.body}
                  </p>
                </motion.section>
              ))}
            </div>
          </motion.footer>

          <AnimatePresence>
            {showHowItWorks && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-900/40 backdrop-blur-sm"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setShowHowItWorks(false)}
                  className="absolute inset-0"
                />
                <motion.div
                  initial={{ scale: 0.92, opacity: 0, y: 22 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.94, opacity: 0, y: 12 }}
                  transition={smoothSpring}
                  className="relative max-h-[88vh] w-full max-w-4xl overflow-y-auto rounded-[2.5rem] border border-white/70 bg-white/95 p-8 shadow-2xl shadow-slate-900/20 backdrop-blur-xl md:p-10"
                >
                  <div className="flex flex-col gap-6">
                    <div className="space-y-3">
                      <div className="inline-flex items-center gap-2 rounded-full bg-brand-primary/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-brand-text">
                        <CircleHelp className="h-4 w-4" />
                        How it Works
                      </div>
                      <h2 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                        Download media across the internet
                      </h2>
                      <p className="max-w-3xl text-sm leading-relaxed text-slate-600 md:text-base">
                        Paste a supported media URL, analyze available formats, then choose the video quality or audio format you need. Use it only for content you own, have permission to download, or are legally allowed to access.
                      </p>
                    </div>

                    <div className="grid gap-4 md:grid-cols-3">
                      {howItWorksSteps.map((step, index) => {
                        const StepIcon = step.icon;
                        return (
                          <motion.section
                            key={step.title}
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: index * 0.07 }}
                            className="rounded-2xl border border-brand-primary/10 bg-slate-50/80 p-5"
                          >
                            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-primary text-white shadow-md shadow-brand-primary/20">
                              <StepIcon className="h-5 w-5" />
                            </div>
                            <h3 className="text-base font-bold text-slate-900">{step.title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
                          </motion.section>
                        );
                      })}
                    </div>

                    <div className="space-y-4">
                      <div>
                        <h3 className="text-sm font-black uppercase tracking-[0.16em] text-brand-text">
                          Popular supported sources
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">
                          The app works with many major sites supported by yt-dlp, including the platforms below and many more source websites.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                        {supportedSites.map((site, index) => (
                          <motion.div
                            key={site.name}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.16 + index * 0.025 }}
                            whileHover={{ y: -2, scale: 1.02 }}
                            className={`flex min-h-14 items-center justify-center rounded-2xl px-4 text-center text-sm font-black shadow-sm ${site.tone}`}
                          >
                            {site.name}
                          </motion.div>
                        ))}
                      </div>
                    </div>

                    <div className="flex justify-end pt-2">
                      <motion.button
                        onClick={() => setShowHowItWorks(false)}
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.97 }}
                        className="rounded-2xl bg-brand-primary px-7 py-3 text-sm font-bold text-white shadow-lg shadow-brand-primary/25 transition-all hover:bg-brand-secondary"
                      >
                        Got it
                      </motion.button>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Settings Modal (Overlay) */}
          <AnimatePresence>
            {showSettings && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-900/40 backdrop-blur-sm"
              >
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setShowSettings(false)}
                  className="absolute inset-0"
                />
                <motion.div 
                  initial={{ scale: 0.92, opacity: 0, y: 22 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.94, opacity: 0, y: 12 }}
                  transition={smoothSpring}
                  className="relative w-full max-w-xl bg-white/95 backdrop-blur-xl rounded-[2.5rem] p-10 shadow-2xl shadow-slate-900/20 space-y-8 border border-white/70"
                >
                  <div className="space-y-2">
                    <h2 className="text-2xl font-bold text-slate-800">Browser Cookies</h2>
                    <p className="text-slate-500 text-sm">Use a signed-in browser profile for restricted media requests.</p>
                  </div>

                  <div className="bg-brand-primary/5 rounded-2xl p-5 flex items-center gap-4">
                    <div className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                      selectedCookieLabel ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'
                    }`}>
                      {loadingCookieSettings ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-800">
                        {selectedCookieSource === 'none'
                          ? 'Cookies disabled'
                          : selectedCookieLabel
                            ? `Using ${selectedCookieLabel}`
                            : 'No browser profile detected'}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {selectedCookieSource === 'none'
                          ? 'Downloads will run without authenticated cookies.'
                          : 'Cookies are read locally by yt-dlp when a download starts.'}
                      </p>
                    </div>
                    <motion.button
                      onClick={loadCookieSettings}
                      disabled={loadingCookieSettings}
                      whileHover={{ rotate: loadingCookieSettings ? 0 : 18, scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      className="w-10 h-10 rounded-full bg-white text-brand-primary hover:bg-white/80 transition-all flex items-center justify-center disabled:opacity-50"
                      title="Refresh browser list"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingCookieSettings ? 'animate-spin' : ''}`} />
                    </motion.button>
                  </div>

                  {cookieSettingsError && (
                    <div className="flex items-center gap-2 text-sm text-rose-500 font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{cookieSettingsError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {cookieSourceOptions.map((source) => {
                      const selected = selectedCookieSource === source.id;
                      const disabled = !source.available && source.id !== 'auto' && source.id !== 'none';
                      return (
                        <motion.button
                          key={source.id}
                          onClick={() => setSelectedCookieSource(source.id)}
                          disabled={disabled}
                          whileHover={!disabled ? { y: -2, scale: 1.01 } : undefined}
                          whileTap={!disabled ? { scale: 0.98 } : undefined}
                          className={`p-4 rounded-2xl border text-left transition-all flex items-center gap-3 ${
                            selected
                              ? 'bg-brand-primary border-brand-primary text-white shadow-md'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-brand-primary/30 hover:bg-white disabled:opacity-45 disabled:hover:bg-slate-50 disabled:hover:border-slate-200'
                          }`}
                        >
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            selected ? 'bg-white/20 text-white' : 'bg-white text-brand-primary'
                          }`}>
                            {source.id === 'none' ? <AlertCircle className="w-4 h-4" /> : <Globe2 className="w-4 h-4" />}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-sm">{source.label}</div>
                            <div className={`text-[11px] font-semibold mt-0.5 ${
                              selected ? 'text-white/75' : source.available ? 'text-emerald-600' : 'text-slate-400'
                            }`}>
                              {source.id === 'auto'
                                ? (autoResolvedCookieLabel ? autoResolvedCookieLabel : 'Detect automatically')
                                : source.id === 'none'
                                  ? 'Unauthenticated'
                                  : source.available ? 'Detected' : 'Not found'}
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>

                  <div className="flex gap-3">
                    <motion.button 
                      onClick={() => setShowSettings(false)}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.97 }}
                      className="flex-1 py-4 rounded-2xl text-slate-500 font-bold hover:bg-slate-50 transition-all"
                    >
                      Cancel
                    </motion.button>
                    <motion.button 
                      onClick={saveCookies}
                      disabled={savingCookies || loadingCookieSettings}
                      whileHover={!savingCookies && !loadingCookieSettings ? { y: -2 } : undefined}
                      whileTap={!savingCookies && !loadingCookieSettings ? { scale: 0.97 } : undefined}
                      className="flex-1 bg-brand-primary text-white py-4 rounded-2xl font-bold hover:bg-brand-secondary transition-all disabled:opacity-50"
                    >
                      {savingCookies ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Apply'}
                    </motion.button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
    </div>
  );
}
