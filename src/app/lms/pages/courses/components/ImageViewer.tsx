import React, { useState, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Eye, Minimize2, RotateCw } from "lucide-react";
import ViewerBar, { BarButton } from "../coursesdetailedview/components/ViewerBar";
import { TeacherModeBadge } from "../coursesdetailedview/components/TeacherSlideTools";

interface ImageViewerProps {
  isOpen: boolean;
  imageUrl: string;
  title: string;
  fileId: string;
  entityType?: string;
  entityId?: string;
  tabType?: string;
  subcategory?: string;
  folderPath?: string[];
  onClose: () => void;
  apiBaseUrl?: string;
  isTeacher?: boolean;
  allImages?: Array<{
    id: string;
    title: string;
    fileUrl: string;
  }>;
  currentImageIndex?: number;
  onImageChange?: (index: number) => void;
  /** Where the image is: Course › Module › Topic › … */
  trail?: string[];
  /** Raise hand, or the trainer's list of raised hands, while Private help is on (privateHelp.tsx) */
  privateHelp?: React.ReactNode;
}

const ImageViewer: React.FC<ImageViewerProps> = ({
  isOpen,
  imageUrl,
  title,
  fileId,
  onClose,
  allImages = [],
  currentImageIndex = 0,
  onImageChange,
  isTeacher = true,
  trail,
  privateHelp,
}) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setZoom(1); setRotation(0); setIsFullscreen(false);
      setIsLoading(true); setError(null); setPosition({ x: 0, y: 0 });
    }
  }, [isOpen]);

  useEffect(() => {
    setIsLoading(true); setError(null); setZoom(1); setRotation(0); setPosition({ x: 0, y: 0 });
  }, [imageUrl]);

  useEffect(() => {
    const fn = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", fn);
    return () => document.removeEventListener("fullscreenchange", fn);
  }, []);

  const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 3));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.5));
  const handleRotate = () => setRotation(prev => (prev + 90) % 360);
  const handleReset = () => { setZoom(1); setRotation(0); setPosition({ x: 0, y: 0 }); };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom > 1) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
    }
  };
  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && zoom > 1) {
      setPosition({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    }
  };
  const handleMouseUp = () => setIsDragging(false);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!isFullscreen) containerRef.current.requestFullscreen?.();
    else document.exitFullscreen?.();
  };

  const hasMultipleImages = allImages.length > 1;
  const canGoPrevious = hasMultipleImages && currentImageIndex > 0;
  const canGoNext = hasMultipleImages && currentImageIndex < allImages.length - 1;

  const handlePrevious = () => {
    if (canGoPrevious && onImageChange) { handleReset(); onImageChange(currentImageIndex - 1); }
  };
  const handleNext = () => {
    if (canGoNext && onImageChange) { handleReset(); onImageChange(currentImageIndex + 1); }
  };

  if (!isOpen) return null;

  return (
    <div
      ref={containerRef}
      style={{
        position: "fixed", inset: 0,
        zIndex: 1000,
        background: "#0a0a14",
        display: "flex", flexDirection: "column",
        fontFamily: "'Poppins','Google Sans','Segoe UI',system-ui,sans-serif",
      }}
    >
      {/* The same bar as over a PPT, PDF or Word file */}
      {!isFullscreen && (
        <ViewerBar
          trail={trail}
          title={title}
          zoom={{ value: zoom, min: 0.5, max: 3, onIn: handleZoomIn, onOut: handleZoomOut }}
          fullView={{ on: isFullscreen, onToggle: toggleFullscreen }}
          onClose={onClose}
          actions={
            <>
              {isTeacher && <TeacherModeBadge />}
              <BarButton icon={<RotateCw size={14} />} label="Rotate" onClick={handleRotate} iconOnly />
              <BarButton icon={<Eye size={14} />} label="Reset view" onClick={handleReset} iconOnly />
              {privateHelp}
            </>
          }
        />
      )}

      {/* ── IMAGE CONTENT ────────────────────────────────────────────────────── */}
      <div
        style={{
          flex: 1, position: "relative", overflow: "hidden",
          display: "flex", alignItems: "center", justifyContent: "center",
          background: "#0a0a14",
          cursor: zoom > 1 ? "grab" : "default",
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {isLoading && (
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
            <div style={{ width: 48, height: 48, borderRadius: "50%", border: "3px solid rgba(255,255,255,0.15)", borderTopColor: "rgba(255,255,255,0.8)", animation: "ivSpin 0.8s linear infinite" }} />
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", margin: 0 }}>Loading image…</p>
          </div>
        )}

        {error && (
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
            <div style={{ width: 56, height: 56, borderRadius: "50%", background: "rgba(239,68,68,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="1.5">
                <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", margin: 0 }}>{error}</p>
          </div>
        )}

        <img
          ref={imageRef}
          src={imageUrl}
          alt={title}
          style={{
            transform: `translate(${position.x}px, ${position.y}px) scale(${zoom}) rotate(${rotation}deg)`,
            cursor: zoom > 1 ? (isDragging ? "grabbing" : "grab") : "default",
            maxWidth: "100%", maxHeight: "100%", objectFit: "contain",
            opacity: isLoading ? 0 : 1,
            transition: isDragging ? "none" : "transform 0.2s ease-out",
            userSelect: "none",
            width: "100%", height: "100%",
          }}
          onLoad={() => { setIsLoading(false); setError(null); }}
          onError={() => { setIsLoading(false); setError("Failed to load image. The file may be corrupted or unsupported."); }}
          draggable={false}
        />
      </div>

      {/* ── NAVIGATION ARROWS ─────────────────────────────────────────────────── */}
      {hasMultipleImages && (
        <>
          {canGoPrevious && (
            <button
              onClick={handlePrevious}
              style={{
                position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)",
                padding: 12, borderRadius: "50%", border: "none", cursor: "pointer",
                background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)",
                color: "white", opacity: 0.7, transition: "all 0.2s", display: "flex",
                zIndex: 20,
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = "1"; (e.currentTarget as HTMLElement).style.background = "rgba(242,119,87,0.8)"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = "0.7"; (e.currentTarget as HTMLElement).style.background = "rgba(0,0,0,0.6)"; }}
            >
              <ChevronLeft size={24} />
            </button>
          )}
          {canGoNext && (
            <button
              onClick={handleNext}
              style={{
                position: "absolute", right: 16, top: "50%", transform: "translateY(-50%)",
                padding: 12, borderRadius: "50%", border: "none", cursor: "pointer",
                background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)",
                color: "white", opacity: 0.7, transition: "all 0.2s", display: "flex",
                zIndex: 20,
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = "1"; (e.currentTarget as HTMLElement).style.background = "rgba(242,119,87,0.8)"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = "0.7"; (e.currentTarget as HTMLElement).style.background = "rgba(0,0,0,0.6)"; }}
            >
              <ChevronRight size={24} />
            </button>
          )}

          {/* Counter */}
          <div
            style={{
              position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)",
              padding: "6px 14px", borderRadius: 99, zIndex: 20,
              background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)",
              color: "white", fontSize: 11, fontWeight: 600,
            }}
          >
            {currentImageIndex + 1} / {allImages.length}
          </div>
        </>
      )}

      {/* Fullscreen exit hint */}
      {isFullscreen && (
        <button
          onClick={() => document.exitFullscreen?.()}
          style={{
            position: "fixed", top: 16, right: 16, zIndex: 2100,
            display: "flex", alignItems: "center", gap: 6,
            padding: "8px 16px", backgroundColor: "rgba(0,0,0,0.75)", color: "white",
            border: "1px solid rgba(255,255,255,0.15)", borderRadius: 8,
            cursor: "pointer", fontSize: 13, fontWeight: 600, backdropFilter: "blur(8px)",
          }}
        >
          <Minimize2 size={14} /> Exit Fullscreen
        </button>
      )}

      <style>{`
        @keyframes ivSpin { to { transform: rotate(360deg); } }
        @keyframes pulse { 
          0%, 100% { opacity: 0.6; transform: scale(0.95); } 
          50% { opacity: 1; transform: scale(1.2); } 
        }
      `}</style>
    </div>
  );
};

export default ImageViewer;