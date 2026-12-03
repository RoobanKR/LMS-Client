// SqlEditor.tsx — database questions in the combined exercise page.
//
// Runs on a real MySQL / PostgreSQL / MongoDB server through the LMS API
// (components/dbCompiler.ts). Every Run gets a fresh database of its own: the
// question's setup script (none: an empty database) and then the script, so
// runs never leak into each other and running the same script twice never
// says "already exists". A question that builds on the earlier ones first
// replays the student's own work on them. This replaced the in-browser SQL
// emulator (EnhancedDatabaseManager).
"use client";

import { useState, useEffect, useCallback, useRef } from "react"
import {
    Play, RotateCcw, CheckCircle, X, Search, AlertTriangle,
    XCircle, ArrowLeft, Plus, RefreshCw, History, ChevronLeft,
    ChevronRight, HelpCircle, Database, Table, Loader2,
    ChevronDown, ChevronRight as ChevronRightIcon, Sidebar, SidebarClose,
    Maximize2, Minimize2, SplitSquareHorizontal, SplitSquareVertical,
    Download, Upload, Eye, EyeOff, Filter, FileText, Code,
    Copy, Save, Trash2, Edit, Settings, MoreVertical, Zap,
    Target, Award, Crown, Flame, Sparkles, Brain, Cpu,
    BarChart3, PieChart, LineChart, Clock, Calendar,
    User, Users, Shield, ShieldCheck, Key, Lock,
    Cloud, CloudUpload, CloudDownload, Wifi, Signal,
    Battery, BatteryCharging, Power, Volume2, Bell,
    MessageSquare, Mail, Phone, Video, Camera,
    Home, Building, MapPin, Navigation, Compass,
    Star, Heart, ThumbsUp, Award as AwardIcon,
    Trophy, Medal, Flag, Target as TargetIcon,
    PanelLeft, PanelRight, PanelLeftClose, PanelRightClose,
    Palette, Type, Layout, ZapOff,
    File, Folder, FolderOpen, FileCode, DatabaseIcon,
    BookOpen, Info, ChevronUp, Menu, Check,
    AlertCircle as AlertCircleIcon
} from "lucide-react"
import dynamic from 'next/dynamic'
import { toast, ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import {
    engineForExercise, editorLanguageOf, ENGINE_LABEL, runDbScript, summarizeRun, schemaProbe, placeholderOf,
    rememberRun, earlierRuns,
} from '@/app/lms/pages/courses/coursesdetailedview/components/dbCompiler'
import type { DbEngine, DbRunContext, DbRunResponse, DbSchema } from '@/app/lms/pages/courses/coursesdetailedview/components/dbCompiler'
import { DbResultsView, DbSchemaPanel } from '@/app/lms/pages/courses/coursesdetailedview/components/DbResultsView'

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
    result?: DbRunResponse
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
    description: string
    difficulty?: 'easy' | 'medium' | 'hard'
    points?: number
    expectedResult?: string
    hint?: string
    solution?: string
    example?: string
    constraints?: string[]
    exampleResult?: string
    hintCode?: string
    /** Builds the question's tables on the fresh database before every run. */
    setupScript?: string
    /** 'mysql' | 'postgresql' | 'mongodb' — else the exercise's languages decide. */
    databaseType?: string
}

interface SqlEditorProps {
    initialQuery?: string
    theme?: "light" | "dark" | "auto"
    showSubmitButton?: boolean
    submitLabel?: string
    showDatabaseControls?: boolean
    readOnly?: boolean
    onQueryChange?: (query: string) => void
    onQueryRun?: (result: any) => void
    onSubmit?: (query: string, result: any) => void | Promise<void>
    registerSubmit?: (fn: () => void | Promise<void>) => void
    
    // Question-related props for sidebar
    question?: QuestionType
    currentQuestionIndex?: number
    totalQuestions?: number
    userAttempts?: number
    maxAttempts?: number
    attemptLimitEnabled?: boolean
    
    // New props for exercise functionality
    exercise?: any
    defaultQuestions?: any[]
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
    initialQuestionIdx?: number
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

// Question Sidebar Component - Exactly like FrontendQuestion
const QuestionSidebar = ({
    question,
    currentQuestionIndex,
    totalQuestions,
    userAttempts,
    maxAttempts,
    attemptLimitEnabled,
    onToggleCollapse,
    isCollapsed,
    theme = "light",
    engineLabel = "SQL"
}: {
    question: QuestionType
    currentQuestionIndex: number
    totalQuestions: number
    userAttempts: number
    maxAttempts: number
    attemptLimitEnabled: boolean
    onToggleCollapse: () => void
    isCollapsed: boolean
    theme?: "light" | "dark"
    engineLabel?: string
}) => {
    const [showHint, setShowHint] = useState(false)
    const [showSolution, setShowSolution] = useState(false)
    const [showExample, setShowExample] = useState(false)

    const colors = theme === 'light' ? {
        background: '#f8f9fa',
        border: '#dee2e6',
        text: '#212529',
        textSecondary: '#6c757d',
        primary: '#007acc',
        success: '#28a745',
        warning: '#ffc107',
        error: '#dc3545',
        info: '#17a2b8'
    } : {
        background: '#252526',
        border: '#3e3e42',
        text: '#e9ecef',
        textSecondary: '#adb5bd',
        primary: '#007acc',
        success: '#28a745',
        warning: '#ffc107',
        error: '#dc3545',
        info: '#17a2b8'
    };

    if (isCollapsed) {
        return (
            <div className={`h-full flex flex-col items-center justify-center border-r transition-all duration-300 ${theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-gray-100 border-gray-300'}`}>
                <button
                    onClick={onToggleCollapse}
                    className={`p-3 rounded hover:scale-110 transition-all ${theme === 'dark' ? 'hover:bg-gray-700 text-gray-400' : 'hover:bg-gray-200 text-gray-600'}`}
                    title="Expand Question Panel"
                >
                    <ChevronRight className="w-5 h-5" />
                </button>
                <div className="mt-4 transform -rotate-90 whitespace-nowrap text-xs font-medium">
                    Q{currentQuestionIndex + 1}/{totalQuestions}
                </div>
            </div>
        )
    }

    return (
        <div className={`h-full flex flex-col transition-all duration-300 ${theme === 'dark' ? 'bg-gray-800' : 'bg-gray-50'} border-r ${theme === 'dark' ? 'border-gray-700' : 'border-gray-300'}`}>
            {/* Header */}
            <div className={`p-3 border-b flex items-center justify-between ${theme === 'dark' ? 'border-gray-700 bg-gray-900' : 'border-gray-200 bg-white'}`}>
                <div className="flex items-center gap-2">
                    <button
                        onClick={onToggleCollapse}
                        className={`p-1.5 rounded hover:scale-110 transition-all ${theme === 'dark' ? 'hover:bg-gray-700 text-gray-400' : 'hover:bg-gray-200 text-gray-600'}`}
                        title="Collapse Question Panel"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-2">
                        <BookOpen size={16} style={{ color: colors.primary }} />
                        <h3 className={`text-sm font-semibold ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
                            Question {currentQuestionIndex + 1}
                        </h3>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {question.difficulty && (
                        <span className={`px-2 py-1 text-xs rounded ${question.difficulty === 'easy'
                            ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                            : question.difficulty === 'medium'
                                ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                                : 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                            }`}>
                            {question.difficulty}
                        </span>
                    )}
                    {attemptLimitEnabled && (
                        <span className={`text-xs px-2 py-1 rounded ${theme === 'dark' ? 'bg-gray-700 text-gray-300' : 'bg-gray-200 text-gray-700'}`}>
                            Attempts: {userAttempts}/{maxAttempts}
                        </span>
                    )}
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-4">
                <div className="space-y-4">
                    {/* Title */}
                    <div>
                        <h4 className={`text-sm font-medium mb-3 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
                            {question.title}
                        </h4>
                    </div>

                    {/* Description */}
                    <div>
                        <h4 className="text-sm font-medium mb-2 flex items-center gap-2" style={{ color: colors.text }}>
                            <HelpCircle size={14} />
                            Description
                        </h4>
                        <div 
                            className={`text-sm whitespace-pre-wrap p-3 rounded border ${theme === 'dark' ? 'text-gray-300' : 'text-gray-700'}`}
                            style={{ 
                                backgroundColor: theme === 'light' ? '#f8f9fa' : '#2d2d2d',
                                borderColor: colors.border
                            }}
                        >
                            {typeof question.description === "string" ? question.description : (question.description as any)?.text || ""}
                        </div>
                    </div>

                    {/* Example */}
                    {question.example && (
                        <div>
                            <button
                                onClick={() => setShowExample(!showExample)}
                                className={`flex items-center gap-2 w-full p-2 rounded text-sm ${theme === 'dark' ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-100 hover:bg-gray-200'}`}
                            >
                                <Code size={14} className={theme === 'dark' ? 'text-purple-400' : 'text-purple-600'} />
                                <span className={`font-medium ${theme === 'dark' ? 'text-purple-400' : 'text-purple-600'}`}>
                                    Example {showExample ? '▼' : '▶'}
                                </span>
                            </button>
                            {showExample && (
                                <div className={`mt-1 p-3 rounded border ${theme === 'dark' ? 'bg-gray-700 border-gray-600' : 'bg-purple-50 border-purple-200'}`}>
                                    <pre className="whitespace-pre-wrap font-mono text-xs" style={{ color: theme === 'dark' ? '#cccccc' : '#333333' }}>
                                        {question.example}
                                    </pre>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Hint */}
                    {question.hint && (
                        <div>
                            <button
                                onClick={() => setShowHint(!showHint)}
                                className={`flex items-center gap-2 w-full p-2 rounded text-sm ${theme === 'dark' ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-100 hover:bg-gray-200'}`}
                            >
                                <HelpCircle size={14} className={theme === 'dark' ? 'text-yellow-400' : 'text-yellow-600'} />
                                <span className={`font-medium ${theme === 'dark' ? 'text-yellow-400' : 'text-yellow-600'}`}>
                                    Hint {showHint ? '▼' : '▶'}
                                </span>
                            </button>
                            {showHint && (
                                <div className={`mt-1 p-3 rounded border ${theme === 'dark' ? 'bg-gray-700 border-gray-600 text-gray-300' : 'bg-yellow-50 border-yellow-200 text-yellow-800'}`}>
                                    <p className="text-xs whitespace-pre-wrap">{question.hint}</p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Solution */}
                    {question.solution && (
                        <div>
                            <button
                                onClick={() => setShowSolution(!showSolution)}
                                className={`flex items-center gap-2 w-full p-2 rounded text-sm ${theme === 'dark' ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-100 hover:bg-gray-200'}`}
                            >
                                <CheckCircle size={14} className={theme === 'dark' ? 'text-green-400' : 'text-green-600'} />
                                <span className={`font-medium ${theme === 'dark' ? 'text-green-400' : 'text-green-600'}`}>
                                    Solution {showSolution ? '▼' : '▶'}
                                </span>
                            </button>
                            {showSolution && (
                                <div className={`mt-1 p-3 rounded border ${theme === 'dark' ? 'bg-gray-700 border-gray-600' : 'bg-green-50 border-green-200'}`}>
                                    <pre className="whitespace-pre-wrap font-mono text-xs" style={{ color: theme === 'dark' ? '#cccccc' : '#333333' }}>
                                        {question.solution}
                                    </pre>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Expected Result */}
                    {question.expectedResult && (
                        <div className={`p-3 rounded border ${theme === 'dark' ? 'bg-gray-700 border-gray-600' : 'bg-blue-50 border-blue-200'}`}>
                            <div className="flex items-center gap-2 mb-2">
                                <Target size={12} className={theme === 'dark' ? 'text-blue-400' : 'text-blue-600'} />
                                <span className={`text-xs font-medium ${theme === 'dark' ? 'text-blue-400' : 'text-blue-600'}`}>
                                    Expected Result
                                </span>
                            </div>
                            <p className={`text-xs ${theme === 'dark' ? 'text-gray-300' : 'text-blue-700'}`}>
                                {question.expectedResult}
                            </p>
                        </div>
                    )}

                    {/* Constraints */}
                    {question.constraints && question.constraints.length > 0 && (
                        <div>
                            <h4 className="text-sm font-medium mb-2" style={{ color: colors.text }}>
                                Requirements
                            </h4>
                            <ul className="space-y-1">
                                {question.constraints.map((constraint: string, idx: number) => (
                                    <li key={idx} className="flex items-start gap-2 text-sm" style={{ color: colors.text }}>
                                        <span className="text-green-500 mt-0.5">•</span>
                                        <span>{constraint}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Tips Section */}
                 
                </div>
            </div>

            {/* Footer */}
            <div className={`p-3 border-t text-xs ${theme === 'dark' ? 'border-gray-700 bg-gray-900' : 'border-gray-200 bg-white'}`}>
                <div className="flex items-center justify-between">
                    <span className={theme === 'dark' ? 'text-gray-400' : 'text-gray-600'}>
                        Q{currentQuestionIndex + 1} of {totalQuestions}
                    </span>
                    <span className={`px-2 py-1 rounded ${theme === 'dark' ? 'bg-blue-900/30 text-blue-400' : 'bg-blue-100 text-blue-800'}`}>
                        {engineLabel} Question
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
                            className="flex items-center gap-1.5 px-3 py-2 text-sm min-w-[120px] max-w-[200px] hover:scale-[1.02] transition-all"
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
                            className={`p-1 rounded mr-1 hover:scale-110 transition-all ${theme === 'dark'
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

// Main Component — the question, the tables, the query tabs and the results
// of the last run on a real database.
export default function SqlEditor({
    initialQuery,
    theme = "light",
    showSubmitButton = true,
    submitLabel = "Submit Question",
    showDatabaseControls = true,
    readOnly = false,
    onQueryChange,
    onQueryRun,
    onSubmit,

    // Question-related props
    question,
    currentQuestionIndex = 0,
    totalQuestions = 1,
    userAttempts = 0,
    maxAttempts = 3,
    attemptLimitEnabled = false,

    // The exercise's languages pick the engine when the question has none
    exercise,
    registerSubmit,

    // Where the question sits — lets a question that builds on the earlier
    // ones continue from the student's own answers to them.
    courseId,
    nodeId,
    nodeType,
    category,
    subcategory,
}: SqlEditorProps) {
    // Which real database every run uses, and what it starts with: the
    // question's setup script, or (none) an empty database.
    const engine: DbEngine = engineForExercise(exercise, question)
    const setup = question?.setupScript || ''
    const baseContext: DbRunContext = {
        courseId, exerciseId: exercise?._id, questionId: question?._id, nodeId, nodeType, category, subcategory,
    }
    // The earlier questions' last runs (kept in this browser) travel with each
    // run, so running Q1 is enough for Q2 to continue from it.
    const runContext = (): DbRunContext => {
        const all: any[] = Array.isArray(exercise?.questions) ? exercise.questions : []
        const at = all.findIndex((q) => q?._id === question?._id)
        return { ...baseContext, earlier: earlierRuns(baseContext, (at > 0 ? all.slice(0, at) : []).map((q) => q?._id)) }
    }
    // Past the first question, with no setup of its own, a question may
    // continue from the earlier ones: its tables come from the server.
    const mayContinue = currentQuestionIndex > 0 && !setup.trim()
    const startQuery = initialQuery ?? placeholderOf(engine)
    const currentTheme: "light" | "dark" = theme === "dark" ? "dark" : "light"

    const [queryTabs, setQueryTabs] = useState<QueryTab[]>([
        {
            id: 'tab-1',
            name: 'Query 1',
            query: startQuery,
            isDirty: false
        }
    ])
    const [activeTab, setActiveTab] = useState('tab-1')
    const [queryResults, setQueryResults] = useState<Record<string, DbRunResponse>>({})
    const [queryHistory, setQueryHistory] = useState<QueryHistoryItem[]>([])
    // Databases / tables as the last run left them (before the first Run: the setup's).
    const [schema, setSchema] = useState<DbSchema | null>(null)
    const [isRunning, setIsRunning] = useState(false)
    const [showHistory, setShowHistory] = useState(false)
    const [showQuestionSidebar, setShowQuestionSidebar] = useState(true) // Collapsible sidebar like FrontendQuestion
    const [showDatabaseSidebar, setShowDatabaseSidebar] = useState(true) // Tables sidebar
    const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal')
    const [toasts, setToasts] = useState<ToastNotification[]>([])

    const editorRefs = useRef<Record<string, any>>({})
    const containerRef = useRef<HTMLDivElement>(null)

    // Show the question's tables before the first Run: a cheap probe on a
    // fresh database (setup only). Quietly skipped when it fails.
    useEffect(() => {
        if (!showDatabaseControls) return
        let alive = true
        runDbScript({ engine, script: schemaProbe(engine), setup, context: mayContinue ? runContext() : null }).then((r) => {
            if (alive && r.ok && r.schema) setSchema((prev) => prev ?? r.schema ?? null)
        })
        return () => { alive = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [engine, setup, showDatabaseControls, mayContinue, question?._id])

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

        // Call the parent onQueryChange if provided
        if (onQueryChange && tabId === activeTab) {
            onQueryChange(query)
        }
    }

    // One run: a fresh database, the setup, then this script. Never throws.
    const execute = async (script: string): Promise<DbRunResponse> => {
        const result = await runDbScript({ engine, script, setup, context: runContext() })
        // The questions after this one continue from what it just ran.
        if (result.ok && !result.setupError) rememberRun(baseContext, script)
        if (result.schema) setSchema(result.schema)
        const summary = summarizeRun(result)
        const lastRows = [...result.results].reverse().find(r => r.kind === 'rows')
        setQueryHistory(prev => [{
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            query: script,
            result: summary.text,
            timestamp: new Date(),
            success: summary.ok,
            executionTime: result.timing?.runMs ?? 0,
            rowCount: lastRows?.rowCount,
        }, ...prev].slice(0, 100))
        return result
    }

    const storeResult = (tabId: string, result: DbRunResponse) => {
        setQueryResults(prev => ({ ...prev, [tabId]: result }))
        setQueryTabs(tabs => tabs.map(t => (t.id === tabId ? { ...t, isDirty: false, result } : t)))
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

        setIsRunning(true)
        try {
            const result = await execute(tab.query)
            storeResult(tab.id, result)
            onQueryRun?.(result)
            const summary = summarizeRun(result)
            showToast({
                type: summary.ok ? 'success' : 'error',
                title: summary.ok ? 'Query Executed' : 'Query Failed',
                message: summary.text,
                duration: summary.ok ? 3000 : 5000
            })
        } finally {
            setIsRunning(false)
        }
    }

    // Every tab with a script, one after another — each on its own fresh database.
    const runAllQueries = async () => {
        const tabs = queryTabs.filter(t => t.query.trim())
        if (tabs.length === 0) {
            showToast({ type: 'warning', title: 'Empty Query', message: 'Please write a query first', duration: 3000 })
            return
        }
        setIsRunning(true)
        try {
            let failed = 0
            for (const tab of tabs) {
                setActiveTab(tab.id)
                const result = await execute(tab.query)
                if (!summarizeRun(result).ok) failed++
                storeResult(tab.id, result)
            }
            showToast({
                type: failed ? 'warning' : 'success',
                title: 'All Queries Executed',
                message: `Ran ${tabs.length} tab(s)${failed ? `, ${failed} with errors` : ''}`,
                duration: 3000
            })
        } finally {
            setIsRunning(false)
        }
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

    // Submit the active tab's script. The server runs it (and the trainer's
    // solution) on a fresh database itself, so nothing has to run first.
    const handleSubmit = async () => {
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

        if (onSubmit) {
            await onSubmit(tab.query, queryResults[tab.id] ?? null)
        } else {
            showToast({
                type: 'success',
                title: 'Submitted',
                message: 'Query submitted successfully!',
                duration: 3000
            })
        }
    }

    // Expose submit to parent (combined page bottom-bar "Submit Question")
    useEffect(() => {
        registerSubmit?.(handleSubmit)
    })

    // A click on a table in the Tables panel adds a query for it.
    const handlePickTable = (table: string) => {
        const tab = queryTabs.find(t => t.id === activeTab)
        if (!tab || readOnly) return
        const snippet = engine === 'mongodb'
            ? `${/^[A-Za-z_$][\w$]*$/.test(table) ? `db.${table}` : `db.getCollection(${JSON.stringify(table)})`}.find().limit(10)`
            : `SELECT * FROM ${table} LIMIT 10;`
        handleQueryChange(activeTab, tab.query + (tab.query && !tab.query.endsWith('\n') ? '\n' : '') + snippet)
    }

    return (
        <div
            ref={containerRef}
            className={`w-full h-full flex flex-col transition-colors duration-200 ${currentTheme === 'dark'
                ? 'bg-gray-900 text-white'
                : 'bg-white text-gray-900'
                }`}
        >
            {/* Toast Notifications */}
            <div className="fixed top-4 right-4 z-50 flex flex-col gap-2">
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

            {/* Top Navigation Bar */}
            <div className={`flex items-center justify-between px-3 py-2 border-b transition-colors ${currentTheme === 'dark'
                ? 'border-gray-700 bg-gray-800'
                : 'border-gray-300 bg-gray-100'
                }`}>
                <div className="flex items-center gap-2">
                    {/* Question Sidebar Toggle */}
                    <button
                        onClick={() => setShowQuestionSidebar(!showQuestionSidebar)}
                        className={`p-1.5 rounded hover:scale-110 transition-all ${currentTheme === 'dark'
                            ? 'hover:bg-gray-700 text-gray-400'
                            : 'hover:bg-gray-200 text-gray-600'
                            }`}
                        title={showQuestionSidebar ? "Hide Question Panel" : "Show Question Panel"}
                    >
                        {showQuestionSidebar ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>

                    {/* Tables Sidebar Toggle */}
                    <button
                        onClick={() => setShowDatabaseSidebar(!showDatabaseSidebar)}
                        className={`p-1.5 rounded hover:scale-110 transition-all ${currentTheme === 'dark'
                            ? 'hover:bg-gray-700 text-gray-400'
                            : 'hover:bg-gray-200 text-gray-600'
                            }`}
                        title={showDatabaseSidebar ? "Hide Tables" : "Show Tables"}
                    >
                        {showDatabaseSidebar ? <Database className="w-4 h-4" /> : <Database className="w-4 h-4 opacity-50" />}
                    </button>

                    <button
                        onClick={() => setShowHistory(!showHistory)}
                        className={`p-1.5 rounded hover:scale-110 transition-all ${currentTheme === 'dark'
                            ? 'hover:bg-gray-700 text-gray-400'
                            : 'hover:bg-gray-200 text-gray-600'
                            }`}
                        title={showHistory ? "Hide History" : "Show History"}
                    >
                        <History className="w-4 h-4" />
                    </button>

                    <button
                        onClick={() => setLayout(layout === 'horizontal' ? 'vertical' : 'horizontal')}
                        className={`p-1.5 rounded hover:scale-110 transition-all ${currentTheme === 'dark'
                            ? 'hover:bg-gray-700 text-gray-400'
                            : 'hover:bg-gray-200 text-gray-600'
                            }`}
                        title="Toggle Layout"
                    >
                        {layout === 'horizontal' ? <SplitSquareHorizontal className="w-4 h-4" /> : <SplitSquareVertical className="w-4 h-4" />}
                    </button>

                    {showDatabaseControls && (
                        <span
                            className={`ml-2 inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded border ${currentTheme === 'dark'
                                ? 'border-gray-600 bg-gray-700 text-gray-300'
                                : 'border-gray-300 bg-white text-gray-700'
                                }`}
                            title="Every run starts from a fresh database: the question's tables, then your script"
                        >
                            <Database className="w-3.5 h-3.5 text-blue-500" />
                            {ENGINE_LABEL[engine]} · fresh database each run
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={() => {
                            setQueryTabs(tabs =>
                                tabs.map(t =>
                                    t.id === activeTab ? { ...t, query: startQuery, isDirty: false, result: undefined } : t
                                )
                            )
                            setQueryResults(prev => {
                                const newResults = { ...prev }
                                delete newResults[activeTab]
                                return newResults
                            })
                        }}
                        className={`px-3 py-1 text-xs rounded flex items-center gap-1 hover:scale-105 transition-all ${currentTheme === 'dark'
                            ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                            : 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                            }`}
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset
                    </button>

                    <button
                        onClick={runQuery}
                        disabled={isRunning || readOnly}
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
                        disabled={isRunning || readOnly}
                        className={`px-3 py-1 text-xs rounded flex items-center gap-1 hover:scale-105 transition-all ${currentTheme === 'dark'
                            ? 'bg-purple-700 hover:bg-purple-600 text-white'
                            : 'bg-purple-600 hover:bg-purple-700 text-white'
                            } disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                        <Play className="w-3.5 h-3.5" />
                        Run All
                    </button>

                    {showSubmitButton && !readOnly && (
                        <button
                            onClick={handleSubmit}
                            className="px-3 py-1 text-xs rounded bg-green-600 hover:bg-green-700 text-white flex items-center gap-1 hover:scale-105 transition-all"
                        >
                            <CheckCircle className="w-3.5 h-3.5" />
                            {submitLabel}
                        </button>
                    )}
                </div>
            </div>

            {/* Main Content Area - Three Column Layout */}
            <div className="flex-1 flex overflow-hidden">
                {/* LEFT SIDEBAR: Question Panel (Collapsible like FrontendQuestion) */}
                {showQuestionSidebar && question && (
                    <div className={`h-full flex-shrink-0 ${showQuestionSidebar ? 'w-[20%] min-w-[280px]' : 'w-12'} transition-all duration-300`}>
                        <QuestionSidebar
                            question={question}
                            currentQuestionIndex={currentQuestionIndex}
                            totalQuestions={totalQuestions}
                            userAttempts={userAttempts}
                            maxAttempts={maxAttempts}
                            attemptLimitEnabled={attemptLimitEnabled}
                            onToggleCollapse={() => setShowQuestionSidebar(!showQuestionSidebar)}
                            isCollapsed={!showQuestionSidebar}
                            theme={currentTheme}
                            engineLabel={ENGINE_LABEL[engine]}
                        />
                    </div>
                )}

                {/* MIDDLE SIDEBAR: Tables (as the last run left them) */}
                {showDatabaseSidebar && showDatabaseControls && (
                    <div className={`w-64 flex-shrink-0 border-r flex flex-col transition-colors ${currentTheme === 'dark' ? 'border-gray-700 bg-gray-900' : 'border-gray-300 bg-white'}`}>
                        <div className={`px-3 py-2 border-b ${currentTheme === 'dark' ? 'border-gray-700 bg-gray-800' : 'border-gray-200 bg-gray-50'}`}>
                            <h3 className={`text-sm font-semibold ${currentTheme === 'dark' ? 'text-gray-300' : 'text-gray-900'}`}>
                                {engine === 'mongodb' ? 'Collections' : 'Tables'}
                            </h3>
                        </div>
                        <div className="flex-1 overflow-y-auto">
                            <DbSchemaPanel schema={schema} engine={engine} onPickTable={readOnly ? undefined : handlePickTable} />
                        </div>
                        <div className={`px-3 py-2 border-t text-[11px] ${currentTheme === 'dark' ? 'border-gray-700 bg-gray-800 text-gray-400' : 'border-gray-200 bg-gray-50 text-gray-500'}`}>
                            {setup.trim() ? "The question's own tables" : 'Your own database'} · fresh every run
                        </div>
                    </div>
                )}

                {/* MAIN EDITOR AND RESULTS AREA */}
                <div className={`flex-1 flex overflow-hidden ${!showQuestionSidebar && !showDatabaseSidebar ? 'w-full' : ''}`}>
                    <div className={`flex-1 flex min-w-0 ${layout === 'horizontal' ? 'flex-col' : 'flex-row'}`}>
                        <div className={`${layout === 'horizontal' ? 'h-1/2' : 'w-1/2'} flex flex-col`}>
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
                                                fontSize: 14,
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
                                                autoClosingQuotes: 'always',
                                                readOnly: readOnly
                                            }}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className={`${layout === 'horizontal' ? 'h-1/2 border-t' : 'w-1/2 border-l'} overflow-auto transition-colors ${currentTheme === 'dark' ? 'border-gray-700 bg-gray-900' : 'border-gray-300 bg-white'
                            }`}>
                            <DbResultsView
                                result={queryResults[activeTab] ?? null}
                                engine={engine}
                                running={isRunning}
                            />
                        </div>
                    </div>

                    {/* RIGHT SIDEBAR: History Panel */}
                    {showHistory && showDatabaseControls && (
                        <div className="w-80 border-l flex-shrink-0 transition-colors">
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
            </div>

            {/* Status Bar */}
            <div className={`px-3 py-1.5 border-t text-xs flex items-center justify-between transition-colors ${currentTheme === 'dark'
                ? 'border-gray-700 bg-gray-800 text-gray-400'
                : 'border-gray-300 bg-gray-100 text-gray-600'
                }`}>
                <div className="flex items-center gap-4">
                    <span>{isRunning ? 'Executing...' : 'Ready'}</span>
                    <span>{ENGINE_LABEL[engine]} · {setup.trim() ? "question's tables" : 'your own database'}</span>
                    <span>Tab: {queryTabs.find(t => t.id === activeTab)?.name}</span>
                    <span>Total Tabs: {queryTabs.length}</span>
                    {question && (
                        <span>Q{currentQuestionIndex + 1}/{totalQuestions}</span>
                    )}
                    {/* SIDEBAR STATUS INDICATORS */}
                    <span className={`${!showQuestionSidebar ? 'text-yellow-600 font-medium' : 'text-green-600'}`}>
                        Question: {showQuestionSidebar ? 'Visible' : 'Hidden'}
                    </span>
                    <span className={`${!showDatabaseSidebar ? 'text-yellow-600 font-medium' : 'text-blue-600'}`}>
                        Tables: {showDatabaseSidebar ? 'Visible' : 'Hidden'}
                    </span>
                </div>
                <div className="flex items-center gap-4">
                    <span>Query History: {queryHistory.length} items</span>
                    <span>Layout: {layout === 'horizontal' ? 'Horizontal' : 'Vertical'}</span>
                    {question && attemptLimitEnabled && (
                        <span>Attempts: {userAttempts}/{maxAttempts}</span>
                    )}
                </div>
            </div>
        </div>
    )
}