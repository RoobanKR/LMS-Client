import { useState, useRef, useEffect, useCallback } from "react";
import { fetchFileMcqs } from "./fileMcqList";
import FileMCQAnnotationForm from "../../../component/FileMCQAnnotationForm";
import { TEACHER_TOOLS_CSS, CornerBadges } from "../coursesdetailedview/components/TeacherSlideTools";
import { StrictSwitch, useStrictClass } from "../coursesdetailedview/components/strictMode"
import { RaisedHands, type HelpKind } from "../coursesdetailedview/components/privateHelp"
import { LivePollWindow, pollQuestionsOf } from "../coursesdetailedview/components/livePoll";
import { useSlidePolls } from "../coursesdetailedview/components/slidePolls";
import FileReport from "../coursesdetailedview/components/file-report/FileReport"
import LiveMcq from "../coursesdetailedview/components/file-report/LiveMcq"
import { useSlideExercises, clock, type ConfiguredLanguages } from "../coursesdetailedview/components/slide-exercise/slideExercises";
import ManageSlideExercise from "../coursesdetailedview/components/slide-exercise/ManageSlideExercise";
import { answerSide, MCQ_TYPES, rightAnswer } from "../coursesdetailedview/components/quiz/mcqTypes";
import {
  X, Play, Pause, Volume2, VolumeX, Maximize, Minimize,
  FileText, Sparkles, HelpCircle, BarChart3, SlidersHorizontal, Code2,
} from "lucide-react";
import { API_ORIGIN } from '@/lib/apiBase'

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function formatTime(seconds) {
  if (isNaN(seconds) || seconds === undefined) return "0:00";
  const hrs  = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2,"0")}:${String(secs).padStart(2,"0")}`;
  return `${mins}:${String(secs).padStart(2,"0")}`;
}

// ─── VIDEO VIEWER ──────────────────────────────────────────────────────────────
export default function VideoViewer({
  fileUrl = "",
  fileName = "",
  fileId = "",
  entityType = "",
  entityId = "",
  tabType = "",
  subcategory = "",
  folderPath = [],
  onClose,
  apiBaseUrl = `${API_ORIGIN}`,
  availableResolutions = [],       // e.g. ["360p","240p","base"]  ← resolution NAMES from backend
  fileUrlMap = {} as Record<string, string>, // e.g. { "360p": "https://...", "base": "https://..." }
  allVideos = [],
  currentVideoIndex = 0,
  onVideoChange = null,
  // Course Setup → Resource Type → Video: the AI Chat / AI Summary / Notes
  // sub-rows. Staff see the same buttons students do, so they're gated by the
  // same switches. Off by default — a caller that doesn't pass them has no
  // config to go on, and must not surface a feature the course never enabled.
  aiChatEnabled = false,
  aiSummaryEnabled = false,
  notesEnabled = false,
  courseId = "",
  hierarchy = [] as string[],
  // Course Setup → Resource Type → Video → MCQ (on unless turned off) and
  // Exercise (coding questions at a moment of the video; off unless turned on)
  mcqEnabled = true,
  exerciseEnabled = false,
  // The node's languages — which question forms an exercise may use
  configuredLanguages = null as ConfiguredLanguages | null,
  // Course Setup → Resource Type → Video → Strict mode: in class students can't
  // watch past the trainer's place; the switch is in the top bar (strictMode.tsx)
  strictMode = false,
  // … → Private help: the students' raised hands (privateHelp.tsx)
  helpKind = null as HelpKind | null,
}) {
  const videoRef        = useRef(null);
  const playerRef       = useRef(null);
  const controlsTimeout = useRef(null);
  const playPromise     = useRef(null);
  const qualityMenuRef  = useRef(null);  // wraps the whole quality selector widget

  const [isPlaying,    setIsPlaying]    = useState(false);
  const [currentTime,  setCurrentTime]  = useState(0);
  const [duration,     setDuration]     = useState(0);
  const [volume,       setVolume]       = useState(1);
  const [isMuted,      setIsMuted]      = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [handsOpen,    setHandsOpen]    = useState(false);  // the list of raised hands keeps the controls up
  const [buffering,    setBuffering]    = useState(false);
  const [videoError,   setVideoError]   = useState("");

  const strict = useStrictClass({ enabled: strictMode, courseId, fileId, kind: "video" },
    duration > 0 ? Math.floor(currentTime) : null, isPlaying);

  // Quality selector state
  const [selectedQuality, setSelectedQuality] = useState("auto");
  const [activeVideoUrl,  setActiveVideoUrl]  = useState(fileUrl);
  const [showQualityMenu, setShowQualityMenu] = useState(false);

  // ── Quality helpers ────────────────────────────────────────────────────────

  /** Human-readable label for a resolution name from the backend (e.g. "360p" → "360p", "base" → "HD") */
  const getQualityLabel = (resName: string): string => {
    if (!resName) return "HD";
    if (resName === "base") return "HD";
    return resName; // "360p", "240p", "720p", etc. are already good labels
  };

  /** Pick the best resolution NAME for the current network conditions */
  const getNetworkQualityName = (resolutions: string[]): string => {
    if (!resolutions.length) return "";
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    const effectiveType: string = conn?.effectiveType || "4g";
    const downlink: number = conn?.downlink ?? 10;
    const pick = (name: string) => resolutions.find(r => r.toLowerCase() === name.toLowerCase());
    // Slow network → lowest quality
    if (effectiveType === "slow-2g" || effectiveType === "2g" || downlink < 0.5) {
      return pick("240p") || resolutions[resolutions.length - 1];
    }
    // Medium network → medium quality
    if (effectiveType === "3g" || downlink < 2) {
      return pick("360p") || pick("480p") || resolutions[Math.floor(resolutions.length / 2)];
    }
    // Fast network → original / highest quality
    return pick("base") || pick("1080p") || pick("720p") || resolutions[0];
  };

  /** Resolve a resolution name to its actual playback URL */
  const getUrlForResName = (resName: string): string => {
    if (!resName) return fileUrl;
    // First look in the fileUrlMap passed from the backend
    if (fileUrlMap[resName]) return fileUrlMap[resName];
    // Fallback: if the name looks like a URL itself (backward compat), use it directly
    if (resName.includes("://")) return resName;
    return fileUrl;
  };

  // When fileUrl / fileUrlMap props change (e.g. different video in playlist), reset to auto
  useEffect(() => {
    setSelectedQuality("auto");
    const autoName = availableResolutions.length > 0 ? getNetworkQualityName(availableResolutions) : "";
    setActiveVideoUrl(autoName ? getUrlForResName(autoName) : fileUrl);
    setVideoError("");
  }, [fileUrl]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Re-apply network quality when connection speed changes (only when "auto" is selected)
  useEffect(() => {
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    if (!conn || !availableResolutions.length) return;
    const handleChange = () => {
      if (selectedQuality === "auto") {
        const name = getNetworkQualityName(availableResolutions);
        setActiveVideoUrl(name ? getUrlForResName(name) : fileUrl);
      }
    };
    conn.addEventListener("change", handleChange);
    return () => conn.removeEventListener("change", handleChange);
  }, [fileUrl, fileUrlMap, availableResolutions, selectedQuality]);  // eslint-disable-line react-hooks/exhaustive-deps

  const handleQualityChange = (res: string) => {
    const wasPlaying = isPlaying;
    if (wasPlaying) safePause();
    const saved = videoRef.current?.currentTime || 0;

    // Resolve the chosen resolution name → actual URL
    let newUrl: string;
    if (res === "auto") {
      const autoName = availableResolutions.length > 0 ? getNetworkQualityName(availableResolutions) : "";
      newUrl = autoName ? getUrlForResName(autoName) : fileUrl;
    } else {
      newUrl = getUrlForResName(res);
    }

    setSelectedQuality(res);
    setShowQualityMenu(false);
    setActiveVideoUrl(newUrl);   // keep React state in sync

    // Directly assign src on the DOM element so the swap is instant and
    // not dependent on React's render cycle completing before load() runs
    if (videoRef.current) {
      videoRef.current.src = newUrl;
      videoRef.current.load();
      videoRef.current.addEventListener("loadedmetadata", () => {
        if (!videoRef.current) return;
        videoRef.current.currentTime = saved;
        if (wasPlaying) safePlay();
      }, { once: true });
    }
  };

  // Close quality menu when user clicks / taps outside the quality widget.
  // Uses mousedown so it fires before any click handler, and checks the ref
  // so clicks INSIDE the widget (on the options) are never intercepted.
  useEffect(() => {
    if (!showQualityMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (qualityMenuRef.current && !(qualityMenuRef.current as HTMLElement).contains(e.target as Node)) {
        setShowQualityMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showQualityMenu]);

  const [notesOpen,    setNotesOpen]    = useState(false);
  const [aiOpen,       setAiOpen]       = useState(false);
  const showAIButton = aiChatEnabled || aiSummaryEnabled;

  const [contextMenu,   setContextMenu]  = useState({ x:0, y:0, show:false });
  const [menuTimestamp, setMenuTimestamp]= useState(0);

  const [savedMcqs,    setSavedMcqs]    = useState<any[]>([]);
  // Saved MCQs come from the server: the trainer's resource list carries none,
  // so a reopened file showed "+ Add MCQ" on slides that already had questions.
  // Reloading after each save also swaps temporary ids for the saved _ids that
  // Edit / Delete need.
  const folderKey = JSON.stringify(Array.isArray(folderPath) ? folderPath : [])
  const reloadSavedMcqs = useCallback(async () => {
    const qs = await fetchFileMcqs({ apiBaseUrl, entityType, entityId, tabType, subcategory, folderPath: JSON.parse(folderKey), fileId })
    if (qs) setSavedMcqs(qs)
  }, [apiBaseUrl, entityType, entityId, tabType, subcategory, folderKey, fileId])
  useEffect(() => { reloadSavedMcqs() }, [reloadSavedMcqs])
  const [showMcqList,  setShowMcqList]  = useState(false);
  // The moment whose live poll is open (see pollOnTime), and the one being edited
  const [pollAt,       setPollAt]       = useState<number | null>(null);
  const [pollEditAt,   setPollEditAt]   = useState<number | null>(null);
  const [reportOpen,   setReportOpen]   = useState(false);
  // The moment whose Live MCQ window is open
  const [liveMcqAt,    setLiveMcqAt]    = useState<number | null>(null);
  const polledAt        = useRef<Set<number>>(new Set());
  const resumeAfterPoll = useRef(false);
  const pollTimeRef     = useRef(0);
  const [showAnnotationModal, setShowAnnotationModal] = useState(false);
  const [annotationTimestamp, setAnnotationTimestamp] = useState(0);

  // ── Exercises at moments of the video (Course Setup → Video → Exercise):
  // right-click → Add / Manage Exercise at that moment, or the bar's button at
  // the current time; blue marks on the timeline and a blinking badge while
  // playback is at one. Students get it in a small practice window there
  // (video-player.tsx). Stored at whole seconds.
  const exTarget = {
    apiBaseUrl, entityType, entityId, tabType: tabType || "", subcategory: subcategory || "",
    folderPath: JSON.parse(folderKey) as string[], fileId, fileName, fileType: "video" as const, courseId,
  };
  const canExercise = exerciseEnabled && !!fileId && !!entityId;
  const { byPosition: exercisesBy, reload: reloadExercises } = useSlideExercises(exTarget, canExercise);
  const exerciseList = [...exercisesBy.values()].sort((a, b) => a.position - b.position);
  const exerciseNear = (t: number) => exerciseList.find(e => Math.abs(e.position - t) <= 1);
  const [exerciseEditAt, setExerciseEditAt] = useState<number | null>(null);
  const openExerciseEditor = (t: number) => {
    const near = exerciseNear(t);
    setContextMenu({ x: 0, y: 0, show: false });
    if (isPlaying) safePause();
    // The editor is page-size: full view (the player only) gives way to it
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setExerciseEditAt(near ? near.position : Math.max(0, Math.floor(t)));
  };
  const toolsHint = mcqEnabled && canExercise
    ? "Right-click anywhere on the video to create a poll, an MCQ or a coding exercise"
    : mcqEnabled
      ? "Right-click anywhere on the video to create a poll or an MCQ"
      : "Right-click anywhere on the video to create a coding exercise";
  const atExercise = canExercise ? exerciseNear(currentTime) : undefined;

  // ── Playback ────────────────────────────────────────────────────────────────
  const safePlay = async () => {
    if (!videoRef.current) return;
    try { playPromise.current=videoRef.current.play(); await playPromise.current; setIsPlaying(true); }
    catch { setIsPlaying(false); }
  };

  const safePause = () => {
    if (!videoRef.current) return;
    videoRef.current.pause(); setIsPlaying(false);
    if (playPromise.current) { playPromise.current.catch(()=>{}); playPromise.current=null; }
  };

  const handlePlayPause   = () => isPlaying ? safePause() : safePlay();
  const handleSeek        = (t) => { if (videoRef.current) { videoRef.current.currentTime=t; setCurrentTime(t); } };
  const handleVolumeChange= (v) => { if (videoRef.current) { videoRef.current.volume=v; setVolume(v); setIsMuted(v===0); } };
  const handleToggleMute  = () => { if (videoRef.current) { videoRef.current.muted=!isMuted; setIsMuted(!isMuted); } };

  const handleFullscreen = async () => {
    if (!playerRef.current) return;
    try { if (!isFullscreen) await playerRef.current.requestFullscreen(); else await document.exitFullscreen(); setIsFullscreen(!isFullscreen); }
    catch {}
  };

  const showControlsTemporarily = () => {
    setShowControls(true);
    if (controlsTimeout.current) clearTimeout(controlsTimeout.current);
    // Don't start the hide timer while the quality menu is open
    if (!showQualityMenu) {
      controlsTimeout.current = setTimeout(()=>{ if (isPlaying) setShowControls(false); },3000);
    }
  };

  useEffect(()=>{
    if (isPlaying) controlsTimeout.current=setTimeout(()=>setShowControls(false),3000);
    else setShowControls(true);
    return ()=>{ if (controlsTimeout.current) clearTimeout(controlsTimeout.current); };
  },[isPlaying]);

  // Keep controls visible while quality menu is open; restart timer when it closes
  useEffect(()=>{
    if (showQualityMenu) {
      if (controlsTimeout.current) clearTimeout(controlsTimeout.current);
      setShowControls(true);
    } else if (isPlaying) {
      if (controlsTimeout.current) clearTimeout(controlsTimeout.current);
      controlsTimeout.current = setTimeout(()=>setShowControls(false), 3000);
    }
  },[showQualityMenu]);


  useEffect(()=>{
    // Not while a question / exercise editor or the live poll is open, nor while typing
    if (showAnnotationModal || exerciseEditAt !== null || pollAt !== null || pollEditAt !== null || reportOpen || liveMcqAt !== null) return;
    const h=(e)=>{
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || t.tagName === "TEXTAREA" ||
        (t.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes((t as HTMLInputElement).type)));
      if (typing) return;
      switch(e.key){
        case " ": case "k": e.preventDefault(); handlePlayPause(); break;
        case "f": e.preventDefault(); handleFullscreen(); break;
        case "m": e.preventDefault(); handleToggleMute(); break;
        case "ArrowLeft":  e.preventDefault(); handleSeek(Math.max(0,currentTime-10)); break;
        case "ArrowRight": e.preventDefault(); handleSeek(Math.min(duration,currentTime+10)); break;
      }
    };
    document.addEventListener("keydown",h);
    return ()=>document.removeEventListener("keydown",h);
  },[isPlaying,currentTime,duration,showAnnotationModal,exerciseEditAt,pollAt,pollEditAt,reportOpen,liveMcqAt]);

  useEffect(()=>{
    const h=()=>setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange",h);
    return ()=>document.removeEventListener("fullscreenchange",h);
  },[]);

  useEffect(()=>{
    const h=()=>{ setContextMenu({x:0,y:0,show:false}); setShowQualityMenu(false); };
    document.addEventListener("click",h);
    return ()=>document.removeEventListener("click",h);
  },[]);

  useEffect(()=>()=>{
    if (controlsTimeout.current) clearTimeout(controlsTimeout.current);
    if (videoRef.current) { videoRef.current.pause(); videoRef.current.src=""; }
  },[]);

  // ── Context menu ────────────────────────────────────────────────────────────
  const handleContextMenu = (e) => {
    e.preventDefault();
    setMenuTimestamp(videoRef.current?.currentTime||0);
    setContextMenu({x:e.clientX,y:e.clientY,show:true});
  };

  // The MCQs at a moment: the ones already there (within a second), or new ones
  const mcqTime = (q: any) => Number(q.videoTimestamp ?? q.timestamp ?? 0);
  const mcqNear = (t: number) => savedMcqs.map(mcqTime).filter(p => Math.abs(p - t) <= 1).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
  const mcqsAt = (t: number) => savedMcqs.filter(q => Math.abs(mcqTime(q) - t) < 0.5);
  const openMcqForm = (t: number) => {
    setContextMenu({ x: 0, y: 0, show: false });
    if (isPlaying) safePause();
    // The form is page-size: full view (the player only) gives way to it
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setAnnotationTimestamp(mcqNear(t) ?? Math.max(0, Math.floor(t)));
    setShowAnnotationModal(true);
  };

  const mcqMarkers = savedMcqs.filter((m,i,arr)=>arr.findIndex(x=>Math.abs(x.timestamp-m.timestamp)<0.5)===i);
  const progress   = duration>0?(currentTime/duration)*100:0;

  // ── The polls at moments of the video (Create Poll; livePoll.tsx), at whole
  // seconds. Playing on past the moment pauses the video and opens the poll
  // window; the video plays on when it closes. The bar's Live poll button opens
  // the poll of the last moment passed. Students get nothing of it.
  const { pollsOn, byPosition: pollsBy, save: savePoll } = useSlidePolls(exTarget, mcqEnabled);
  const pollTimes = [...pollsBy.keys()].sort((a, b) => a - b);
  const pollNear = (t: number) => pollTimes.find(p => Math.abs(p - t) <= 1);
  const openPollEditor = (t: number) => {
    setContextMenu({ x: 0, y: 0, show: false });
    if (isPlaying) safePause();
    setPollEditAt(pollNear(t) ?? Math.max(0, Math.floor(t)));
  };
  const openPoll = (t: number) => {
    polledAt.current.add(t);
    const v = videoRef.current as HTMLVideoElement | null;
    resumeAfterPoll.current = !!v && !v.paused;
    if (resumeAfterPoll.current) safePause();
    setPollAt(t);
  };
  const closePoll = () => {
    setPollAt(null);
    if (resumeAfterPoll.current) safePlay();
    resumeAfterPoll.current = false;
  };
  const pollOnTime = (time: number, paused: boolean) => {
    const from = pollTimeRef.current;
    pollTimeRef.current = time;
    // Only playing forward counts, not a jump
    if (!mcqEnabled || pollAt !== null || pollEditAt !== null || paused || time < from || time - from > 3) return;
    const due = pollTimes.find(t => t > from - 0.05 && t <= time + 0.1 && !polledAt.current.has(t));
    if (due !== undefined) openPoll(due);
  };
  // The MCQs of the last moment passed (the first ones when none has)
  const liveMcqNow = () => {
    const times = savedMcqs.map(q => Math.round(Number(q.videoTimestamp ?? q.timestamp ?? 0))).sort((a, b) => a - b);
    const passed = times.filter(t => t <= currentTime + 0.5);
    if (isPlaying) safePause();
    setLiveMcqAt(passed.length ? passed[passed.length - 1] : times[0]);
  };
  const pollNow = () => {
    const passed = pollTimes.filter(t => t <= currentTime + 0.5);
    const t = passed.length ? passed[passed.length - 1] : pollTimes[0];
    if (t !== undefined) openPoll(t);
  };

  return (
    <div className="fixed inset-0 z-40 bg-black">
      {canExercise && <style>{TEACHER_TOOLS_CSS}</style>}
      <div ref={playerRef} className="w-full h-full relative" onMouseMove={showControlsTemporarily} onContextMenu={handleContextMenu}>

        {/* Video element */}
        {!videoError ? (
          <>
            <video ref={videoRef} src={activeVideoUrl} className="w-full h-full object-contain"
              onTimeUpdate={e=>{ const v = e.currentTarget; setCurrentTime(v.currentTime); pollOnTime(v.currentTime, v.paused); }}
              onLoadedMetadata={()=>{ if(videoRef.current){ setDuration(videoRef.current.duration); setVideoError(""); } }}
              onWaiting={()=>setBuffering(true)} onCanPlay={()=>setBuffering(false)}
              // Also when a media key or a headset plays or pauses it
              onPlaying={()=>setIsPlaying(true)} onPause={()=>setIsPlaying(false)}
              onEnded={()=>setIsPlaying(false)}
              onError={()=>setVideoError("Failed to load video.")}
              preload="metadata"/>
            {buffering && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-10">
                <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white"/>
              </div>
            )}
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="text-center">
              <div className="text-red-400 text-5xl mb-4">⚠️</div>
              <p className="text-white font-semibold mb-1">Could not load video</p>
              <p className="text-white/50 text-sm mb-5">{videoError}</p>
              {onClose && <button data-modal-dismiss onClick={onClose} className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-sm rounded-xl transition-colors">Close</button>}
            </div>
          </div>
        )}

        {/* Right-click context menu */}
        {contextMenu.show && (
          <div className="fixed z-50 bg-gray-900/95 backdrop-blur-sm border border-gray-700 rounded-lg shadow-xl py-1 w-56"
            style={{left:contextMenu.x,top:contextMenu.y}}>
            <div className="px-3 py-2 text-xs text-gray-400 border-b border-gray-700">
              At <span className="font-mono text-yellow-400">{formatTime(menuTimestamp)}</span>
            </div>
            {mcqEnabled && (
              <button onClick={() => openPollEditor(menuTimestamp)}
                className="w-full px-3 py-2.5 text-left text-sm text-white hover:bg-gray-800 flex items-center gap-2 transition-colors">
                <BarChart3 className="w-4 h-4 text-orange-400"/>
                <span>{pollNear(menuTimestamp) !== undefined ? `Edit Poll (${pollsOn(pollNear(menuTimestamp)!).length})` : "Create Poll"}</span>
              </button>
            )}
            {mcqEnabled && (
              <button onClick={() => openMcqForm(menuTimestamp)}
                className="w-full px-3 py-2.5 text-left text-sm text-white hover:bg-gray-800 flex items-center gap-2 transition-colors">
                <HelpCircle className="w-4 h-4 text-violet-400"/>
                <span>{mcqNear(menuTimestamp) !== undefined ? `Edit MCQ (${mcqsAt(mcqNear(menuTimestamp)!).length})` : "Create MCQ"}</span>
              </button>
            )}
            {canExercise && (
              <button onClick={() => openExerciseEditor(menuTimestamp)}
                className="w-full px-3 py-2.5 text-left text-sm text-white hover:bg-gray-800 flex items-center gap-2 transition-colors">
                <Code2 className="w-4 h-4 text-blue-400"/>
                <span>{exerciseNear(menuTimestamp) ? `Manage Exercise (${exerciseNear(menuTimestamp)!.questions.length})` : "Create Exercise"}</span>
              </button>
            )}
            {!mcqEnabled && !canExercise && (
              <div className="px-3 py-2.5 text-xs text-gray-400">MCQ and Exercise are off for videos in Course Setup.</div>
            )}
          </div>
        )}

        {/* Blinking badge while playback is at an exercise — opens it */}
        {atExercise && (
          <CornerBadges
            top={72}
            word="Video"
            mcqCount={0}
            exerciseCount={atExercise.questions.length}
            onMcq={() => {}}
            onExercise={() => openExerciseEditor(atExercise.position)}
            exerciseTitle={`Manage the exercise at ${clock(atExercise.position)}`}
          />
        )}

        {/* Controls overlay */}
        {(showControls || handsOpen) && !videoError && (
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent z-20">

            {/* Top bar */}
            <div className="absolute top-0 left-0 right-0 p-4 flex items-center justify-between">
              {/* <div className="flex items-center gap-3">
                <div className="text-white text-sm font-medium truncate max-w-xs" title={fileName}>{fileName||"Video"}</div>
                <div className="text-white/60 text-xs bg-black/40 px-2 py-1 rounded">Right-click to add MCQ</div>
              </div> */}
              {/* Over the middle's play area: it covers the whole picture while the video is paused */}
              <div className="relative z-40 flex items-center gap-1.5">
                {mcqEnabled && pollTimes.length>0 && (
                  <button onClick={pollNow}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-white text-gray-900 hover:bg-gray-100 transition-colors"
                    title="Show the poll of the last moment passed with its QR code">
                    <BarChart3 className="w-4 h-4 text-orange-600"/>Live poll
                  </button>
                )}
                {mcqEnabled && savedMcqs.length>0 && (
                  <button onClick={liveMcqNow}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-white text-gray-900 hover:bg-gray-100 transition-colors"
                    title="Your students' answers to the MCQs of the last moment passed, live, and the report">
                    <HelpCircle className="w-4 h-4 text-violet-600"/>Live MCQ
                  </button>
                )}
                {mcqEnabled && savedMcqs.length>0 && (
                  <button onClick={()=>setShowMcqList(!showMcqList)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${showMcqList?"bg-yellow-500 text-black":"text-white hover:bg-white/20"}`}>
                    <HelpCircle className="w-4 h-4"/>MCQs ({savedMcqs.length})
                  </button>
                )}
                {mcqEnabled && (
                  <button
                    onClick={() => openMcqForm(currentTime)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-white hover:bg-white/20 transition-colors"
                    title="Add MCQ at current timestamp"
                  >
                    <HelpCircle className="w-4 h-4 text-violet-400"/>+ Add MCQ
                  </button>
                )}
                {canExercise && (
                  <button
                    onClick={() => openExerciseEditor(currentTime)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-white hover:bg-white/20 transition-colors"
                    title={atExercise ? "Manage the exercise at this moment" : "Add a coding exercise at the current time"}
                  >
                    <Code2 className="w-4 h-4 text-blue-400"/>{atExercise ? "Manage Exercise" : "+ Add Exercise"}
                  </button>
                )}
                <StrictSwitch strict={strict} kind="video"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm text-white hover:bg-white/20 transition-colors cursor-pointer"/>
                {helpKind && courseId && (
                  <RaisedHands courseId={courseId} kind={helpKind} fileId={fileId} onOpen={setHandsOpen}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-white hover:bg-white/20 transition-colors"/>
                )}
                {notesEnabled && (
                  <button onClick={()=>{ setNotesOpen(!notesOpen); setAiOpen(false); }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${notesOpen?"bg-blue-600 text-white":"text-white hover:bg-white/20"}`}>
                    <FileText className="w-4 h-4"/>Notes
                  </button>
                )}
                {/* One AI button covering both switches — either one on is
                    enough to make the assistant reachable. */}
                {showAIButton && (
                  <button onClick={()=>{ setAiOpen(!aiOpen); setNotesOpen(false); }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${aiOpen?"bg-purple-600 text-white":"text-white hover:bg-white/20"}`}>
                    <Sparkles className="w-4 h-4"/>AI
                  </button>
                )}
                {onClose && (
                  <button data-modal-close onClick={()=>{ safePause(); onClose(); }} className="ml-2 text-white/70 hover:text-white hover:bg-white/20 p-2 rounded-lg transition-colors">
                    <X className="w-5 h-5"/>
                  </button>
                )}
              </div>
            </div>

            {/* Center play */}
            {!isPlaying && (
              <div className="absolute inset-0 flex items-center justify-center z-30" onClick={handlePlayPause}>
                <button className="bg-black/50 hover:bg-black/70 text-white rounded-full p-6 transition-all hover:scale-110">
                  <Play className="w-16 h-16 ml-2"/>
                </button>
              </div>
            )}

            {/* Bottom controls */}
            <div className="absolute bottom-0 left-0 right-0 p-4 space-y-2 z-30">
              {/* Progress bar */}
              <div className="relative group">
                <div className="h-2 bg-gray-600 rounded-full cursor-pointer relative overflow-visible">
                  {canExercise && exerciseList.map(ex=>{
                    const pct=duration>0?(ex.position/duration)*100:0;
                    return (
                      <div key={ex._id} style={{left:`${pct}%`}} title={`Exercise at ${clock(ex.position)} · ${ex.questions.length} question${ex.questions.length===1?"":"s"}`}
                        onClick={()=>handleSeek(ex.position)}
                        className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-blue-500 rounded-sm cursor-pointer border-2 border-blue-200 shadow z-10 -translate-x-1/2 hover:scale-125 transition-transform"/>
                    );
                  })}
                  {mcqEnabled && mcqMarkers.map((m,i)=>{
                    const pct=duration>0?(m.timestamp/duration)*100:0;
                    return (
                      <div key={i} style={{left:`${pct}%`}} title={`MCQ at ${formatTime(m.timestamp)}`}
                        onClick={()=>handleSeek(m.timestamp)}
                        className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-yellow-400 rounded-full cursor-pointer border-2 border-yellow-200 shadow z-10 -translate-x-1/2 hover:scale-125 transition-transform"/>
                    );
                  })}
                  <div className="h-full bg-red-600 rounded-full relative transition-all duration-100" style={{width:`${progress}%`}}>
                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-4 h-4 bg-red-600 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"/>
                  </div>
                </div>
                <input type="range" min={0} max={duration||100} value={currentTime}
                  onChange={e=>handleSeek(parseFloat(e.target.value))}
                  className="absolute inset-0 w-full h-4 opacity-0 cursor-pointer"/>
                <div className="flex justify-between text-white text-xs mt-1">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>

              {/* Buttons row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button onClick={handlePlayPause} className="text-white bg-black/50 hover:bg-black/70 p-3 rounded-full transition-colors">
                    {isPlaying ? <Pause className="w-6 h-6"/> : <Play className="w-6 h-6 ml-0.5"/>}
                  </button>
                  <div className="flex items-center gap-2">
                    <button onClick={handleToggleMute} className="text-white hover:bg-white/20 p-2 rounded transition-colors">
                      {isMuted||volume===0 ? <VolumeX className="w-5 h-5"/> : <Volume2 className="w-5 h-5"/>}
                    </button>
                    <input type="range" min={0} max={1} step={0.1} value={isMuted?0:volume}
                      onChange={e=>handleVolumeChange(parseFloat(e.target.value))}
                      className="w-24 accent-white"/>
                  </div>
                  <div className="text-white text-sm font-mono bg-black/50 px-2 py-1 rounded">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {/* Quality selector */}
                  {availableResolutions.length > 0 && (
                    <div className="relative" ref={qualityMenuRef}>
                      {/* Toggle button */}
                      <button
                        onClick={() => setShowQualityMenu(p => !p)}
                        className="flex items-center gap-1.5 bg-black/80 text-white border border-gray-600 rounded px-3 py-1 text-sm cursor-pointer hover:border-gray-400 transition-colors">
                        <SlidersHorizontal className="w-3.5 h-3.5"/>
                        <span>
                          {selectedQuality === "auto"
                            ? `Auto · ${getQualityLabel(getNetworkQualityName(availableResolutions))}`
                            : getQualityLabel(selectedQuality)}
                        </span>
                      </button>

                      {/* Dropdown — no backdrop needed; outside clicks handled via mousedown+ref */}
                      {showQualityMenu && (
                        <div className="absolute bottom-full mb-2 right-0 bg-gray-900 border border-gray-700 rounded-lg shadow-xl overflow-hidden min-w-[130px]" style={{ zIndex: 9999 }}>
                          <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-700">
                            Quality
                          </div>

                          {/* Auto */}
                          <button
                            onClick={() => handleQualityChange("auto")}
                            className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between gap-2 ${selectedQuality === "auto" ? "bg-blue-600 text-white" : "text-gray-200 hover:bg-gray-800"}`}>
                            <span>Auto</span>
                            <span className="text-[10px] opacity-60">{getQualityLabel(getNetworkQualityName(availableResolutions))}</span>
                            {selectedQuality === "auto" && <span className="w-1.5 h-1.5 rounded-full bg-white flex-shrink-0"/>}
                          </button>

                          {/* One row per resolution name from backend */}
                          {availableResolutions.map((res) => (
                            <button key={res}
                              onClick={() => handleQualityChange(res)}
                              className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between gap-2 ${selectedQuality === res ? "bg-blue-600 text-white" : "text-gray-200 hover:bg-gray-800"}`}>
                              <span>{getQualityLabel(res)}</span>
                              {selectedQuality === res && <span className="w-1.5 h-1.5 rounded-full bg-white flex-shrink-0"/>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <select value={playbackRate}
                    onChange={e=>{ const r=parseFloat(e.target.value); setPlaybackRate(r); if(videoRef.current) videoRef.current.playbackRate=r; }}
                    className="bg-black/80 text-white border border-gray-600 rounded px-3 py-1 text-sm cursor-pointer">
                    {[0.25,0.5,0.75,1,1.25,1.5,2].map(r=><option key={r} value={r}>{r===1?"Normal":`${r}x`}</option>)}
                  </select>
                  <button onClick={handleFullscreen} className="text-white hover:bg-white/20 p-2 rounded transition-colors">
                    {isFullscreen ? <Minimize className="w-5 h-5"/> : <Maximize className="w-5 h-5"/>}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Notes panel */}
        {notesOpen && notesEnabled && (
          <div className="absolute top-20 left-4 w-80 max-w-[calc(100vw-2rem)] h-[calc(100dvh-160px)] bg-gray-900/95 backdrop-blur-sm border border-gray-700 rounded-lg z-40 flex flex-col">
            <div className="p-4 border-b border-gray-700 flex items-center justify-between">
              <h3 className="text-white font-semibold">Notes</h3>
              <button onClick={()=>setNotesOpen(false)} className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/10"><X className="w-5 h-5"/></button>
            </div>
            <div className="flex-1 p-4">
              <textarea className="w-full h-full bg-gray-800 text-white rounded p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Add your notes here…"/>
            </div>
          </div>
        )}

        {/* AI panel */}
        {aiOpen && showAIButton && (
          <div className="absolute top-20 left-4 w-80 max-w-[calc(100vw-2rem)] h-[calc(100dvh-160px)] bg-gray-900/95 backdrop-blur-sm border border-gray-700 rounded-lg z-40 flex flex-col">
            <div className="p-4 border-b border-gray-700 flex items-center justify-between">
              <h3 className="text-white font-semibold">AI Assistant</h3>
              <button onClick={()=>setAiOpen(false)} className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/10"><X className="w-5 h-5"/></button>
            </div>
            <div className="flex-1 p-4 flex items-center justify-center">
              <p className="text-gray-400 text-sm">AI features coming soon…</p>
            </div>
          </div>
        )}

        {/* Saved MCQ list */}
        {showMcqList && savedMcqs.length>0 && (
          <div className="absolute top-20 right-4 w-80 max-w-[calc(100vw-2rem)] h-[calc(100dvh-160px)] bg-gray-900/95 backdrop-blur-sm border border-gray-700 rounded-lg z-40 flex flex-col">
            <div className="p-4 border-b border-gray-700 flex items-center justify-between">
              <h3 className="text-white font-semibold">MCQ Questions ({savedMcqs.length})</h3>
              <button onClick={()=>setShowMcqList(false)} className="text-gray-400 hover:text-white p-1 rounded hover:bg-white/10"><X className="w-5 h-5"/></button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              {savedMcqs.map((mcq,i)=>{
                const side = answerSide(mcq.mcqQuestion || mcq);
                return (
                <div key={mcq.id+i} onClick={()=>handleSeek(mcq.timestamp ?? mcq.videoTimestamp ?? 0)}
                  className="p-3 rounded-lg hover:bg-gray-800 cursor-pointer transition-colors border border-gray-700">
                  <span className="text-xs text-yellow-400 font-mono">{formatTime(mcq.timestamp)}</span>
                  <span className="text-xs text-gray-300"> · {MCQ_TYPES[side.type].label}</span>
                  <p className="text-sm text-white font-medium my-1 line-clamp-2">{String(mcq.questionText||mcq.questionTitle||mcq.mcqQuestion?.questionTitle||"").replace(/<[^>]*>/g,"").trim()||"Untitled"}</p>
                  <div className="space-y-1">
                    {side.options.map((opt,oi)=>(
                      <div key={oi} className={`text-xs px-2 py-1 rounded ${opt.correct?"bg-emerald-600/20 text-emerald-400":"text-gray-400"}`}>
                        {String.fromCharCode(65+oi)}. {opt.text||(opt.image?"[image]":"(empty)")}
                      </div>
                    ))}
                    {!side.options.length && rightAnswer(side) && (
                      <div className="text-xs px-2 py-1 rounded bg-emerald-600/20 text-emerald-400 line-clamp-3">{rightAnswer(side)}</div>
                    )}
                  </div>
                  <div className="mt-1.5 text-[10px] text-gray-500">Click to seek</div>
                </div>
              );})}
            </div>
          </div>
        )}

        {/* Hint */}
        {!isPlaying && savedMcqs.length===0 && exerciseList.length===0 && showControls && (mcqEnabled || canExercise) && (
          <div className="absolute bottom-32 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
            <div className="bg-black/60 text-white text-xs px-4 py-2 rounded-full border border-white/20 backdrop-blur-sm flex items-center gap-2">
              <HelpCircle className="w-3.5 h-3.5 text-violet-400"/>
              {toolsHint}
            </div>
          </div>
        )}
      </div>

      {showAnnotationModal && (
        <FileMCQAnnotationForm
          positionValue={Math.round(annotationTimestamp)}
          positionLabel={`${Math.floor(annotationTimestamp/60)}:${String(Math.floor(annotationTimestamp%60)).padStart(2,"0")}`}
          positionField="videoTimestamp"
          entityType={entityType}
          entityId={entityId}
          tabType={tabType}
          subcategory={subcategory}
          folderPath={folderPath}
          fileId={fileId}
          apiBaseUrl={apiBaseUrl}
          initialQuestions={mcqsAt(annotationTimestamp)}
          onQuestionsChanged={updatedQs => setSavedMcqs(prev => [...prev.filter(q => Math.abs(mcqTime(q) - annotationTimestamp) >= 0.5), ...updatedQs])}
          onClose={() => { setShowAnnotationModal(false); reloadSavedMcqs(); }}
        />
      )}

      {/* Add / Manage the exercise at a moment of the video */}
      {exerciseEditAt !== null && !reportOpen && (
        <ManageSlideExercise
          target={exTarget}
          position={exerciseEditAt}
          word="Video"
          existing={exercisesBy.get(exerciseEditAt)}
          configuredLanguages={configuredLanguages}
          hierarchy={hierarchy}
          onChanged={reloadExercises}
          onReport={() => setReportOpen(true)}
          onClose={() => { setExerciseEditAt(null); reloadExercises(); }}
        />
      )}

      {pollEditAt !== null && (
        <FileMCQAnnotationForm
          positionValue={pollEditAt}
          positionLabel={clock(pollEditAt)}
          positionField="videoTimestamp"
          entityType={entityType}
          entityId={entityId}
          tabType={tabType}
          subcategory={subcategory}
          folderPath={folderPath}
          fileId={fileId}
          apiBaseUrl={apiBaseUrl}
          initialQuestions={pollsOn(pollEditAt)}
          onQuestionsChanged={() => {}}
          savePoll={questions => savePoll(pollEditAt, questions)}
          onClose={() => setPollEditAt(null)}
        />
      )}
      {reportOpen && (
        <FileReport target={exTarget} trail={hierarchy} mcqEnabled={mcqEnabled} exerciseEnabled={canExercise}
          onGo={t => { setLiveMcqAt(null); setExerciseEditAt(null); if (videoRef.current) (videoRef.current as HTMLVideoElement).currentTime = t; }}
          onClose={() => setReportOpen(false)} />
      )}

      {liveMcqAt !== null && !reportOpen && !showAnnotationModal && (
        <LiveMcq target={exTarget} place={liveMcqAt} label={`At ${clock(liveMcqAt)}`} inClass={false}
          onEdit={() => { setAnnotationTimestamp(liveMcqAt); setShowAnnotationModal(true); }}
          onReport={() => setReportOpen(true)} onClose={() => setLiveMcqAt(null)} />
      )}

      {/* The live poll at a moment */}
      {pollAt !== null && (
        <LivePollWindow
          fileId={fileId}
          label={`At ${clock(pollAt)}`}
          questions={pollQuestionsOf(pollsOn(pollAt), fileId, pollAt)}
          onClose={closePoll}
        />
      )}
    </div>
  );
}