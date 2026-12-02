"use client";
import { getToken } from "@/lib/session";
import { useAttemptSession } from "./useAttemptSession";

import { useState, useEffect, useCallback, useRef } from "react"
import { useExamLiveEmitter } from "../useExamLiveEmitter"
import ScreenShareGuard from "./ScreenShareGuard"
import TestMessageBell from "./TestMessageBell"
import {
    Play, RotateCcw, CheckCircle, X, AlertTriangle,
    XCircle, ArrowLeft, Plus, History, ChevronLeft,
    ChevronRight, HelpCircle, Database, Table, Loader2,
    ChevronRight as ChevronRightIcon, Sidebar, SidebarClose,
    Maximize2, Minimize2, SplitSquareHorizontal, SplitSquareVertical,
    Target, Clock, 
    User, Users, Shield, ShieldCheck, Key, Lock,
    Award as AwardIcon,
   Target as TargetIcon,
    PanelLeft, PanelRight
} from "lucide-react"
import dynamic from 'next/dynamic'
import axios from 'axios'
import 'react-toastify/dist/ReactToastify.css'
import { toast, ToastContainer } from 'react-toastify'
import { useAssessmentSecurity, normalizeSecurityConfig, AssessmentSecurityConfig } from './useAssessmentSecurity'
import { useFaceProctor } from './useFaceProctor'
import { useScreenRecording } from './useScreenRecording'
import FaceVerificationGate from './FaceVerificationGate'
import LiveCameraPreview from './LiveCameraPreview'
import ConnectionStatusBanner from "./ConnectionStatusBanner";
import { API_ORIGIN } from '@/lib/apiBase'
// Queries run on real MySQL / PostgreSQL / MongoDB (a fresh database per run).
import {
    engineForExercise, editorLanguageOf, fileExtensionOf, fileLanguageOf,
    schemaProbe, emptySchema, placeholderOf, runDbScript, summarizeRun, ENGINE_LABEL, hasContent,
    rememberRun, earlierRuns
} from '../dbCompiler'
import type { DbEngine, DbRunContext, DbRunResponse, DbSchema } from '../dbCompiler'
import { DbResultsView, DbSchemaPanel } from '../DbResultsView'

// Types
interface QueryHistoryItem {
    id: string
    query: string
    result: string
    timestamp: Date
    success: boolean
    executionTime: number
    rowCount?: number
    affectedRows?: number
}

interface QueryTab {
    id: string
    name: string
    query: string
    isDirty: boolean
}

interface ToastNotification {
    id: string
    type: 'success' | 'error' | 'warning' | 'info'
    title: string
    message: string
    duration: number
}

interface QuestionType {
    _id: string
    id: string
    title: string
    description: any
    difficulty?: 'easy' | 'medium' | 'hard'
    points?: number
    score?: number
    expectedResult?: string
    hint?: string
    hints?: any[]
    solution?: string
    sampleQuery?: string
    sampleResult?: any
    questionType?: string
    isDatabase?: boolean
    // Code Setup — Starter Code shown to students when an attempt begins.
    starterCode?: string
    // 'mysql' | 'postgresql' | 'mongodb' (else the exercise's language)
    databaseType?: string
    // Runs before the student's script on every run (else an empty database)
    setupScript?: string
}
interface DBQueryEditorProps {
    exercise?: any
    defaultQuestions?: any[]
    theme?: "light" | "dark" | "auto"
    courseId?: string
    nodeId?: string
    nodeName?: string
    nodeType?: string
    subcategory?: string
    category?: string
    studentId?: string
    onBack?: () => void
    onCloseExercise?: () => void
    onResetExercise?: () => void
    initialQuestionIndex?: number
    /** When true: suppresses internal assessment-mode security modal and browser fullscreen */
    embedded?: boolean
    /** When true: skip the security-agreement modal and auto-start (instructions
     * page already showed the rules). Enforcement still runs. */
    skipSecurityModal?: boolean
    /** Section mode: called when Next is pressed on the LAST question (Combined → next part). */
    onCrossNext?: () => void
    /** Section mode: called when Prev is pressed on the FIRST question (Combined → back to MCQ). */
    onCrossPrev?: () => void
}

// Monaco Editor Configuration
const MonacoEditor = dynamic(
    () => import('@monaco-editor/react'),
    {
        ssr: false,
        loading: () => (
            <div className="w-full h-full flex items-center justify-center">
                <div className="text-center">
                    <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                    <p className="text-xs text-gray-600 dark:text-gray-400">Loading Editor...</p>
                </div>
            </div>
        )
    }
)

// Submitted query files: queryN.sql (MySQL / PostgreSQL, language 'sql') or
// queryN.js (MongoDB, language 'mongodb').
const isQueryFile = (f: any) =>
    f?.language === 'sql' || f?.language === 'mongodb' || /\.(sql|js)$/i.test(String(f?.filename || ''))
const queryTabName = (filename: string) => String(filename || '').replace(/\.(sql|js)$/i, '')

const schemaTableCount = (schema: DbSchema | null | undefined) =>
    (schema?.databases ?? []).reduce((sum, db) => sum + (db.tables?.length ?? 0), 0)

// Schema navigator: the databases and tables the last run ended with. Every
// run starts from a fresh database, so there is nothing to create or refresh.
const SchemaNavigator = ({
    schema,
    engine,
    onPickTable,
    isVisible = true,
    onToggleVisibility,
    theme = "light"
}: {
    schema: DbSchema | null
    engine: DbEngine
    onPickTable: (table: string, database: string) => void
    isVisible?: boolean
    onToggleVisibility?: () => void
    theme?: string
}) => {
    if (!isVisible) {
        return (
            <div className={`h-full flex flex-col items-center justify-start border-r max-lg:flex-row max-lg:gap-2 max-lg:border-r-0 ${theme === 'dark' ? 'border-gray-700 bg-gray-900' : 'border-gray-300 bg-white'}`}>
                <button
                    onClick={onToggleVisibility}
                    className={`p-3 m-2 rounded hover:scale-110 transition-all max-lg:p-2 max-lg:my-0.5 ${theme === 'dark' ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-600'}`}
                    title="Show Navigator"
                >
                    <Sidebar className="w-5 h-5" />
                </button>
                <div className="mt-4 transform -rotate-90 whitespace-nowrap text-xs font-medium max-lg:mt-0 max-lg:rotate-0">
                    Database Nav
                </div>
            </div>
        )
    }

    return (
        <div className={`h-full flex flex-col border-r ${theme === 'dark' ? 'border-gray-700 bg-gray-900' : 'border-gray-300 bg-white'}`}>
            <div className={`p-3 border-b ${theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-gray-50'}`}>
                <div className="flex items-center justify-between">
                    <h3 className={`text-sm font-semibold ${theme === 'dark' ? 'text-gray-300' : 'text-gray-900'}`}>
                        Database Navigator
                    </h3>
                    <button
                        onClick={onToggleVisibility}
                        className={`p-1.5 rounded hover:scale-110 transition-all max-lg:p-2 ${theme === 'dark'
                            ? 'hover:bg-gray-700 text-gray-400'
                            : 'hover:bg-gray-200 text-gray-600'
                            }`}
                        title="Hide Navigator"
                    >
                        <SidebarClose className="w-4 h-4" />
                    </button>
                </div>
                <p className={`mt-1 text-xs ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
                    {ENGINE_LABEL[engine]} · a fresh database on every run
                </p>
            </div>

            <div className="flex-1 overflow-y-auto">
                <DbSchemaPanel schema={schema} engine={engine} onPickTable={onPickTable} />
            </div>

            <div className={`p-2 border-t ${theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-gray-50'}`}>
                <div className="flex items-center justify-between text-xs">
                    <span className={theme === 'dark' ? 'text-gray-400' : 'text-gray-600'}>
                        {schema?.databases?.length ?? 0} databases
                    </span>
                    <span className={theme === 'dark' ? 'text-gray-400' : 'text-gray-600'}>
                        {schemaTableCount(schema)} {engine === 'mongodb' ? 'collections' : 'tables'}
                    </span>
                </div>
            </div>
        </div>
    )
}

const QueryTabManager = ({
    tabs,
    activeTab,
    onTabClick,
    onNewTab,
    onCloseTab,
    onRenameTab,
    theme = "light"
}: {
    tabs: QueryTab[]
    activeTab: string
    onTabClick: (tabId: string) => void
    onNewTab: () => void
    onCloseTab: (tabId: string) => void
    onRenameTab: (tabId: string, name: string) => void
    theme?: "light" | "dark"
}) => {
    const [renamingTab, setRenamingTab] = useState<string | null>(null)
    const [renameValue, setRenameValue] = useState('')

    const handleRename = (tabId: string, currentName: string) => {
        setRenamingTab(tabId)
        setRenameValue(currentName)
    }

    const saveRename = (tabId: string) => {
        if (renameValue.trim()) {
            onRenameTab(tabId, renameValue.trim())
        }
        setRenamingTab(null)
    }

    return (
        <div className={`flex items-center border-b ${theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-300 bg-gray-100'}`}>
            <div className="flex items-center flex-1 overflow-x-auto">
                {tabs.map(tab => (
                    <div
                        key={tab.id}
                        className={`flex items-center border-r transition-all ${theme === 'dark' ? 'border-gray-700' : 'border-gray-300'} ${activeTab === tab.id
                            ? theme === 'dark'
                                ? 'bg-gray-900 text-white'
                                : 'bg-white text-gray-900'
                            : theme === 'dark'
                                ? 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                    >
                        <button
                            onClick={() => onTabClick(tab.id)}
                            className="flex items-center gap-1.5 px-3 py-2 text-sm min-w-[120px] max-w-[200px] max-sm:min-w-[96px] max-sm:max-w-[160px] hover:scale-[1.02] transition-all"
                        >
                            {tab.isDirty && <div className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"></div>}
                            {renamingTab === tab.id ? (
                                <input
                                    type="text"
                                    value={renameValue}
                                    onChange={(e) => setRenameValue(e.target.value)}
                                    onBlur={() => saveRename(tab.id)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') saveRename(tab.id)
                                        if (e.key === 'Escape') setRenamingTab(null)
                                    }}
                                    className={`bg-transparent border-none outline-none w-full ${theme === 'dark' ? 'text-white' : 'text-gray-900'
                                        }`}
                                    autoFocus
                                />
                            ) : (
                                <span
                                    className="truncate"
                                    onDoubleClick={() => handleRename(tab.id, tab.name)}
                                >
                                    {tab.name}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => onCloseTab(tab.id)}
                            className={`p-1 rounded mr-1 hover:scale-110 transition-all max-sm:p-1.5 ${theme === 'dark'
                                ? 'hover:bg-gray-700 text-gray-400'
                                : 'hover:bg-gray-300 text-gray-600'
                                }`}
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                ))}
            </div>
            <button
                onClick={onNewTab}
                className={`p-2 hover:scale-110 transition-all ${theme === 'dark'
                    ? 'hover:bg-gray-700 text-gray-400'
                    : 'hover:bg-gray-200 text-gray-600'
                    }`}
                title="New Query Tab"
            >
                <Plus className="w-4 h-4" />
            </button>
        </div>
    )
}

const QueryHistoryPanel = ({
    history,
    onSelectQuery,
    onClearHistory,
    theme = "light"
}: {
    history: QueryHistoryItem[]
    onSelectQuery: (query: string) => void
    onClearHistory: () => void
    theme?: "light" | "dark"
}) => {
    const [filter, setFilter] = useState<'all' | 'success' | 'error'>('all')

    const filteredHistory = history.filter(item => {
        if (filter === 'success') return item.success
        if (filter === 'error') return !item.success
        return true
    })

    return (
        <div className={`h-full flex flex-col ${theme === 'dark' ? 'bg-gray-900' : 'bg-white'}`}>
            <div className={`p-3 border-b ${theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-300 bg-gray-50'}`}>
                <div className="flex items-center justify-between mb-2">
                    <h3 className={`text-sm font-semibold ${theme === 'dark' ? 'text-gray-300' : 'text-gray-900'}`}>
                        Query History
                    </h3>
                    <div className="flex items-center gap-2">
                        <select
                            value={filter}
                            onChange={(e) => setFilter(e.target.value as any)}
                            className={`text-xs border rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all ${theme === 'dark'
                                ? 'border-gray-600 bg-gray-700 text-gray-300 focus:border-blue-500'
                                : 'border-gray-300 bg-white text-gray-900 focus:border-blue-500'
                                }`}
                        >
                            <option value="all">All</option>
                            <option value="success">Success</option>
                            <option value="error">Error</option>
                        </select>
                        <button
                            onClick={onClearHistory}
                            className={`text-xs px-2 py-1 rounded hover:scale-105 transition-all ${theme === 'dark'
                                ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                                : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                                }`}
                        >
                            Clear
                        </button>
                    </div>
                </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
                {filteredHistory.length === 0 ? (
                    <div className="text-center py-8">
                        <History className={`w-8 h-8 mx-auto mb-2 ${theme === 'dark' ? 'text-gray-700' : 'text-gray-300'}`} />
                        <p className={`text-sm ${theme === 'dark' ? 'text-gray-500' : 'text-gray-600'}`}>
                            No query history
                        </p>
                    </div>
                ) : (
                    filteredHistory.map((item) => (
                        <div
                            key={item.id}
                            className={`mb-2 p-3 rounded cursor-pointer hover:scale-[1.01] transition-all ${theme === 'dark'
                                ? 'hover:bg-gray-800'
                                : 'hover:bg-gray-100'
                                } ${item.success
                                    ? (theme === 'dark' ? 'border-l-4 border-green-500' : 'border-l-4 border-green-400')
                                    : (theme === 'dark' ? 'border-l-4 border-red-500' : 'border-l-4 border-red-400')
                                }`}
                            onClick={() => onSelectQuery(item.query)}
                        >
                            <div className="flex items-start justify-between mb-1">
                                <div className="flex items-center gap-2">
                                    {item.success ? (
                                        <CheckCircle className="w-3.5 h-3.5 text-green-500" />
                                    ) : (
                                        <XCircle className="w-3.5 h-3.5 text-red-500" />
                                    )}
                                    <span className={`text-xs ${theme === 'dark' ? 'text-gray-400' : 'text-gray-600'}`}>
                                        {item.timestamp.toLocaleTimeString()}
                                    </span>
                                </div>
                                <span className={`text-xs ${theme === 'dark' ? 'text-gray-500' : 'text-gray-500'}`}>
                                    {item.executionTime.toFixed(2)}ms
                                </span>
                            </div>
                            <pre className={`text-xs font-mono whitespace-pre-wrap truncate ${theme === 'dark' ? 'text-gray-300' : 'text-gray-700'
                                }`}>
                                {item.query}
                            </pre>
                        </div>
                    ))
                )}
            </div>
        </div>
    )
}

const QuestionPanel = ({
    question,
    currentQuestionIndex,
    totalQuestions,
    onPrevious,
    onNext,
    userAttempts,
    maxAttempts,
    attemptLimitEnabled,
    onToggleCollapse,
    isCollapsed,
    theme = "light",
    allowPrevAtStart = false,
    allowNextAtEnd = false
}: {
    question: any
    currentQuestionIndex: number
    totalQuestions: number
    onPrevious: () => void
    onNext: () => void
    userAttempts: number
    maxAttempts: number
    attemptLimitEnabled: boolean
    onToggleCollapse: () => void
    isCollapsed: boolean
    theme?: "light" | "dark"
    allowPrevAtStart?: boolean
    allowNextAtEnd?: boolean
}) => {
    const [showHint, setShowHint] = useState(false)
    const [showSolution, setShowSolution] = useState(false)
    const [modalImage, setModalImage] = useState<{ url: string; alt: string } | null>(null)

    const escapeHtml = (text: string): string => {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    };

    useEffect(() => {
        (window as any).openImageModal = (url: string, alt: string) => {
            setModalImage({ url, alt });
        };

        return () => {
            delete (window as any).openImageModal;
        };
    }, []);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && modalImage) {
                setModalImage(null);
            }
        };
        
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [modalImage]);

    const renderContentBlocksWithClickableImages = (blocks: any[], theme: string): string => {
        if (!blocks || !Array.isArray(blocks)) return '';

        return blocks.map((block: any, index: number) => {
            if (block.type === 'text') {
                return `<div class="text-block" style="margin-bottom: 12px; line-height: 1.6;">${escapeHtml(block.value || '')}</div>`;
            }

            if (block.type === 'code') {
                const escaped = escapeHtml(block.value || '');
                const bgColor = block.bgColor || (theme === 'dark' ? '#1e1e1e' : '#f5f5f5');
                const textColor = theme === 'dark' ? '#d4d4d4' : '#333333';
                return `<pre style="background:${bgColor};border-radius:8px;padding:12px 16px;font-size:13px;font-family:'Menlo', 'Monaco', 'Courier New', monospace;overflow-x:auto;margin:12px 0;border:1px solid ${theme === 'dark' ? '#3e3e42' : '#e0e0e0'};color:${textColor}"><code style="font-family:inherit;">${escaped}</code></pre>`;
            }

            if (block.type === 'image') {
                const imageUrl = block.url;
                const justifyContent = block.alignment === 'right' ? 'flex-end' :
                    block.alignment === 'center' ? 'center' : 'flex-start';
                const maxWidth = block.sizePercent || 100;
                
                return `<div style="display:flex;justify-content:${justifyContent};margin:12px 0;">
                          <img 
                            src="${imageUrl}" 
                            alt="Sample result image" 
                            style="max-width:${maxWidth}%;border-radius:8px;border:1px solid ${theme === 'dark' ? '#3e3e42' : '#e0e0e0'};cursor:pointer;transition:transform 0.2s, box-shadow 0.2s;" 
                            onclick="window.openImageModal('${imageUrl}', 'Sample Result Image')"
                            onmouseover="this.style.transform='scale(1.02)';this.style.boxShadow='0 4px 12px rgba(0,0,0,0.15)';"
                            onmouseout="this.style.transform='scale(1)';this.style.boxShadow='none';"
                          />
                        </div>`;
            }

            return '';
        }).join('');
    };

    const renderContentBlocks = (blocks: any[], theme: string): string => {
        if (!blocks || !Array.isArray(blocks)) return '';

        return blocks.map((block: any) => {
            if (block.type === 'text') {
                return `<div class="text-block" style="margin-bottom: 12px; line-height: 1.6;">${escapeHtml(block.value || '')}</div>`;
            }

            if (block.type === 'code') {
                const escaped = escapeHtml(block.value || '');
                const bgColor = block.bgColor || (theme === 'dark' ? '#1e1e1e' : '#f5f5f5');
                const textColor = theme === 'dark' ? '#d4d4d4' : '#333333';
                return `<pre style="background:${bgColor};border-radius:8px;padding:12px 16px;font-size:13px;font-family:'Menlo', 'Monaco', 'Courier New', monospace;overflow-x:auto;margin:12px 0;border:1px solid ${theme === 'dark' ? '#3e3e42' : '#e0e0e0'};color:${textColor}"><code style="font-family:inherit;">${escaped}</code></pre>`;
            }

            if (block.type === 'image') {
                const imageUrl = block.url;
                const justifyContent = block.alignment === 'right' ? 'flex-end' :
                    block.alignment === 'center' ? 'center' : 'flex-start';
                const maxWidth = block.sizePercent || 100;
                
                return `<div style="display:flex;justify-content:${justifyContent};margin:12px 0;">
                          <img 
                            src="${imageUrl}" 
                            alt="Question image" 
                            style="max-width:${maxWidth}%;border-radius:8px;border:1px solid ${theme === 'dark' ? '#3e3e42' : '#e0e0e0'};cursor:pointer;transition:transform 0.2s, box-shadow 0.2s;" 
                            onclick="window.openImageModal('${imageUrl}', 'Question Image')"
                            onmouseover="this.style.transform='scale(1.02)';this.style.boxShadow='0 4px 12px rgba(0,0,0,0.15)';"
                            onmouseout="this.style.transform='scale(1)';this.style.boxShadow='none';"
                          />
                        </div>`;
            }

            return '';
        }).join('');
    };

    const renderDescription = (description: any): string => {
        if (!description) return '<div>No description provided</div>';

        if (typeof description === 'object') {
            if (Array.isArray(description.contentBlocks) && description.contentBlocks.length > 0) {
                return renderContentBlocks(description.contentBlocks, theme);
            }

            let html = '';
            if (description.text && typeof description.text === 'string') {
                html += `<div class="text-block" style="margin-bottom: 12px; line-height: 1.6;">${escapeHtml(description.text)}</div>`;
            }
            if (description.imageUrl) {
                const justifyContent = description.imageAlignment === 'right' ? 'flex-end' :
                    description.imageAlignment === 'center' ? 'center' : 'flex-start';
                const maxWidth = description.imageSizePercent || 100;
                html += `<div style="display:flex;justify-content:${justifyContent};margin:12px 0;">
                          <img 
                            src="${description.imageUrl}" 
                            alt="Question image" 
                            style="max-width:${maxWidth}%;border-radius:8px;border:1px solid ${theme === 'dark' ? '#3e3e42' : '#e0e0e0'};cursor:pointer;transition:transform 0.2s, box-shadow 0.2s;" 
                            onclick="window.openImageModal('${description.imageUrl}', 'Question Image')"
                            onmouseover="this.style.transform='scale(1.02)';this.style.boxShadow='0 4px 12px rgba(0,0,0,0.15)';"
                            onmouseout="this.style.transform='scale(1)';this.style.boxShadow='none';"
                          />
                        </div>`;
            }
            if (html) return html;

            if (description.text && typeof description.text === 'string') {
                return `<div style="margin-bottom: 12px; line-height: 1.6;">${escapeHtml(description.text)}</div>`;
            }
        }

        if (typeof description === 'string') {
            return `<div style="margin-bottom: 12px; line-height: 1.6;">${escapeHtml(description)}</div>`;
        }

        if (Array.isArray(description)) {
            return renderContentBlocks(description, theme);
        }

        return '<div>No description provided</div>';
    };

    const renderSampleContent = (content: any): string => {
        if (!content) return '';

        if (Array.isArray(content)) {
            return renderContentBlocksWithClickableImages(content, theme);
        }

        if (typeof content === 'string') {
            return `<pre style="background:${theme === 'dark' ? '#1e1e1e' : '#f5f5f5'};border-radius:8px;padding:12px;font-size:12px;font-family:monospace;margin:8px 0;border:1px solid ${theme === 'dark' ? '#3e3e42' : '#e0e0e0'};color:${theme === 'dark' ? '#d4d4d4' : '#333333'}">${escapeHtml(content)}</pre>`;
        }

        return '';
    };

    const ImageModal = ({ image, onClose, theme }: { image: { url: string; alt: string } | null; onClose: () => void; theme: string }) => {
        if (!image) return null;

        return (
            <div 
                className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-200"
                onClick={onClose}
            >
                <div className="relative max-w-[90vw] max-h-[90vh]">
                    <img 
                        src={image.url} 
                        alt={image.alt}
                        className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    />
                    <button
                        onClick={onClose}
                        className="absolute -top-10 -right-10 w-8 h-8 rounded-full bg-white/30 hover:bg-white/50 text-white flex items-center justify-center transition-all backdrop-blur-sm max-sm:top-2 max-sm:right-2 max-sm:w-9 max-sm:h-9 max-sm:bg-black/50"
                    >
                        <X className="w-5 h-5" />
                    </button>
                    <button
                        onClick={() => window.open(image.url, '_blank')}
                        className="absolute -bottom-12 left-1/2 transform -translate-x-1/2 px-4 py-2 rounded-lg bg-white/30 hover:bg-white/40 text-white text-sm transition-all whitespace-nowrap backdrop-blur-sm max-sm:bottom-2 max-sm:bg-black/50"
                    >
                        Open in New Tab
                    </button>
                </div>
            </div>
        );
    };

    if (isCollapsed) {
        return (
            <div className={`h-full flex flex-col items-center justify-center border-r max-lg:flex-row max-lg:justify-start max-lg:gap-2 max-lg:px-2 max-lg:border-r-0 ${theme === 'dark' ? 'bg-gray-900 border-gray-700' : 'bg-white border-gray-300'}`}>
                <button
                    onClick={onToggleCollapse}
                    className={`p-3 rounded hover:scale-110 transition-all max-lg:p-2 ${theme === 'dark' ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-600'}`}
                    title="Expand Question Panel"
                >
                    <PanelRight className="w-5 h-5" />
                </button>
                <div className="mt-4 transform -rotate-90 whitespace-nowrap text-xs font-medium max-lg:mt-0 max-lg:rotate-0">
                    Q{currentQuestionIndex + 1}/{totalQuestions}
                </div>
            </div>
        );
    }

    return (
        <div className={`h-full flex flex-col ${theme === 'dark' ? 'bg-gray-900 border-gray-700' : 'bg-white border-gray-300'} border-r`}>
            <div className={`p-4 border-b max-sm:p-3 ${theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-gray-50'}`}>
                <div className="flex items-center justify-between mb-2 max-sm:flex-wrap max-sm:gap-2">
                    <div className="flex items-center gap-2">
                       
                        <h3 className={`text-sm font-semibold ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
                            Question {currentQuestionIndex + 1}
                        </h3>
                    </div>
                    <div className="flex items-center gap-2">
                        {question.difficulty && (
                            <span className={`px-2 py-1 text-xs rounded ${
                                question.difficulty === 'easy'
                                    ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                                    : question.difficulty === 'medium'
                                        ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                                        : 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                            }`}>
                                {question.difficulty}
                            </span>
                        )}
                         <button
                            onClick={onToggleCollapse}
                            className={`p-1.5 rounded hover:scale-110 transition-all ${theme === 'dark' ? 'hover:bg-gray-700 text-gray-400' : 'hover:bg-gray-200 text-gray-600'}`}
                            title="Collapse Question Panel"
                        >
                            <PanelLeft className="w-4 h-4" />
                        </button>
                        {attemptLimitEnabled ? (
                            <span className={`text-xs px-2 py-1 rounded ${theme === 'dark' ? 'bg-gray-700 text-gray-300' : 'bg-gray-200 text-gray-700'}`}>
                                Attempts: {userAttempts}/{maxAttempts}
                            </span>
                        ) : null}
                    </div>
                </div>

                <div className="flex items-center gap-4 mt-2">
                    <button
                        onClick={onPrevious}
                        disabled={currentQuestionIndex === 0 && !allowPrevAtStart}
                        className={`p-1.5 rounded hover:scale-110 transition-all ${theme === 'dark' ? 'hover:bg-gray-700' : 'hover:bg-gray-200'} disabled:opacity-50 disabled:cursor-not-allowed`}
                        title="Previous Question"
                    >
                        <ChevronLeft size={16} />
                    </button>
                    <span className={`text-sm ${theme === 'dark' ? 'text-gray-300' : 'text-gray-600'}`}>
                        {currentQuestionIndex + 1} / {totalQuestions}
                    </span>
                    <button
                        onClick={onNext}
                        disabled={currentQuestionIndex === totalQuestions - 1 && !allowNextAtEnd}
                        className={`p-1.5 rounded hover:scale-110 transition-all ${theme === 'dark' ? 'hover:bg-gray-700' : 'hover:bg-gray-200'} disabled:opacity-50 disabled:cursor-not-allowed`}
                        title="Next Question"
                    >
                        <ChevronRightIcon size={16} />
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 max-sm:p-4">
                <h4 className={`text-lg font-semibold mb-4 max-sm:text-base max-sm:mb-3 break-words ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
                    {question.title}
                </h4>

                {question.description && (
                    <div className={`mb-8 rounded-lg transition-all ${theme === 'dark' ? 'text-gray-300' : 'text-gray-700'}`}>
                        <div
                            className="prose max-w-none prose-sm"
                            style={{ fontSize: '14px', lineHeight: '1.6' }}
                            dangerouslySetInnerHTML={{ __html: renderDescription(question.description) }}
                        />
                    </div>
                )}

                {hasContent(question.sampleQuery) && (
                    <div className={`mb-6 p-4 rounded-lg transition-all ${theme === 'dark' ? 'bg-gray-800' : 'bg-blue-50'}`}>
                        <div className="flex items-center gap-2 mb-3">
                            <Database size={16} className={theme === 'dark' ? 'text-blue-400' : 'text-blue-600'} />
                            <span className={`font-semibold text-sm ${theme === 'dark' ? 'text-blue-400' : 'text-blue-600'}`}>
                                Sample Query
                            </span>
                        </div>
                        <pre className={`text-sm font-mono whitespace-pre-wrap p-3 rounded ${theme === 'dark' ? 'bg-gray-900 text-gray-300' : 'bg-white text-gray-700'}`}>
                            {question.sampleQuery}
                        </pre>
                    </div>
                )}

                {hasContent(question.sampleResult) && (
                    <div className={`mb-6 p-4 rounded-lg transition-all ${theme === 'dark' ? 'bg-gray-800' : 'bg-green-50'}`}>
                        <div className="flex items-center gap-2 mb-3">
                            <Table size={16} className={theme === 'dark' ? 'text-green-400' : 'text-green-600'} />
                            <span className={`font-semibold text-sm ${theme === 'dark' ? 'text-green-400' : 'text-green-600'}`}>
                                Sample Result
                            </span>
                        </div>
                        <div
                            className={`text-sm font-mono p-3 rounded ${theme === 'dark' ? 'bg-gray-900' : 'bg-white'}`}
                            dangerouslySetInnerHTML={{ __html: renderSampleContent(question.sampleResult) }}
                        />
                    </div>
                )}

                {(question.hint || (question.hints && question.hints.length > 0)) && (
                    <div className="mb-6">
                        <button
                            onClick={() => setShowHint(!showHint)}
                            className={`flex items-center gap-2 w-full p-3 rounded-lg hover:scale-[1.02] transition-all ${theme === 'dark' ? 'bg-gray-800 hover:bg-gray-700' : 'bg-gray-100 hover:bg-gray-200'}`}
                        >
                            <HelpCircle size={18} className={theme === 'dark' ? 'text-yellow-400' : 'text-yellow-600'} />
                            <span className={`font-medium ${theme === 'dark' ? 'text-yellow-400' : 'text-yellow-600'}`}>
                                Hints {showHint ? '▼' : '▶'}
                                {question.hints && question.hints.length > 0 && ` (${question.hints.length})`}
                            </span>
                        </button>
                        {showHint && (
                            <div className="mt-3 space-y-3">
                                {question.hint && (
                                    <div className={`p-4 rounded-lg ${theme === 'dark' ? 'bg-gray-800 text-gray-300' : 'bg-yellow-50 text-yellow-800'}`}>
                                        <p className="text-sm">{question.hint}</p>
                                    </div>
                                )}
                                {question.hints && question.hints.map((hint: any, idx: number) => (
                                    <div key={idx} className={`p-4 rounded-lg ${theme === 'dark' ? 'bg-gray-800 text-gray-300' : 'bg-yellow-50 text-yellow-800'}`}>
                                        <p className="text-sm">{typeof hint === 'string' ? hint : hint.hintText || hint.text || 'No hint text'}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {question.solution && (
                    <div className="mb-6">
                        <button
                            onClick={() => setShowSolution(!showSolution)}
                            className={`flex items-center gap-2 w-full p-3 rounded-lg hover:scale-[1.02] transition-all ${theme === 'dark' ? 'bg-gray-800 hover:bg-gray-700' : 'bg-gray-100 hover:bg-gray-200'}`}
                        >
                            <CheckCircle size={18} className={theme === 'dark' ? 'text-green-400' : 'text-green-600'} />
                            <span className={`font-medium ${theme === 'dark' ? 'text-green-400' : 'text-green-600'}`}>
                                Solution {showSolution ? '▼' : '▶'}
                            </span>
                        </button>
                        {showSolution && (
                            <div className={`mt-3 p-4 rounded-lg ${theme === 'dark' ? 'bg-gray-800 text-gray-300' : 'bg-green-50 text-green-800'}`}>
                                <pre className="whitespace-pre-wrap font-mono text-sm">{question.solution}</pre>
                            </div>
                        )}
                    </div>
                )}

                {question.expectedResult && (
                    <div className={`p-4 rounded-lg transition-all ${theme === 'dark' ? 'bg-gray-800' : 'bg-blue-50'}`}>
                        <div className="flex items-center gap-2 mb-3">
                            <Target size={18} className={theme === 'dark' ? 'text-blue-400' : 'text-blue-600'} />
                            <span className={`font-semibold text-sm ${theme === 'dark' ? 'text-blue-400' : 'text-blue-600'}`}>
                                Expected Result
                            </span>
                        </div>
                        <p className={`text-sm ${theme === 'dark' ? 'text-gray-300' : 'text-blue-700'}`}>
                            {question.expectedResult}
                        </p>
                    </div>
                )}
            </div>

            <div className={`p-4 border-t ${theme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-gray-100'}`}>
                <div className="text-xs text-center" style={{ color: theme === 'dark' ? '#9ca3af' : '#6b7280' }}>
                    Points: {question.points || question.score || 10} • SQL Practice Question
                </div>
            </div>

            <ImageModal 
                image={modalImage} 
                onClose={() => setModalImage(null)} 
                theme={theme} 
            />
        </div>
    );
};

// Main Component with full theming
export default function DBQueryEditorPage({
    exercise,
    defaultQuestions = [],
    theme = "light",
    courseId = "",
    nodeId = "",
    nodeName = "",
    nodeType = "",
    subcategory = "",
    category = "We_Do",
    studentId = "unknown_student",
    onBack,
    onCloseExercise,
    onResetExercise,
    initialQuestionIndex = 0,
    embedded = false,
    skipSecurityModal = false,
    onCrossNext,
    onCrossPrev,
}: DBQueryEditorProps) {
    const [currentTheme, setCurrentTheme] = useState<string>(theme)
    const [queryTabs, setQueryTabs] = useState<QueryTab[]>(() => {
        // Code Setup's starterCode takes priority over the generic placeholder
        // (an empty-editor hint in the question's language: MySQL / PostgreSQL / MongoDB).
        const firstQuestion = (exercise?.questions || defaultQuestions || [])[initialQuestionIndex];
        const starter = firstQuestion?.starterCode;
        return [
            {
                id: 'tab-1',
                name: 'Query 1',
                query: starter || placeholderOf(engineForExercise(exercise, firstQuestion)),
                isDirty: false
            }
        ];
    })
    const [activeTab, setActiveTab] = useState('tab-1')
    // Last run's result per tab.
    const [queryResults, setQueryResults] = useState<Record<string, DbRunResponse>>({})
    // This session's runs (in memory only).
    const [queryHistory, setQueryHistory] = useState<QueryHistoryItem[]>([])
    // The tab whose run is in flight (its result panel shows the running state).
    const [runningTab, setRunningTab] = useState<string | null>(null)
    const isRunning = runningTab !== null
    // Databases / tables as the most recent run (any tab) left them.
    const [lastSchema, setLastSchema] = useState<DbSchema | null>(null)
    const [showHistory, setShowHistory] = useState(false)
    const [showNavigator, setShowNavigator] = useState(true)
    const [isQuestionCollapsed, setIsQuestionCollapsed] = useState(false)
    const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal')
    // Phones / tablets (< lg): the database navigator is an overlay drawer
    // there, so start it collapsed. Desktop keeps it open as before.
    useEffect(() => {
        if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) setShowNavigator(false)
    }, [])
    const [toasts, setToasts] = useState<ToastNotification[]>([])
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(initialQuestionIndex)
    const [isSubmitting, setIsSubmitting] = useState(false)

    // Recovery & Resume — idempotent /start, offline queue for the
    // /submit-multiple-files writes. Skipped when embedded.
    const attemptSession = useAttemptSession({
      exerciseId: (exercise as any)?._id || "",
      courseId: courseId || "",
      nodeId: nodeId || "",
      nodeType: nodeType || "topics",
      subcategory: subcategory || "",
      category: "You_Do",
      totalQuestions: Array.isArray(defaultQuestions) ? defaultQuestions.length : undefined,
      durationMinutesHint: (exercise as any)?.exerciseInformation?.totalDuration || undefined,
      enabled: !embedded && !!((exercise as any)?._id) && !!courseId,
    });
    const [userAttempts, setUserAttempts] = useState<{ [key: string]: number }>({})
    const [isLoadingPrevious, setIsLoadingPrevious] = useState(false)
    const [previousAttempts, setPreviousAttempts] = useState<number>(0)

    // ── Security ────────────────────────────────────────────────────────────
    // When embedded the parent SectionBasedTestPage handles security.
    const isYouDo = !embedded && (category || '').replace(/_/g, ' ').toLowerCase().trim() === 'you do';
    const [showSecurityModal, setShowSecurityModal] = useState(false);
    const [showFaceVerification, setShowFaceVerification] = useState(false);
    const [securityAgreed, setSecurityAgreed] = useState(!isYouDo);
    const [assessmentActive, setAssessmentActive] = useState(!isYouDo);
    const securityConfig = normalizeSecurityConfig(exercise?.securitySettings || {});

    // Single termination path for every violation (tab switches, timeout, face
    // proctor). This editor has no local submit to call, so terminating means
    // locking the attempt server-side the way the face proctor already did.
    const terminatedRef = useRef(false);
    const terminateAssessment = useCallback(async (reason: string) => {
        if (terminatedRef.current) return;
        terminatedRef.current = true;
        toast.error(`${reason} — assessment locked.`, { toastId: 'sql-term' });
        try {
            const token = getToken() || localStorage.getItem('token') || '';
            await fetch(`${API_ORIGIN}/exercise/lock`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    courseId,
                    exerciseId: (exercise as any)?._id,
                    category: category || 'You_Do',
                    subcategory: subcategory || '',
                    status: 'terminated',
                    reason,
                    submitType: 'AUTO',
                    autoSubmitReason: reason,
                }),
            });
        } catch (e) { console.warn('SQL lock failed', e); }
    }, [courseId, exercise, category, subcategory]);

    useAssessmentSecurity({
        config: securityConfig,
        isActive: assessmentActive && securityAgreed,
        // This editor runs no countdown of its own, so the hook owns the timer
        // and takes its duration from the assessment itself.
        durationMinutes: (exercise as any)?.exerciseInformation?.totalDuration,
        onTabSwitchViolation: (count, max) => {
            toast.warning(`⚠️ Tab switch ${count}/${max}. Continued violations will end the test.`, { toastId: 'sql-tab' });
            if (count >= max) terminateAssessment('Maximum tab switches exceeded');
        },
        onTimeWarning: (secs) => {
            toast.warning(`⏰ ${secs}s remaining!`, { toastId: 'sql-warn', autoClose: 8000 });
        },
        onTimeUp: () => terminateAssessment('Time expired'),
    });

    // ── Face proctoring: warn on no-face / multiple persons, then auto-submit ──
    useFaceProctor({
        isActive: assessmentActive && securityAgreed,
        multiFaceEnabled: !!(securityConfig as any).multipleFaceDetection,
        multiFaceLimit: (securityConfig as any).faceWarningLimit ?? 3,
        noFaceEnabled: !!(securityConfig as any).faceMonitoringDetection,
        noFaceLimit: (securityConfig as any).faceMonitoringWarningLimit ?? 3,
        intervalSeconds: 10,
        onWarning: ({ reason, count, limit }) => {
            toast.warning(`⚠️ ${reason} (${count}/${limit}). Continued violations will auto-submit.`, { toastId: `sql-face-${count}`, autoClose: 4000 });
        },
        onLimitReached: (reason) => terminateAssessment(reason),
    });

    // ── Screen recording (proctoring) ────────────────────────────────────────
    const { startRecording, stopRecording } = useScreenRecording();

    /** Called after security agreement (and face verification if required). */
    const beginAssessment = useCallback(() => {
        setSecurityAgreed(true);
        setAssessmentActive(true);

        const sId = typeof window !== 'undefined'
            ? (localStorage.getItem('smartcliff_userId') || localStorage.getItem('userId') || 'student')
            : 'student';
        const base = {
            courseId:    courseId    || '',
            exerciseId:  exercise?._id || '',
            studentId:   sId,
            category:    'You_Do',
            subcategory: subcategory || 'assessments',
        };

        const hasScreen = securityConfig.screenRecordingEnabled;
        const hasFace   = securityConfig.enableFaceVerification;

        if (hasScreen) {
            // Screen recording — include camera PiP if face verification is also on
            startRecording({ ...base, withCamera: !!hasFace })
                .catch(err => console.warn('SQL screen recording start failed:', err));
        } else if (hasFace) {
            // Face-only recording
            startRecording({ ...base, cameraOnly: true })
                .catch(err => console.warn('SQL camera recording start failed:', err));
        }
        // if neither → no recording
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [securityConfig, courseId, exercise?._id, subcategory]);

    const editorRefs = useRef<Record<string, any>>({})
    const containerRef = useRef<HTMLDivElement>(null)

    // Show security agreement when You_Do mode loads — unless the instructions
    // page already covered the rules (skipSecurityModal), then auto-start.
    useEffect(() => {
        if (isYouDo && !securityAgreed) {
            if (skipSecurityModal) {
                setShowSecurityModal(false);
                if (securityConfig.enableFaceVerification) setShowFaceVerification(true);
                else beginAssessment();
            } else {
                setShowSecurityModal(true);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isYouDo]);


    const exerciseData = exercise || {
        _id: 'sql-exercise',
        id: 'sql-exercise',
        title: 'SQL Practice Exercise',
        questionBehavior: {
            attemptLimitEnabled: false,
            maxAttempts: 3
        }
    }

    const questions: QuestionType[] = exerciseData?.questions || defaultQuestions || [
        {
            _id: '1',
            id: '1',
            title: 'Basic SELECT Query',
            description: 'Write a SQL query to select all columns from the employees table.',
            difficulty: 'easy',
            points: 10,
            expectedResult: 'Should return all columns and rows from the employees table.',
            hint: 'Use SELECT * FROM table_name;',
            solution: 'SELECT * FROM employees;'
        },
        {
            _id: '2',
            id: '2',
            title: 'Filter Data with WHERE',
            description: 'Write a SQL query to select employees from the Engineering department.',
            difficulty: 'medium',
            points: 15,
            expectedResult: 'Should return only employees where department_id = 1.',
            hint: 'Use WHERE clause with department_id condition.',
            solution: 'SELECT * FROM employees WHERE department_id = 1;'
        },
        {
            _id: '3',
            id: '3',
            title: 'JOIN Tables',
            description: 'Write a SQL query to select employee names along with their department names.',
            difficulty: 'hard',
            points: 20,
            expectedResult: 'Should return employee names and corresponding department names.',
            hint: 'Use JOIN between employees and departments tables.',
            solution: 'SELECT e.first_name, e.last_name, d.name AS department_name FROM employees e JOIN departments d ON e.department_id = d.id;'
        }
    ]

    const currentQuestion = questions[currentQuestionIndex] || questions[0]

    // MySQL / PostgreSQL / MongoDB: the question's own engine, else the exercise's.
    const engine = engineForExercise(exerciseData, currentQuestion)

    // Where this question sits (the same values the submission sends): a
    // question that builds on the earlier ones continues, server-side, from
    // the student's own work on them — their last run of each (kept in this
    // browser, sent along), else their submitted answer.
    const baseContext: DbRunContext = {
        courseId, exerciseId: exerciseData?._id, questionId: currentQuestion?._id,
        nodeId: nodeId || '', nodeType: nodeType || '', category: category || 'We_Do', subcategory: subcategory || '',
    }
    const runContext = (): DbRunContext => ({
        ...baseContext,
        earlier: earlierRuns(baseContext, questions.slice(0, currentQuestionIndex).map((q: any) => q?._id)),
    })
    // Past the first question, with no setup of its own, a question may continue from the earlier ones.
    const mayContinue = currentQuestionIndex > 0 && !currentQuestion?.setupScript?.trim()

    // First lines of a question's editor, as a comment in that question's language.
    const questionHeader = (index: number, fallbackTitle: string) =>
        `${engineForExercise(exerciseData, questions[index]) === 'mongodb' ? '//' : '--'} Question ${index + 1}: ${questions[index]?.title || fallbackTitle}\n\n`

    // ── Live Dashboard emitter (student → teacher). assessmentId = exercise _id. ──
    const live = useExamLiveEmitter(exerciseData?._id ? String(exerciseData._id) : "", questions.length)

    const isSubmitDisabled = () => {
        const serverAttempts = previousAttempts;
        const localAttempts = userAttempts[currentQuestion._id] || 0;
        const currentAttempts = Math.max(serverAttempts, localAttempts);

        return exerciseData?.questionBehavior?.attemptLimitEnabled && currentAttempts >= exerciseData?.questionBehavior?.maxAttempts;
    };

    useEffect(() => {
        loadUserAttempts()
    }, [])

    // When a question opens, fill the schema panel with its tables: one cheap
    // background run (setup only); its results are not shown.
    useEffect(() => {
        let cancelled = false
        // A question with no setup starts on an empty database: nothing to
        // show, no run needed (keeps 100 students opening a page off the
        // servers). One that may continue from the earlier questions shows
        // the tables the student's own earlier work made, so it is asked for.
        if (!currentQuestion?.setupScript?.trim() && !mayContinue) {
            setLastSchema(emptySchema())
            return
        }
        setLastSchema(null)
        runDbScript({ engine, script: schemaProbe(engine), setup: currentQuestion?.setupScript, context: mayContinue ? runContext() : null }).then((r) => {
            const schema = r.schema
            // A real run that finished first keeps its schema.
            if (!cancelled && schema) setLastSchema(prev => prev ?? schema)
        })
        return () => { cancelled = true }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentQuestion?._id, engine, currentQuestion?.setupScript, mayContinue])

    useEffect(() => {
        if (currentQuestion && currentQuestion._id) {
            loadPreviousSubmissionForCurrentQuestion()
        }
    }, [currentQuestion._id])

    const loadUserAttempts = () => {
        const stored = localStorage.getItem(`attempts_${courseId}_${exerciseData._id}`)
        if (stored) {
            setUserAttempts(JSON.parse(stored))
        }
    }

    const saveUserAttempts = (questionId: string) => {
        const newAttempts = {
            ...userAttempts,
            [questionId]: (userAttempts[questionId] || 0) + 1
        }
        setUserAttempts(newAttempts)
        localStorage.setItem(`attempts_${courseId}_${exerciseData._id}`, JSON.stringify(newAttempts))
    }

    const showToast = (notification: Omit<ToastNotification, 'id'>) => {
        const id = Date.now().toString()
        const newToast = { ...notification, id }
        setToasts(prev => [newToast, ...prev.slice(0, 5)])
        setTimeout(() => {
            setToasts(prev => prev.filter(toast => toast.id !== id))
        }, notification.duration)
    }

    const handleNewTab = () => {
        const newId = `tab-${Date.now()}`
        const newTab: QueryTab = {
            id: newId,
            name: `Query ${queryTabs.length + 1}`,
            query: '',
            isDirty: false
        }
        setQueryTabs([...queryTabs, newTab])
        setActiveTab(newId)
    }

    const handleCloseTab = (tabId: string) => {
        if (queryTabs.length === 1) return

        const tab = queryTabs.find(t => t.id === tabId)
        if (tab?.isDirty && !confirm('Close unsaved query?')) return

        const updated = queryTabs.filter(t => t.id !== tabId)
        setQueryTabs(updated)
        if (activeTab === tabId) {
            setActiveTab(updated[0].id)
        }
    }

    const handleRenameTab = (tabId: string, name: string) => {
        setQueryTabs(tabs =>
            tabs.map(tab =>
                tab.id === tabId ? { ...tab, name } : tab
            )
        )
    }

    const handleTabChange = (tabId: string) => {
        setActiveTab(tabId)
    }

    const handleQueryChange = (tabId: string, query: string) => {
        setQueryTabs(tabs =>
            tabs.map(tab =>
                tab.id === tabId ? { ...tab, query, isDirty: true } : tab
            )
        )
    }

    // Schema panel: append a quick look at the picked table to the active tab.
    const handlePickTable = (table: string) => {
        const tab = queryTabs.find(t => t.id === activeTab)
        if (!tab) return
        const snippet = engine === 'mongodb' ? `db.${table}.find().limit(10)` : `SELECT * FROM ${table} LIMIT 10;`
        handleQueryChange(activeTab, tab.query + (tab.query ? '\n' : '') + snippet)
    }

    // Runs a script on a brand-new database (the question's setup, then the
    // script; wiped afterwards) and shows the result in the given tab.
    const runScript = async (tabId: string, script: string, successTitle: string) => {
        setRunningTab(tabId)
        try {
            const result = await runDbScript({ engine, script, setup: currentQuestion?.setupScript, context: runContext() })
            // The questions after this one continue from what it just ran.
            if (result.ok && !result.setupError) rememberRun(baseContext, script)
            const summary = summarizeRun(result)

            setQueryResults(prev => ({
                ...prev,
                [tabId]: result
            }))

            setQueryTabs(tabs =>
                tabs.map(t =>
                    t.id === tabId ? { ...t, isDirty: false } : t
                )
            )

            if (result.schema) setLastSchema(result.schema)

            setQueryHistory(prev => [{
                id: `run-${Date.now()}`,
                query: script,
                result: summary.text,
                timestamp: new Date(),
                success: summary.ok,
                executionTime: result.timing?.runMs ?? 0
            }, ...prev].slice(0, 200))

            if (summary.ok) {
                showToast({
                    type: 'success',
                    title: successTitle,
                    message: summary.text,
                    duration: 3000
                })
            } else {
                showToast({
                    type: 'error',
                    title: 'Query Failed',
                    message: summary.text,
                    duration: 5000
                })
            }
        } finally {
            setRunningTab(null)
        }
    }

    const runQuery = async () => {
        const tab = queryTabs.find(t => t.id === activeTab)
        if (!tab || !tab.query.trim()) {
            showToast({
                type: 'warning',
                title: 'Empty Query',
                message: 'Please write a query first',
                duration: 3000
            })
            return
        }
        await runScript(tab.id, tab.query, 'Query Executed')
    }

    // Nothing carries over between runs, so Run All sends every tab (in
    // order) as one script; the result shows in the active tab.
    const runAllQueries = async () => {
        // ";" between tabs: a tab ending without one must not merge into the next.
        const script = queryTabs.map(t => t.query).join('\n;\n')
        if (!script.trim()) {
            showToast({
                type: 'warning',
                title: 'Empty Query',
                message: 'Please write a query first',
                duration: 3000
            })
            return
        }
        await runScript(activeTab, script, 'All Queries Executed')
    }

    const clearResults = () => {
        setQueryResults({})
        showToast({
            type: 'info',
            title: 'Results Cleared',
            message: 'All query results have been cleared',
            duration: 2000
        })
    }

    const clearHistory = () => {
        setQueryHistory([])
        showToast({
            type: 'info',
            title: 'History Cleared',
            message: 'Query history has been cleared',
            duration: 2000
        })
    }

    const handleSubmit = async () => {
        const serverAttempts = previousAttempts;
        const localAttempts = userAttempts[currentQuestion._id] || 0;
        const currentAttempts = Math.max(serverAttempts, localAttempts);

        if (exerciseData.questionBehavior.attemptLimitEnabled && currentAttempts >= exerciseData?.questionBehavior?.maxAttempts) {
            showToast({
                type: 'error',
                title: 'Maximum Attempts Reached',
                message: `You have reached the maximum of ${exerciseData?.questionBehavior?.maxAttempts} attempts for this question. (Current: ${currentAttempts})`,
                duration: 5000
            });
            return;
        }

        if (!courseId) {
            showToast({
                type: 'error',
                title: 'Missing Course ID',
                message: 'Course ID is required for submission.',
                duration: 5000
            })
            return
        }

        if (!exerciseData._id) {
            showToast({
                type: 'error',
                title: 'Missing Exercise ID',
                message: 'Exercise ID is required for submission.',
                duration: 5000
            })
            return
        }

        if (!currentQuestion?._id) {
            showToast({
                type: 'error',
                title: 'Missing Question ID',
                message: 'Question ID is required for submission.',
                duration: 5000
            })
            return
        }

        setIsSubmitting(true)

        try {
            const token = getToken() || localStorage.getItem('token') || ''

            if (!token) {
                showToast({
                    type: 'error',
                    title: 'Authentication Required',
                    message: 'Please login to submit your answer.',
                    duration: 5000
                })
                return
            }

            // queryN.sql (MySQL / PostgreSQL) or queryN.js (MongoDB). The server
            // re-runs and grades the script itself.
            const ext = fileExtensionOf(engine)
            const files = queryTabs.map((tab, index) => ({
                id: `sql-file-${Date.now()}-${index}`,
                filename: `query${index + 1}.${ext}`,
                content: tab.query,
                language: fileLanguageOf(engine),
                path: `/query${index + 1}.${ext}`,
                folderPath: '/',
                isEntryPoint: index === 0,
                lastModified: new Date().toISOString(),
                size: Buffer.byteLength(tab.query, 'utf8')
            }))

            const payload = {
                courseId,
                exerciseId: exerciseData._id,
                questionId: currentQuestion._id,
                questionTitle: currentQuestion.title,
                exerciseName: exerciseData.title || "SQL Exercise",
                category: category || "We_Do",
                subcategory: subcategory || "",
                selectedProgrammingLanguage: engine,
                nodeId: nodeId || "",
                nodeName: nodeName || "",
                nodeType: nodeType || "",
                files: files,
                folders: [],
                status: 'submitted',
                score: 0,
                attemptCount: currentAttempts + 1,
                studentId: studentId || "unknown_student",
                projectStructure: {
                    totalFiles: files.length,
                    sqlFiles: files.length,
                    entryPoints: files.filter(f => f.isEntryPoint).map(f => f.filename),
                    folderCount: 0,
                    hasFolders: false,
                    fileDistribution: {
                        sql: files.length
                    }
                }
            }

            // Enqueue via recovery hook for offline safety, then direct
            // axios call for immediate response.
            if (!embedded && attemptSession.attempt && currentQuestion?._id) {
              try { await attemptSession.saveAnswer({ questionId: currentQuestion._id, body: payload, endpoint: '/courses/answers/submit-multiple-files' }); }
              catch { /* fall through */ }
            }
            const response = await axios.post(
                `${(process.env.NEXT_PUBLIC_API_URL || 'https://lmsserver-yeve.onrender.com')}/courses/answers/submit-multiple-files`,
                payload,
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    timeout: 30000
                }
            )

            if (response.data.success) {
                saveUserAttempts(currentQuestion._id)
                live.answerSaved(currentQuestion._id, undefined, 0)

                showToast({
                    type: 'success',
                    title: 'Submission Successful',
                    message: `Submitted ${files.length} SQL file(s) successfully!`,
                    duration: 3000
                })

                if (currentQuestionIndex < questions.length - 1) {
                    setTimeout(() => {
                        setCurrentQuestionIndex(prev => prev + 1)
                        setQueryTabs([{
                            id: 'tab-1',
                            name: `Query ${currentQuestionIndex + 2}`,
                            query: questionHeader(currentQuestionIndex + 1, 'Next Question'),
                            isDirty: false
                        }])
                        setActiveTab('tab-1')
                        setQueryResults({})
                    }, 1500)
                } else {
                    stopRecording(); // stop proctoring recording when all questions completed
                    // Recovery hook: mark attempt terminal on last-question completion.
                    if (!embedded) { try { await attemptSession.submit({ submitType: "USER" }); } catch {} }
                    showToast({
                        type: 'success',
                        title: 'All Questions Completed',
                        message: '🎉 Congratulations! You have completed all questions.',
                        duration: 4000
                    })
                }
            } else {
                showToast({
                    type: 'error',
                    title: 'Submission Failed',
                    message: response.data.message || 'Submission failed. Please try again.',
                    duration: 5000
                })
            }
        } catch (error: any) {
            console.error("Submission error:", error)
            showToast({
                type: 'error',
                title: 'Submission Error',
                message: error.message || 'An error occurred while submitting. Please try again.',
                duration: 5000
            })
        } finally {
            setIsSubmitting(false)
        }
    }

    const loadPreviousSubmissionForCurrentQuestion = useCallback(async () => {
        if (!courseId || !exerciseData._id || !currentQuestion?._id || !category) {
            return
        }

        setIsLoadingPrevious(true)
        try {
            const token = getToken() || localStorage.getItem('token') || ''

            if (!token) {
                return
            }

            const response = await fetch(
                `${API_ORIGIN}/courses/answers/previous-submission?courseId=${courseId}&exerciseId=${exerciseData._id}&questionId=${currentQuestion._id}&category=${category}`,
                {
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    }
                }
            )

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`)
            }

            const data = await response.json()

            if (data.success && data.data) {
                const submission = data.data

                const attemptsFromPrevious = submission.attempts || 0
                setPreviousAttempts(attemptsFromPrevious)

                const sqlFiles = submission.files?.filter(isQueryFile) || []

                if (sqlFiles.length > 0) {
                    const newTabs: QueryTab[] = sqlFiles.map((file: any, index: number) => ({
                        id: `tab-${Date.now()}-${index}`,
                        name: queryTabName(file.filename),
                        query: file.content || '',
                        isDirty: false
                    }))

                    setQueryTabs(newTabs)
                    if (newTabs.length > 0) {
                        setActiveTab(newTabs[0].id)
                    }

                    showToast({
                        type: 'success',
                        title: 'Previous Submission Loaded',
                        message: `Auto-loaded ${sqlFiles.length} SQL file(s) for question ${currentQuestionIndex + 1}`,
                        duration: 3000
                    })
                } else if (submission.sqlCode) {
                    setQueryTabs([{
                        id: 'tab-1',
                        name: 'Query 1',
                        query: submission.sqlCode,
                        isDirty: false
                    }])
                    setActiveTab('tab-1')

                    showToast({
                        type: 'success',
                        title: 'Previous Submission Loaded',
                        message: `Auto-loaded previous answer for question ${currentQuestionIndex + 1}`,
                        duration: 3000
                    })
                }
            }
        } catch (error: any) {
            console.error("Error auto-loading previous submission:", error)
        } finally {
            setIsLoadingPrevious(false)
        }
    }, [courseId, exerciseData._id, currentQuestion?._id, category, currentQuestionIndex])

    const loadPreviousSubmission = useCallback(async () => {
        if (!courseId || !exerciseData._id || !currentQuestion?._id || !category) {
            showToast({
                type: 'error',
                title: 'Missing Information',
                message: 'Cannot load previous submission: Missing course, exercise, or question information.',
                duration: 5000
            })
            return
        }

        setIsLoadingPrevious(true)
        try {
            const token = getToken() || localStorage.getItem('token') || ''

            if (!token) {
                showToast({
                    type: 'error',
                    title: 'Authentication Error',
                    message: 'Please login to load previous submissions.',
                    duration: 5000
                })
                return
            }

            const response = await fetch(
                `${API_ORIGIN}/courses/answers/previous-submission?courseId=${courseId}&exerciseId=${exerciseData._id}&questionId=${currentQuestion._id}&category=${category}`,
                {
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    }
                }
            )

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`)
            }

            const data = await response.json()

            if (data.success && data.data) {
                const submission = data.data

                const attemptsFromPrevious = submission.attempts || 0
                setPreviousAttempts(attemptsFromPrevious)

                const sqlFiles = submission.files?.filter(isQueryFile) || []

                if (sqlFiles.length > 0) {
                    const newTabs: QueryTab[] = sqlFiles.map((file: any, index: number) => ({
                        id: `tab-${Date.now()}-${index}`,
                        name: queryTabName(file.filename),
                        query: file.content || '',
                        isDirty: false
                    }))

                    setQueryTabs(newTabs)
                    if (newTabs.length > 0) {
                        setActiveTab(newTabs[0].id)
                    }

                    showToast({
                        type: 'success',
                        title: 'Previous Submission Loaded',
                        message: `Loaded ${sqlFiles.length} SQL file(s) and ${attemptsFromPrevious} attempt(s) for question ${currentQuestionIndex + 1}`,
                        duration: 3000
                    })
                } else if (submission.sqlCode) {
                    setQueryTabs([{
                        id: 'tab-1',
                        name: 'Query 1',
                        query: submission.sqlCode,
                        isDirty: false
                    }])
                    setActiveTab('tab-1')

                    showToast({
                        type: 'success',
                        title: 'Previous Submission Loaded',
                        message: `Loaded previous answer (${attemptsFromPrevious} attempts) for question ${currentQuestionIndex + 1}`,
                        duration: 3000
                    })
                } else {
                    showToast({
                        type: 'info',
                        title: 'No Previous Submission',
                        message: 'No SQL content found in previous submission.',
                        duration: 3000
                    })
                }
            } else {
                showToast({
                    type: 'info',
                    title: 'No Previous Submission',
                    message: 'No previous submission found for this question.',
                    duration: 3000
                })
            }
        } catch (error: any) {
            console.error("Error loading previous submission:", error)
            showToast({
                type: 'error',
                title: 'Load Failed',
                message: `Failed to load previous submission: ${error.message}`,
                duration: 5000
            })
        } finally {
            setIsLoadingPrevious(false)
        }
    }, [courseId, exerciseData._id, currentQuestion?._id, category, currentQuestionIndex])

    const handlePreviousQuestion = () => {
        if (currentQuestionIndex > 0) {
            live.questionChanged(questions[currentQuestionIndex]?._id || null, questions[currentQuestionIndex - 1]?._id || null)
            setCurrentQuestionIndex(prev => prev - 1)
            const prevStarter = questions[currentQuestionIndex - 1]?.starterCode;
            setQueryTabs([{
                id: 'tab-1',
                name: `Query ${currentQuestionIndex}`,
                query: prevStarter || questionHeader(currentQuestionIndex - 1, 'Previous Question'),
                isDirty: false
            }])
            setActiveTab('tab-1')
            setQueryResults({})
        } else if (onCrossPrev) {
            // First question: in a Combined section delegate back to the parent (→ MCQ).
            onCrossPrev()
        }
    }

    const handleNextQuestion = () => {
        if (currentQuestionIndex < questions.length - 1) {
            live.questionChanged(questions[currentQuestionIndex]?._id || null, questions[currentQuestionIndex + 1]?._id || null)
            setCurrentQuestionIndex(prev => prev + 1)
            const nextStarter = questions[currentQuestionIndex + 1]?.starterCode;
            setQueryTabs([{
                id: 'tab-1',
                name: `Query ${currentQuestionIndex + 2}`,
                query: nextStarter || questionHeader(currentQuestionIndex + 1, 'Next Question'),
                isDirty: false
            }])
            setActiveTab('tab-1')
            setQueryResults({})
        } else if (onCrossNext) {
            // Last question: in a Combined section delegate forward to the parent.
            onCrossNext()
        }
    }

    const toggleQuestionPanel = () => {
        setIsQuestionCollapsed(!isQuestionCollapsed)
    }

    // Security items for modal display
    const secItems = [
      { icon: <Clock className="w-3 h-3" />, label: `Timed: ${securityConfig.sessionTimeoutMinutes} min`, active: !!securityConfig.sessionTimeoutMinutes },
      { icon: <Maximize2 className="w-3 h-3" />, label: 'Fullscreen Required', active: !!securityConfig.requireFullscreen },
      { icon: <Lock className="w-3 h-3" />, label: `Tab Switch Restricted (max ${securityConfig.maxTabSwitches ?? 3})`, active: !!securityConfig.preventTabSwitch },
      { icon: <Shield className="w-3 h-3" />, label: 'Copy/Paste Disabled', active: !!securityConfig.preventCopyPaste },
      { icon: <Shield className="w-3 h-3" />, label: 'Right-click Disabled', active: !!securityConfig.preventRightClick },
      { icon: <Shield className="w-3 h-3" />, label: 'Dev Tools Blocked', active: !!securityConfig.preventDevTools },
      { icon: <AlertTriangle className="w-3 h-3" />, label: 'Refresh Blocked', active: !!securityConfig.preventRefresh },
      { icon: <AlertTriangle className="w-3 h-3" />, label: 'Browser Close Warning', active: !!securityConfig.preventBrowserClose },
    ].filter(i => i.active);

    // Face verification gate (shown after security modal agreement when enableFaceVerification is true)
    if (showFaceVerification) return (
        <>
            <ToastContainer position="top-right" />
            <FaceVerificationGate
                isOpen={true}
                onVerified={() => { setShowFaceVerification(false); beginAssessment(); }}
                onCancel={() => { setShowFaceVerification(false); if (onBack) onBack(); else if (onCloseExercise) onCloseExercise(); }}
            />
        </>
    );

    if (showSecurityModal) return (
        <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <ToastContainer position="top-right" />
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-7 max-sm:p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <div className="text-lg font-bold text-gray-900">Assessment Security</div>
                <div className="text-xs text-gray-500">Review restrictions before starting the SQL assessment</div>
              </div>
            </div>
            {secItems.length > 0 ? (
              <div className="bg-gray-50 rounded-xl p-4 mb-5">
                <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Active Restrictions</div>
                <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-2">
                  {secItems.map((it, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm text-gray-700 font-medium">
                      <span className="text-indigo-500">{it.icon}</span>{it.label}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-green-50 rounded-xl p-4 mb-5 text-sm text-green-700 font-medium">
                No special security restrictions for this assessment.
              </div>
            )}
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-5 text-xs text-amber-800">
              By starting you agree to comply with all security measures. Violations may result in automatic submission.
            </div>
            <div className="flex gap-3">
              <button onClick={() => { setShowSecurityModal(false); if (onBack) onBack(); else if (onCloseExercise) onCloseExercise(); }}
                className="flex-1 py-2.5 px-4 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50">
                Cancel
              </button>
              <button onClick={() => {
                setShowSecurityModal(false);
                if (securityConfig.enableFaceVerification) {
                  setShowFaceVerification(true);
                } else {
                  beginAssessment();
                }
              }}
                className="flex-2 py-2.5 px-5 rounded-lg bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" /> Start Assessment
              </button>
            </div>
          </div>
        </div>
    );

    return (
        <div
            ref={containerRef}
            className={`w-full h-screen max-lg:h-[100dvh] flex flex-col transition-colors duration-200 ${currentTheme === 'dark'
                ? 'bg-gray-900 text-white dark-theme'
                : 'bg-white text-gray-900 light-theme'
                }`}
        >
            {/* Recovery banner — hidden in embedded mode. */}
            {!embedded && <ConnectionStatusBanner netStatus={attemptSession.netStatus} queueCount={attemptSession.queueCount} />}
            <ToastContainer
                position="bottom-right"
                autoClose={3000}
                theme={currentTheme === 'light' ? 'light' : 'dark'}
                toastStyle={{
                    backgroundColor: currentTheme === 'dark' ? '#1f2937' : '#f9fafb',
                    color: currentTheme === 'dark' ? 'white' : '#374151',
                    border: `1px solid ${currentTheme === 'dark' ? '#374151' : '#e5e7eb'}`
                }}
            />

            {/* Live camera preview — visible while face verification is enabled */}
            <LiveCameraPreview
                isActive={assessmentActive && securityAgreed && !!securityConfig.enableFaceVerification}
                corner="bottom-left"
            />

            {/* Live Screen Monitoring — standalone SQL (parent owns it in section mode).
                Only active when proctoring screen recording is ON: live monitoring shares the
                same getDisplayMedia stream, so if recording is OFF we must NOT prompt for it. */}
            <ScreenShareGuard
                assessmentId={exerciseData?._id ? String(exerciseData._id) : ""}
                active={!embedded && assessmentActive && securityAgreed && !!securityConfig.screenRecordingEnabled}
                courseId={courseId}
                waitForSharedStream={!!securityConfig.screenRecordingEnabled}
            />

            {/* Proctor → student messaging is now a header bell (see Top Navigation Bar). */}

            {/* Top Navigation Bar */}
            <div className={`flex items-center justify-between px-3 py-2 border-b transition-colors max-lg:flex-wrap max-lg:gap-2 ${currentTheme === 'dark'
                ? 'border-gray-700 bg-gray-800'
                : 'border-gray-300 bg-gray-100'
                }`}>
                <div className="flex items-center gap-2 max-sm:flex-wrap max-sm:min-w-0">
                    <button
                        onClick={onBack}
                        className={`p-1.5 rounded hover:scale-110 transition-all max-sm:p-2 ${currentTheme === 'dark'
                            ? 'hover:bg-gray-700 text-gray-400'
                            : 'hover:bg-gray-200 text-gray-600'
                            }`}
                        title="Back"
                    >
                        <ArrowLeft className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setShowHistory(!showHistory)}
                            className={`p-1.5 rounded hover:scale-110 transition-all max-sm:p-2 ${currentTheme === 'dark'
                                ? 'hover:bg-gray-700 text-gray-400'
                                : 'hover:bg-gray-200 text-gray-600'
                                }`}
                            title={showHistory ? "Hide History" : "Show History"}
                        >
                            <History className="w-4 h-4" />
                        </button>
                        <button
                            onClick={() => setLayout(layout === 'horizontal' ? 'vertical' : 'horizontal')}
                            className={`p-1.5 rounded hover:scale-110 transition-all max-lg:hidden ${currentTheme === 'dark'
                                ? 'hover:bg-gray-700 text-gray-400'
                                : 'hover:bg-gray-200 text-gray-600'
                                }`}
                            title="Toggle Layout"
                        >
                            {layout === 'horizontal' ? <SplitSquareHorizontal className="w-4 h-4" /> : <SplitSquareVertical className="w-4 h-4" />}
                        </button>

                        <div className="ml-2">
                        </div>
                    </div>

                    <div className="flex items-center gap-2 ml-4 max-sm:ml-0 max-sm:min-w-0">
                        <span className={`text-xs ${currentTheme === 'dark' ? 'text-gray-400' : 'text-gray-600'}`}>Database:</span>
                        <span
                            className={`text-xs border rounded px-2 py-1 max-sm:py-1.5 ${currentTheme === 'dark'
                                ? 'border-gray-600 bg-gray-700 text-gray-300'
                                : 'border-gray-300 bg-white text-gray-900'
                                }`}
                            title="Every run starts from a fresh database"
                        >
                            {ENGINE_LABEL[engine]}
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-2 max-lg:flex-wrap max-lg:ml-auto max-sm:ml-0">
                    {/* Proctor message notification (ephemeral, test-only) — standalone only */}
                    {!embedded && (
                        <TestMessageBell assessmentId={exerciseData?._id ? String(exerciseData._id) : ""} />
                    )}
                    <button
                        onClick={loadPreviousSubmission}
                        disabled={isLoadingPrevious}
                        className={`px-3 py-1 text-xs rounded flex items-center gap-1 hover:scale-105 transition-all ${currentTheme === 'dark'
                            ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                            : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                            } disabled:opacity-50 disabled:cursor-not-allowed`}
                        title="Load Previous Submission"
                    >
                        {isLoadingPrevious ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <History className="w-3.5 h-3.5" />}
                        {isLoadingPrevious ? 'Loading...' : 'Load Previous'}
                    </button>

                    <button
                        onClick={clearResults}
                        className={`px-3 py-1 text-xs rounded flex items-center gap-1 hover:scale-105 transition-all ${currentTheme === 'dark'
                            ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                            : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                            }`}
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Clear Results
                    </button>

                    <button
                        onClick={runQuery}
                        disabled={isRunning}
                        className="px-3 py-1 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1 hover:scale-105 transition-all"
                    >
                        {isRunning ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <Play className="w-3.5 h-3.5" />
                        )}
                        Run Query
                    </button>

                    <button
                        onClick={runAllQueries}
                        disabled={isRunning}
                        className={`px-3 py-1 text-xs rounded flex items-center gap-1 hover:scale-105 transition-all ${currentTheme === 'dark'
                            ? 'bg-purple-700 hover:bg-purple-600 text-white'
                            : 'bg-purple-600 hover:bg-purple-700 text-white'
                            } disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                        <Play className="w-3.5 h-3.5" />
                        Run All
                    </button>
                    <button
                        onClick={handleSubmit}
                        disabled={isSubmitting || isSubmitDisabled()}
                        className={`px-3 py-1 text-xs rounded flex items-center gap-1 hover:scale-105 transition-all ${isSubmitDisabled()
                            ? 'bg-gray-400 cursor-not-allowed text-gray-700 opacity-50'
                            : 'bg-green-600 hover:bg-green-700 text-white'
                            } ${isSubmitting ? 'opacity-50 cursor-wait' : ''}`}
                        title={isSubmitDisabled() ? `Maximum attempts reached (${Math.max(previousAttempts, userAttempts[currentQuestion._id] || 0)}/${exerciseData?.questionBehavior?.maxAttempts})` : 'Submit your answer'}
                    >
                        {isSubmitting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <CheckCircle className="w-3.5 h-3.5" />
                        )}
                        {isSubmitDisabled() ? 'Max Attempts Reached' : (embedded ? 'Submit Answer' : 'Submit')}
                    </button>
                </div>
            </div>

            {/* Main Content Area — phones: one scroll column (question →
                navigator bar → editor → results); lg+: unchanged split. */}
            <div className="flex-1 flex overflow-hidden max-lg:relative max-lg:flex-col max-lg:overflow-y-auto">
                {/* Question Panel - Wider */}
                <div className={`${isQuestionCollapsed ? 'w-12 max-lg:h-11' : 'w-[35%] lg:min-w-[400px] max-lg:h-[45dvh]'} border-r flex-shrink-0 transition-all duration-300 max-lg:w-full max-lg:border-r-0 max-lg:border-b`}>
                    <QuestionPanel
                        question={currentQuestion}
                        currentQuestionIndex={currentQuestionIndex}
                        totalQuestions={questions.length}
                        onPrevious={handlePreviousQuestion}
                        onNext={handleNextQuestion}
                        allowPrevAtStart={!!onCrossPrev}
                        allowNextAtEnd={!!onCrossNext}
                        userAttempts={Math.max(
                            userAttempts[currentQuestion._id] || 0,
                            previousAttempts
                        )}
                        maxAttempts={exerciseData?.questionBehavior?.maxAttempts || 3}
                        attemptLimitEnabled={exerciseData?.questionBehavior?.attemptLimitEnabled || false}
                        onToggleCollapse={toggleQuestionPanel}
                        isCollapsed={isQuestionCollapsed}
                        theme={currentTheme}
                    />
                </div>

                {/* Navigator - Always render, component handles visibility internally */}
                <div className={`${showNavigator ? 'w-64 max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-[min(16rem,85vw)] max-lg:shadow-2xl max-md:inset-0 max-md:w-full' : 'w-12 max-lg:w-full max-lg:h-11 max-lg:border-r-0 max-lg:border-b'} border-r flex-shrink-0 transition-all duration-300`}>
                    <SchemaNavigator
                        schema={lastSchema}
                        engine={engine}
                        onPickTable={handlePickTable}
                        isVisible={showNavigator}
                        onToggleVisibility={() => setShowNavigator(!showNavigator)}
                        theme={currentTheme}
                    />
                </div>

                {/* Editor and Results Area */}
                <div className={`flex-1 flex ${layout === 'horizontal' ? 'flex-col' : 'flex-row'} max-lg:min-w-0 max-lg:flex-col max-lg:flex-none max-lg:h-[85dvh] max-lg:min-h-[480px]`}>
                    <div className={`${layout === 'horizontal' ? 'h-1/2' : 'w-1/2'} flex flex-col max-lg:min-w-0 max-lg:w-full max-lg:h-1/2`}>
                        <QueryTabManager
                            tabs={queryTabs}
                            activeTab={activeTab}
                            onTabClick={handleTabChange}
                            onNewTab={handleNewTab}
                            onCloseTab={handleCloseTab}
                            onRenameTab={handleRenameTab}
                            theme={currentTheme}
                        />

                        <div className="flex-1">
                            {queryTabs.map(tab => (
                                <div
                                    key={tab.id}
                                    className={`h-full ${activeTab === tab.id ? 'block' : 'hidden'}`}
                                >
                                    <MonacoEditor
                                        height="100%"
                                        language={editorLanguageOf(engine)}
                                        value={tab.query}
                                        onChange={(value) => handleQueryChange(tab.id, value || '')}
                                        onMount={(editor) => {
                                            editorRefs.current[tab.id] = editor
                                        }}
                                        theme={currentTheme === 'dark' ? 'vs-dark' : 'vs'}
                                        options={{
                                            minimap: { enabled: true },
                                            fontSize: 12,
                                            wordWrap: 'on',
                                            automaticLayout: true,
                                            suggestOnTriggerCharacters: true,
                                            quickSuggestions: true,
                                            parameterHints: { enabled: true },
                                            scrollBeyondLastLine: false,
                                            folding: true,
                                            lineNumbers: 'on',
                                            formatOnPaste: true,
                                            formatOnType: true,
                                            autoClosingBrackets: 'always',
                                            autoClosingQuotes: 'always'
                                        }}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className={`${layout === 'horizontal' ? 'h-1/2 border-t' : 'w-1/2 border-l'} transition-colors max-lg:min-w-0 max-lg:w-full max-lg:h-1/2 max-lg:border-l-0 max-lg:border-t ${currentTheme === 'dark' ? 'border-gray-700' : 'border-gray-300'
                        }`}>
                        <div className={`h-full overflow-auto ${currentTheme === 'dark' ? 'bg-gray-900' : 'bg-white'}`}>
                            <DbResultsView
                                result={queryResults[activeTab] ?? null}
                                engine={engine}
                                running={runningTab === activeTab}
                            />
                        </div>
                    </div>
                </div>

                {/* History Panel */}
                {showHistory && (
                    <div className="w-80 border-l flex-shrink-0 transition-colors max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:h-[60dvh] max-lg:w-full max-lg:shadow-2xl max-lg:border-l-0 max-lg:border-t">
                        <QueryHistoryPanel
                            history={queryHistory}
                            onSelectQuery={(query) => {
                                const tab = queryTabs.find(t => t.id === activeTab)
                                if (tab) {
                                    handleQueryChange(activeTab, query)
                                }
                            }}
                            onClearHistory={clearHistory}
                            theme={currentTheme}
                        />
                    </div>
                )}
            </div>

            {/* Status Bar */}
            <div className={`px-3 py-1.5 border-t text-xs flex items-center justify-between transition-colors max-lg:flex-wrap max-lg:gap-x-4 max-lg:gap-y-1 ${currentTheme === 'dark'
                ? 'border-gray-700 bg-gray-800 text-gray-400'
                : 'border-gray-300 bg-gray-100 text-gray-600'
                }`}>
                <div className="flex items-center gap-4 max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-1 max-lg:min-w-0">
                    <span>{isRunning ? 'Executing...' : isSubmitting ? 'Submitting...' : 'Ready'}</span>
                    <span className="max-sm:hidden">
                        Database: {ENGINE_LABEL[engine]}{lastSchema ? ` (${schemaTableCount(lastSchema)} ${engine === 'mongodb' ? 'collections' : 'tables'})` : ''}
                    </span>
                    <span className="max-sm:hidden">Tab: {queryTabs.find(t => t.id === activeTab)?.name}</span>
                    <span>Question: {currentQuestionIndex + 1}/{questions.length}</span>
                </div>
                <div className="flex items-center gap-4 max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-1">
                    <span className="max-md:hidden">Query History: {queryHistory.length} items</span>
                    <span className="max-md:hidden">Total Tabs: {queryTabs.length}</span>
                    <span>
                        Attempts: {Math.max(
                            previousAttempts,
                            userAttempts[currentQuestion._id] || 0
                        )}/{exerciseData?.questionBehavior?.maxAttempts || 3}
                    </span>
                    {isSubmitDisabled() && (
                        <span className="text-red-500 font-medium">Max Attempts Reached</span>
                    )}
                </div>
            </div>

            {/* Toast Notifications */}
            <div className="fixed top-4 right-4 max-sm:left-4 z-50 flex flex-col gap-2">
                {toasts.map((toast) => (
                    <div
                        key={toast.id}
                        className={`flex items-start gap-3 p-4 rounded-lg shadow-lg max-w-sm transition-all duration-300 ${toast.type === 'success'
                            ? 'bg-green-50 border border-green-200 text-green-800'
                            : toast.type === 'error'
                                ? 'bg-red-50 border border-red-200 text-red-800'
                                : toast.type === 'warning'
                                    ? 'bg-yellow-50 border border-yellow-200 text-yellow-800'
                                    : 'bg-blue-50 border border-blue-200 text-blue-800'
                            }`}
                    >
                        <div className={`flex-shrink-0 ${toast.type === 'success'
                            ? 'text-green-500'
                            : toast.type === 'error'
                                ? 'text-red-500'
                                : toast.type === 'warning'
                                    ? 'text-yellow-500'
                                    : 'text-blue-500'
                            }`}>
                            {toast.type === 'success' ? <CheckCircle className="w-5 h-5" /> :
                                toast.type === 'error' ? <XCircle className="w-5 h-5" /> :
                                    toast.type === 'warning' ? <AlertTriangle className="w-5 h-5" /> :
                                        <AlertTriangle className="w-5 h-5" />}
                        </div>
                        <div className="flex-1 min-w-0">
                            <h4 className="text-sm font-semibold mb-1">{toast.title}</h4>
                            <p className="text-xs">{toast.message}</p>
                        </div>
                        <button
                            onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
                            className="flex-shrink-0 text-gray-400 hover:text-gray-600 transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                ))}
            </div>
        </div>
    )
}
