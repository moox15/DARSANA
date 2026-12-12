import { useEffect, useRef, useState } from 'react';
import { Download, Eraser, FileUp, Hand, Maximize2, Minimize2, Mic, Pen, Play, Square, Trash2, Undo2, Redo2, X, ChevronLeft, ChevronRight, Plus, Highlighter, Pause, MicOff, FileDown, Save, Shapes, Type } from 'lucide-react';
import { Stage, Layer, Line, Text as KonvaText, Rect, Circle, Star, Arrow, Transformer, Group, Ellipse, RegularPolygon } from 'react-konva';
import type Konva from 'konva';
import type { Plan } from '../subscriptionApi';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

type DrawItem = { id: number; tool: string; points?: number[]; x?: number; y?: number; text?: string; color: string; width: number; fontSize?: number; fontFamily?: string; fontStyle?: string; align?: 'left' | 'center' | 'right'; shape?: 'rect' | 'circle' | 'star' | 'arrow' | 'triangle' | 'diamond' | 'oval'; emoji?: boolean; rotation?: number; scaleX?: number; scaleY?: number };
type BoardPage = { id: number; items: DrawItem[]; background?: string };

type StoredLesson = { id: string; pages: BoardPage[]; activePageIndex: number; updatedAt: number };
const LESSON_DB_NAME = 'darsana-local';
const LESSON_STORE_NAME = 'lessons';
let lessonDbPromise: Promise<IDBDatabase> | null = null;

function openLessonDb(): Promise<IDBDatabase> {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB is unavailable'));
  if (!lessonDbPromise) {
    lessonDbPromise = new Promise((resolve, reject) => {
      const request = window.indexedDB.open(LESSON_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(LESSON_STORE_NAME)) db.createObjectStore(LESSON_STORE_NAME, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { lessonDbPromise = null; reject(request.error || new Error('Could not open local lesson storage')); };
      request.onblocked = () => { lessonDbPromise = null; reject(new Error('Local lesson storage is blocked by another tab')); };
    });
  }
  return lessonDbPromise;
}

function lessonStorageId(title: string) {
  return 'lesson:' + (title.trim() || 'untitled');
}

async function readLocalLesson(title: string): Promise<StoredLesson | undefined> {
  const db = await openLessonDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LESSON_STORE_NAME, 'readonly');
    const request = tx.objectStore(LESSON_STORE_NAME).get(lessonStorageId(title));
    request.onsuccess = () => resolve(request.result as StoredLesson | undefined);
    request.onerror = () => reject(request.error || new Error('Could not read local lesson'));
    tx.onabort = () => reject(tx.error || new Error('Local lesson read was interrupted'));
  });
}

async function writeLocalLesson(title: string, pages: BoardPage[], activePageIndex: number): Promise<void> {
  const db = await openLessonDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LESSON_STORE_NAME, 'readwrite');
    tx.objectStore(LESSON_STORE_NAME).put({
      id: lessonStorageId(title),
      pages,
      activePageIndex,
      updatedAt: Date.now()
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not save local lesson'));
    tx.onabort = () => reject(tx.error || new Error('Local lesson save was interrupted'));
  });
}

type BoardRealtimeEvent = { type: 'start' | 'move' | 'end'; x?: number; y?: number; color?: string; width?: number; tool?: 'pen' | 'highlighter' | 'eraser'; stageWidth?: number; stageHeight?: number };

export default function Whiteboard({ title, onBack, english, plan, guestMode = false, onLogin, onShareSnapshot, onRealtimeDraw, focusMode = false, onToggleFocusMode }: { title: string; onBack: () => void; english: boolean; plan: Plan; guestMode?: boolean; onLogin?: () => void; onShareSnapshot?: (image: string) => void; onRealtimeDraw?: (event: BoardRealtimeEvent) => void; focusMode?: boolean; onToggleFocusMode?: () => void }) {
  const [tool, setTool] = useState('pen');
  const [standaloneFocusMode, setStandaloneFocusMode] = useState(false);
  const boardRootRef = useRef<HTMLElement | null>(null);
  const activeFocusMode = onToggleFocusMode ? focusMode : standaloneFocusMode;
  useEffect(() => {
    if (onToggleFocusMode) return;
    const syncFullscreen = () => { if (!document.fullscreenElement) setStandaloneFocusMode(false); };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, [onToggleFocusMode]);
  const toggleStandaloneFocus = async () => {
    if (onToggleFocusMode) { onToggleFocusMode(); return; }
    if (standaloneFocusMode) {
      if (document.fullscreenElement && document.exitFullscreen) {
        try { await document.exitFullscreen(); } catch { /* keep the in-page focus layout available */ }
      }
      setStandaloneFocusMode(false);
      return;
    }
    setStandaloneFocusMode(true);
    if (boardRootRef.current?.requestFullscreen) {
      try { await boardRootRef.current.requestFullscreen(); } catch { /* fixed viewport layout is the fallback */ }
    }
  };
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [color, setColor] = useState('#183f37');
  const [brushSize, setBrushSize] = useState(3);
  const [textDialogOpen, setTextDialogOpen] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [textFontSize, setTextFontSize] = useState(26);
  const [textFontFamily, setTextFontFamily] = useState('Cairo');
  const [textBold, setTextBold] = useState(false);
  const [textItalic, setTextItalic] = useState(false);
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('right');
  const [textPosition, setTextPosition] = useState({ x: 100, y: 100 });
  const [pages, setPages] = useState<BoardPage[]>([{ id: 1, items: [] }]);
  const [storageReady, setStorageReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'loading' | 'saving' | 'saved' | 'error' | 'unavailable'>('loading');
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [history, setHistory] = useState<DrawItem[][]>([]);
  const [redo, setRedo] = useState<DrawItem[][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [shapePanel, setShapePanel] = useState(false);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [recordMessage, setRecordMessage] = useState('');
  const [micEnabled, setMicEnabled] = useState(true);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef<Record<number, Konva.Node | null>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const animationRef = useRef<number | null>(null);
  const t = (ar: string, en: string) => english ? en : ar;
  const requireAccount = () => { if (!guestMode) return true; onLogin?.(); return false; };
  const requirePlus = () => { if (!requireAccount()) return false; if (plan !== 'free') return true; alert(t('الميزة دي متاحة في باقة Plus وPro. اشترك لفتحها.','This feature is available in Plus and Pro. Upgrade to unlock it.')); return false; };
  const requirePro = () => { if (!requireAccount()) return false; if (plan === 'pro' || plan === 'pro_live') return true; alert(t('تسجيل الشرح والمايك متاحان حصريًا في باقة Pro.','Lesson recording and microphone controls are exclusive to Pro.')); return false; };
  const activePage = pages[activePageIndex] || pages[0];
  const items = activePage?.items || [];
  const updateItems = (next: DrawItem[] | ((old: DrawItem[]) => DrawItem[])) => {
    setPages(old => old.map((p, i) => i === activePageIndex ? { ...p, items: typeof next === 'function' ? next(p.items) : next } : p));
  };
  const snapshot = () => { setHistory(h => [...h, items]); setRedo([]); };
  useEffect(() => {
    const transformer = transformerRef.current;
    const selectedNode = selectedItemId === null ? null : nodeRefs.current[selectedItemId];
    transformer?.nodes(tool === 'hand' && selectedNode ? [selectedNode] : []);
    transformer?.getLayer()?.batchDraw();
  }, [selectedItemId, tool, items]);

  useEffect(() => { if (recording && !paused) { intervalRef.current = window.setInterval(() => setElapsed(v => v + 1), 1000); } else if (intervalRef.current) { window.clearInterval(intervalRef.current); } return () => { if (intervalRef.current) window.clearInterval(intervalRef.current); }; }, [recording, paused]);

  useEffect(() => {
    if (guestMode) { setStorageReady(false); setSaveStatus('unavailable'); return; }
    let cancelled = false;
    setStorageReady(false);
    setSaveStatus('loading');
    readLocalLesson(title).then(saved => {
      if (cancelled) return;
      if (saved && Array.isArray(saved.pages) && saved.pages.length) {
        setPages(saved.pages);
        setActivePageIndex(Math.min(Math.max(0, saved.activePageIndex || 0), saved.pages.length - 1));
      } else {
        setPages([{ id: 1, items: [] }]);
        setActivePageIndex(0);
      }
      setHistory([]);
      setRedo([]);
      setStorageReady(true);
      setSaveStatus('saved');
    }).catch(error => {
      console.error('DARSANA local lesson restore failed:', error);
      if (cancelled) return;
      setSaveStatus('unavailable');
    });
    return () => { cancelled = true; };
  }, [title, guestMode]);

  useEffect(() => {
    if (guestMode || !storageReady) return;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      writeLocalLesson(title, pages, activePageIndex)
        .then(() => setSaveStatus('saved'))
        .catch(error => {
          console.error('DARSANA local lesson save failed:', error);
          setSaveStatus('error');
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [title, pages, activePageIndex, storageReady, guestMode]);
  const saveNow = async (): Promise<boolean> => {
    if (guestMode) { onLogin?.(); return false; }
    if (!storageReady) return false;
    setSaveStatus('saving');
    try {
      await writeLocalLesson(title, pages, activePageIndex);
      setSaveStatus('saved');
      return true;
    } catch (error) {
      console.error('DARSANA manual save failed:', error);
      setSaveStatus('error');
      return false;
    }
  };
  const saveAndBack = async () => {
    const saved = await saveNow();
    if (saved) onBack();
    else alert(t('تعذر حفظ الدرس. لم نغادر السبورة حتى لا تفقد التعديلات.', 'Could not save the lesson. The board remains open to protect your changes.'));
  };
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [title, pages, activePageIndex, storageReady]);

  useEffect(() => () => { streamRef.current?.getTracks().forEach(track => track.stop()); if (animationRef.current) cancelAnimationFrame(animationRef.current); }, []);
  const formatTime = (n: number) => `${String(Math.floor(n / 3600)).padStart(2,'0')}:${String(Math.floor((n % 3600) / 60)).padStart(2,'0')}:${String(n % 60).padStart(2,'0')}`;
  const startDraw = (e: any) => {
    if (tool === 'hand') return;
    const pos = e.target.getStage().getPointerPosition();
    if (!pos) return;
    if (tool === 'text') {
      setTextDraft('');
      setTextPosition({ x: pos.x, y: pos.y });
      setTextDialogOpen(true);
      setRecordMessage('');
      return;
    }
    snapshot();
    setDrawing(true);
    const strokeColor = tool === 'highlighter' ? `${color}66` : color;
    updateItems(old => [...old, { id: Date.now(), tool, points: [pos.x, pos.y], color: strokeColor, width: brushSize }]);
    onRealtimeDraw?.({ type: 'start', x: pos.x / stageWidth, y: pos.y / stageHeight, color: strokeColor, width: brushSize / stageWidth, tool: tool as 'pen' | 'highlighter' | 'eraser', stageWidth, stageHeight });
  };
  const moveDraw = (e: any) => { if (!drawing) return; const pos = e.target.getStage().getPointerPosition(); if (!pos) return; updateItems(old => { const copy = [...old]; const last = copy[copy.length - 1]; if (!last) return old; copy[copy.length - 1] = { ...last, points: [...(last.points || []), pos.x, pos.y] }; return copy; }); onRealtimeDraw?.({ type: 'move', x: pos.x / stageWidth, y: pos.y / stageHeight }); };
  const stopDraw = () => { if (drawing) onRealtimeDraw?.({ type: 'end' }); setDrawing(false); };
  const addBoardShape = (shape: 'rect' | 'circle' | 'star' | 'arrow' | 'triangle' | 'diamond' | 'oval') => {
    if (!requireAccount()) return;
    snapshot();
    const id = Date.now();
    const x = stageWidth / 2 - 55, y = stageHeight / 2 - 35;
    updateItems(old => [...old, { id, tool: 'shape', shape, x, y, color, width: 4, points: shape === 'arrow' ? [x, y + 35, x + 110, y + 35] : undefined }]);
    setSelectedItemId(id);
    setTool('hand');
  };
  const addTextItem = () => {
    if (!requireAccount()) return;
    setSelectedItemId(null);
    setTool('text');
    setRecordMessage(t('اضغط على المكان الذي تريد كتابة النص فيه','Click where you want to place your text'));
  };
  const confirmTextItem = () => {
    if (!textDraft.trim()) return;
    snapshot();
    const style = { text: textDraft.trim(), color, width: textFontSize, fontSize: textFontSize, fontFamily: textFontFamily, fontStyle: `${textBold ? 'bold' : 'normal'} ${textItalic ? 'italic' : 'normal'}`, align: textAlign };
    if (selectedItemId !== null && items.some(item => item.id === selectedItemId && item.tool === 'text')) {
      updateItems(old => old.map(item => item.id === selectedItemId ? { ...item, ...style } : item));
    } else {
      const id = Date.now();
      updateItems(old => [...old, { id, tool: 'text', x: textPosition.x, y: textPosition.y, ...style }]);
      setSelectedItemId(id);
    }
    setTool('hand');
    setTextDialogOpen(false);
  };
  const goToPage = (index: number) => { if (index < 0 || index >= pages.length || index === activePageIndex) return; setDrawing(false); setActivePageIndex(index); setHistory([]); setRedo([]); };
  const addPage = () => { const nextId = Math.max(0, ...pages.map(p => p.id)) + 1; setPages(old => [...old, { id: nextId, items: [] }]); setActivePageIndex(pages.length); setHistory([]); setRedo([]); };
  const deletePage = () => {
    if (pages.length === 1) { setPages([{ ...pages[0], items: [], background: undefined }]); setHistory([]); setRedo([]); return; }
    const next = pages.filter((_, i) => i !== activePageIndex);
    setPages(next); setActivePageIndex(Math.max(0, activePageIndex - 1)); setHistory([]); setRedo([]);
  };
  const undo = () => { if (!history.length) return; setRedo(r => [...r, items]); updateItems(history[history.length - 1]); setHistory(h => h.slice(0, -1)); };
  const redoAction = () => { if (!redo.length) return; setHistory(h => [...h, items]); updateItems(redo[redo.length - 1]); setRedo(r => r.slice(0, -1)); };
  const clearBoard = () => { if (!items.length) return; snapshot(); updateItems([]); };

  const exportLessonBackup = () => {
    if (!requirePlus()) return;
    try {
      const backup = {
        format: 'darsana-lesson',
        version: 1,
        title,
        exportedAt: new Date().toISOString(),
        pages,
        activePageIndex
      };
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title || 'DARSANA-lesson'}-backup.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setRecordMessage(t('تم تنزيل نسخة احتياطية من الدرس.', 'Lesson backup downloaded.'));
    } catch (error) {
      console.error('DARSANA backup export failed:', error);
      alert(t('تعذر إنشاء النسخة الاحتياطية.', 'Could not create the lesson backup.'));
    }
  };

  const importLessonBackup = async (file?: File) => {
    if (!requirePlus() || !file) return;
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('Backup file is larger than 50 MB');
      const data = JSON.parse(await file.text());
      if (data?.format !== 'darsana-lesson' || data?.version !== 1 || !Array.isArray(data.pages) || data.pages.length < 1 || data.pages.length > 300) {
        throw new Error('Unsupported or invalid DARSANA backup');
      }
      const restoredPages: BoardPage[] = data.pages.map((page: any, index: number) => {
        if (!page || !Array.isArray(page.items) || page.items.length > 20000) throw new Error('Invalid page data');
        if (page.background !== undefined && (typeof page.background !== 'string' || !page.background.startsWith('data:image/'))) throw new Error('Invalid page background');
        const restoredItems: DrawItem[] = page.items.map((item: any) => {
          if (!item || typeof item !== 'object' || typeof item.tool !== 'string' || typeof item.color !== 'string' || typeof item.width !== 'number' || typeof item.id !== 'number') throw new Error('Invalid drawing data');
          if (item.points !== undefined && (!Array.isArray(item.points) || item.points.some((n: unknown) => typeof n !== 'number' || !Number.isFinite(n)))) throw new Error('Invalid drawing points');
          return item as DrawItem;
        });
        return { id: typeof page.id === 'number' ? page.id : index + 1, items: restoredItems, background: page.background };
      });
      const nextIndex = Number.isInteger(data.activePageIndex) ? Math.min(Math.max(data.activePageIndex, 0), restoredPages.length - 1) : 0;
      setPages(restoredPages);
      setActivePageIndex(nextIndex);
      setHistory([]);
      setRedo([]);
      setRecordMessage(t('تم استيراد النسخة الاحتياطية. سيتم حفظها تلقائيًا على هذا الجهاز.', 'Backup imported. It will now autosave on this device.'));
    } catch (error) {
      console.error('DARSANA backup import failed:', error);
      alert(t('ملف النسخة الاحتياطية غير صالح أو غير مدعوم.', 'This backup file is invalid or unsupported.'));
    } finally {
      if (backupRef.current) backupRef.current.value = '';
    }
  };
  const uploadPdf = async (file?: File) => {
    if (!requirePlus() || !file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      alert(t('من فضلك اختار ملف PDF صالح.', 'Please choose a valid PDF file.')); return;
    }
    if (file.size > 25 * 1024 * 1024) {
      alert(t('الحد الأقصى لحجم ملف PDF هو 25 ميجابايت.', 'PDF files are limited to 25 MB.')); return;
    }
    try {
      const bytes = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: bytes, stopAtErrors: true });
      const pdf = await loadingTask.promise;
      if (!pdf.numPages || pdf.numPages > 100) {
        await pdf.destroy();
        throw new Error('PDF page count is outside the supported limit');
      }
      const rendered: BoardPage[] = [];
      try {
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 1.15 });
          if (viewport.width * viewport.height > 1600000) {
            page.cleanup();
            throw new Error('PDF page dimensions are too large');
          }
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) { page.cleanup(); continue; }
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          const background = canvas.toDataURL('image/jpeg', 0.86);
          rendered.push({ id: i, items: [], background });
          canvas.width = 0; canvas.height = 0;
          page.cleanup();
        }
      } finally {
        await pdf.destroy();
      }
      if (!rendered.length) throw new Error('No pages rendered');
      setPages(rendered); setActivePageIndex(0); setHistory([]); setRedo([]);
    } catch (error) {
      console.error('DARSANA PDF import failed:', error);
      alert(t('تعذر فتح الملف أو أن حجمه/عدد صفحاته أكبر من الحد المسموح. جرّب ملفًا أصغر أو أعد تصديره.', 'Could not open this PDF, or it exceeds the supported size/page limits. Try a smaller or re-exported file.'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const drawItemsToCanvas = (ctx: CanvasRenderingContext2D, pageItems: DrawItem[]) => {
    pageItems.forEach(item => {
      ctx.save();
      ctx.globalCompositeOperation = item.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = item.color; ctx.fillStyle = item.color; ctx.lineWidth = item.width;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const x = item.x || 0, y = item.y || 0;
      if (item.emoji) {
        ctx.font = `${item.width || 42}px sans-serif`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(item.text || '⭐', x, y + (item.width || 42));
        ctx.restore(); return;
      }
      if (item.tool === 'text') {
        const fontSize = item.fontSize || item.width || 22;
        const fontStyle = (item.fontStyle || 'normal').includes('bold') ? 'bold ' : '';
        const italic = (item.fontStyle || '').includes('italic') ? 'italic ' : '';
        ctx.font = `${italic}${fontStyle}${fontSize}px ${item.fontFamily || 'Arial'}`;
        ctx.textAlign = item.align || 'right';
        ctx.textBaseline = 'top';
        const maxWidth = 420;
        const lines = (item.text || '').split(/\\r?\\n/);
        lines.forEach((paragraph, paragraphIndex) => {
          let line = '';
          const words = paragraph.split(/\\s+/);
          let lineIndex = 0;
          for (const word of words) {
            const candidate = line ? line + ' ' + word : word;
            if (line && ctx.measureText(candidate).width > maxWidth) {
              ctx.fillText(line, x, y + (paragraphIndex + lineIndex) * fontSize * 1.35);
              line = word; lineIndex++;
            } else line = candidate;
          }
          if (line) ctx.fillText(line, x, y + (paragraphIndex + lineIndex) * fontSize * 1.35);
        });
        ctx.restore(); return;
      }
      if (item.tool === 'shape') {
        if (item.shape === 'arrow' && (item.points || []).length >= 4) {
          const pts = item.points || [];
          ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); ctx.lineTo(pts[2], pts[3]); ctx.stroke();
          const angle = Math.atan2(pts[3] - pts[1], pts[2] - pts[0]);
          ctx.beginPath(); ctx.moveTo(pts[2], pts[3]);
          ctx.lineTo(pts[2] - 15 * Math.cos(angle - Math.PI / 6), pts[3] - 15 * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(pts[2] - 15 * Math.cos(angle + Math.PI / 6), pts[3] - 15 * Math.sin(angle + Math.PI / 6));
          ctx.closePath(); ctx.fill();
          ctx.restore(); return;
        }
        const centerX = item.shape === 'circle' || item.shape === 'oval' ? (item.shape === 'circle' ? 45 : 55) : 40;
        const centerY = item.shape === 'circle' || item.shape === 'oval' ? 35 : 40;
        ctx.translate(x + centerX, y + centerY);
        ctx.rotate((item.rotation || 0) * Math.PI / 180);
        ctx.scale(item.scaleX || 1, item.scaleY || 1);
        if (item.shape === 'rect') {
          ctx.beginPath(); ctx.roundRect(-40, -35, 110, 70, 8); ctx.stroke();
        } else if (item.shape === 'circle') {
          ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.stroke();
        } else if (item.shape === 'oval') {
          ctx.beginPath(); ctx.ellipse(0, 0, 55, 35, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (item.shape === 'triangle' || item.shape === 'diamond' || item.shape === 'star') {
          const points = item.shape === 'triangle' ? 3 : item.shape === 'diamond' ? 4 : 10;
          ctx.beginPath();
          for (let i = 0; i < points; i++) {
            const radius = item.shape === 'star' && i % 2 ? 18 : 40;
            const angle = -Math.PI / 2 + i * Math.PI * 2 / points;
            const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.stroke();
        }
        ctx.restore(); return;
      }
      const points = item.points || [];
      if (points.length < 2) { ctx.restore(); return; }
      ctx.beginPath(); ctx.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.stroke(); ctx.restore();
    });
  };
  const renderPageCanvas = async (boardPage: BoardPage) => {
    const canvas = document.createElement('canvas');
    canvas.width = stageWidth; canvas.height = stageHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (boardPage.background) {
      const img = new Image(); img.src = boardPage.background;
      await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('Could not load page background')); });
      const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
      const w = img.width * scale; const h = img.height * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    }
    drawItemsToCanvas(ctx, boardPage.items);
    return canvas;
  };
  useEffect(() => {
    if (!onShareSnapshot || guestMode || !storageReady) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderPageCanvas(activePage).then(source => {
        if (cancelled) return;
        // Preserve the actual page aspect ratio. A fixed 640x400 preview
        // letterboxed portrait PDF pages, making the student's board look tiny.
        const maxWidth = 640;
        const maxHeight = 900;
        const scale = Math.min(maxWidth / source.width, maxHeight / source.height);
        const preview = document.createElement('canvas');
        preview.width = Math.max(1, Math.round(source.width * scale));
        preview.height = Math.max(1, Math.round(source.height * scale));
        const ctx = preview.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, preview.width, preview.height);
        ctx.drawImage(source, 0, 0, preview.width, preview.height);
        let image = preview.toDataURL('image/jpeg', 0.42);
        if (image.length > 230_000) image = preview.toDataURL('image/jpeg', 0.25);
        if (image.length > 230_000) image = preview.toDataURL('image/jpeg', 0.12);
        if (!cancelled) onShareSnapshot(image);
      }).catch(error => console.error('DARSANA live board snapshot failed:', error));
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [onShareSnapshot, guestMode, storageReady, pages, activePageIndex]);

  const saveImage = async () => {
    if (!requirePlus()) return;
    try {
      const canvas = await renderPageCanvas(activePage);
      const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = `${title || 'darsana-board'}-page-${activePage.id}.png`; a.click();
    } catch { alert(t('تعذر تصدير الصورة.', 'Could not export image.')); }
  };
  const exportPdf = async () => {
    if (!requirePlus()) return;
    try {
      const pdf = await PDFDocument.create();
      for (const boardPage of pages) {
        const canvas = await renderPageCanvas(boardPage);
        const png = await pdf.embedPng(canvas.toDataURL('image/png'));
        const landscape = canvas.width >= canvas.height;
        const pageWidth = landscape ? 842 : 595;
        const pageHeight = landscape ? 595 : 842;
        const pdfPage = pdf.addPage([pageWidth, pageHeight]);
        const scale = Math.min(pageWidth / png.width, pageHeight / png.height);
        const width = png.width * scale; const height = png.height * scale;
        pdfPage.drawImage(png, { x: (pageWidth - width) / 2, y: (pageHeight - height) / 2, width, height });
      }
      const bytes = await pdf.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `${title || 'DARSANA-lesson'}.pdf`; a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setRecordMessage(t('تم تصدير كل صفحات الدرس إلى PDF.', 'All lesson pages exported to PDF.'));
    } catch (err) { console.error(err); alert(t('تعذر تصدير ملف PDF. حاول مرة أخرى.', 'Could not export the PDF. Please try again.')); }
  };
  const startRecording = async () => { if (!requirePro()) return; try { const stage = stageRef.current; if (!stage) return; const layerCanvas = stage.container().querySelector('canvas') as HTMLCanvasElement | null; if (!layerCanvas) throw new Error('Canvas unavailable'); const composite = document.createElement('canvas'); composite.width = layerCanvas.width; composite.height = layerCanvas.height; const ctx = composite.getContext('2d'); if (!ctx) throw new Error('Canvas context unavailable'); const paint = () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, composite.width, composite.height); const pdfImage = document.querySelector('.pdf-underlay') as HTMLImageElement | null; if (pdfImage?.complete && pdfImage.naturalWidth) { const scale = Math.min(composite.width / pdfImage.naturalWidth, composite.height / pdfImage.naturalHeight); const w = pdfImage.naturalWidth * scale; const h = pdfImage.naturalHeight * scale; ctx.drawImage(pdfImage, (composite.width - w) / 2, (composite.height - h) / 2, w, h); } else { ctx.fillStyle = '#e5ebe6'; for (let x = 12; x < composite.width; x += 36) for (let y = 12; y < composite.height; y += 36) { ctx.beginPath(); ctx.arc(x, y, 1.2, 0, Math.PI * 2); ctx.fill(); } } ctx.drawImage(layerCanvas, 0, 0, composite.width, composite.height); animationRef.current = requestAnimationFrame(paint); }; paint(); const display = composite.captureStream(30); let audioTracks: MediaStreamTrack[] = []; if (micEnabled) { const audio = await navigator.mediaDevices.getUserMedia({ audio: true }); streamRef.current = audio; audioTracks = audio.getAudioTracks(); } const combined = new MediaStream([...display.getVideoTracks(), ...audioTracks]); const mime = ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(v => MediaRecorder.isTypeSupported(v)); const recorder = new MediaRecorder(combined, mime ? { mimeType: mime } : undefined); chunksRef.current = []; recorder.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data); }; recorder.onstop = () => { if (animationRef.current) cancelAnimationFrame(animationRef.current); animationRef.current = null; const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `DARSANA-${new Date().toISOString().slice(0,10)}.webm`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 60000); streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; setRecordMessage(t('تم تجهيز التسجيل وتحميله على جهازك.', 'Recording downloaded to your device.')); }; recorder.start(1000); recorderRef.current = recorder; setElapsed(0); setRecording(true); setPaused(false); setRecordMessage(''); } catch (err) { console.error(err); if (animationRef.current) cancelAnimationFrame(animationRef.current); animationRef.current = null; streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; alert(t('لم نتمكن من بدء التسجيل. تأكد من السماح باستخدام المايك وأن المتصفح يدعم التسجيل.', 'Could not start recording. Allow microphone access and use a supported browser.')); } };
  const stopRecording = () => { if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop(); setRecording(false); setPaused(false); };
  const togglePause = () => { const r = recorderRef.current; if (!r) return; if (r.state === 'recording') { r.pause(); setPaused(true); } else if (r.state === 'paused') { r.resume(); setPaused(false); } };
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const updateViewport = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);
  const stageWidth = activeFocusMode ? Math.max(320, Math.min(1800, viewport.width - 24)) : Math.max(320, Math.min(1100, viewport.width - 360));
  const stageHeight = activeFocusMode ? Math.max(300, viewport.height - 125) : Math.max(360, Math.min(680, viewport.height - 250));
  const colors = ['#183f37','#263b80','#d97706','#be3455','#20252b'];

  return <section ref={boardRootRef} className={'board-page' + (activeFocusMode ? ' live-focus-board' : '') + (!onToggleFocusMode && activeFocusMode ? ' board-focus-standalone' : '')}>
    <div className="board-heading"><div className="board-title">{!guestMode && <button className="back-btn" onClick={() => void saveAndBack()} title={t("حفظ والعودة","Save and go back")}><ChevronRight size={18}/></button>}<div><h1>{title}</h1><span>{guestMode ? t('اكتب وارسم مجانًا — القلم والممحاة متاحان', 'Write and draw for free — pen and eraser are available') : t('حفظ تلقائي على هذا الجهاز', 'Autosaved on this device') + ' · ' + (saveStatus === 'loading' ? t('جاري استعادة الدرس...', 'Restoring lesson...') : saveStatus === 'saving' ? t('جاري الحفظ...', 'Saving...') : saveStatus === 'saved' ? t('تم الحفظ', 'Saved') : saveStatus === 'error' ? t('تعذر الحفظ — تحقق من مساحة المتصفح', 'Save failed — check browser storage') : t('التخزين المحلي غير متاح', 'Local storage unavailable'))}</span></div></div><div className="board-actions"><button className="board-action" onClick={() => void toggleStandaloneFocus()} title={activeFocusMode ? t('الخروج من وضع التركيز','Exit focus mode') : t('ملء الشاشة','Full screen')}>{activeFocusMode ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}<span>{activeFocusMode ? t('خروج من التركيز','Exit focus') : t('وضع التركيز','Focus mode')}</span></button>{guestMode ? <button className="primary-btn" onClick={() => onLogin?.()}>{t('سجّل دخول لفتح باقي الأدوات','Sign in to unlock all tools')}</button> : <><button className="board-action" onClick={() => void saveNow()} disabled={!storageReady || saveStatus === "saving"} title={t("حفظ الآن (Ctrl+S)","Save now (Ctrl+S)")}><Save size={16}/><span>{t("حفظ الآن","Save now")}</span></button><button className="board-action" onClick={saveImage}><Download size={16}/><span>{t('تصدير الصفحة كصورة', 'Export page image')}</span></button><button className="board-action" onClick={exportPdf}><FileDown size={16}/><span>{t('تصدير الدرس PDF', 'Export lesson PDF')}</span></button><button className="board-action" onClick={exportLessonBackup}><Download size={16}/><span>{t('نسخة احتياطية', 'Backup')}</span></button><button className="board-action" onClick={() => { if (requirePlus()) backupRef.current?.click(); }}><FileUp size={16}/><span>{t('استيراد نسخة', 'Restore backup')}</span></button><input ref={backupRef} type="file" accept="application/json,.json" hidden onChange={e => importLessonBackup(e.target.files?.[0])}/><button className={`board-action ${micEnabled ? 'selected' : ''}`} onClick={() => { if (requirePro()) setMicEnabled(v => !v); }} disabled={recording} title={t('ميزة Pro فقط: تشغيل أو إيقاف المايك قبل التسجيل', 'Pro only: toggle microphone before recording')}>{micEnabled ? <Mic size={16}/> : <MicOff size={16}/>}<span>{micEnabled ? t('المايك يعمل', 'Mic on') : t('المايك مغلق', 'Mic off')}</span></button><button className={`record-btn ${recording ? 'recording' : ''}`} onClick={recording ? stopRecording : startRecording}>{recording ? <Square size={14} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}{recording ? t('إيقاف التسجيل', 'Stop recording') : t('تسجيل الشرح', 'Record lesson')}</button></>}</div></div>
    {recording && <div className="recording-strip"><span className="rec-pulse"/><b>{paused ? t('التسجيل متوقف مؤقتًا', 'Recording paused') : t('جاري تسجيل الشرح', 'Recording in progress')}</b><strong>{formatTime(elapsed)}</strong><button onClick={togglePause}>{paused ? <Play size={15}/> : <Pause size={15}/>} {paused ? t('استكمال', 'Resume') : t('إيقاف مؤقت', 'Pause')}</button><button onClick={stopRecording}><Square size={13}/>{t('إنهاء وحفظ', 'Finish & save')}</button></div>}
    {recordMessage && <div className="success-message">{recordMessage}<button onClick={() => setRecordMessage('')}><X size={14}/></button></div>}
    {textDialogOpen && <div className="board-text-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setTextDialogOpen(false); }}><div className="board-text-modal" role="dialog" aria-modal="true" aria-label={t('إضافة نص','Add text')}><div className="board-text-modal-head"><div><b>{t('إضافة نص إلى السبورة','Add text to board')}</b><span>{t('اكتب النص ثم أضفه ويمكنك تحريكه وتنسيقه على السبورة.','Enter text, then add it and move it around the board.')}</span></div><button type="button" onClick={() => setTextDialogOpen(false)} aria-label={t('إغلاق','Close')}><X size={18}/></button></div><div className="board-text-format-row"><label>{t('الخط','Font')}<select value={textFontFamily} onChange={e => setTextFontFamily(e.target.value)}><option value="Cairo">Cairo</option><option value="Arial">Arial</option><option value="Tahoma">Tahoma</option><option value="Georgia">Georgia</option><option value="DM Sans">DM Sans</option></select></label><label>{t('الحجم','Size')}<input type="number" min="10" max="96" value={textFontSize} onChange={e => setTextFontSize(Math.max(10,Math.min(96,Number(e.target.value)||10)))}/></label><button type="button" className={textBold ? 'active' : ''} onClick={() => setTextBold(v => !v)}><b>B</b></button><button type="button" className={textItalic ? 'active' : ''} onClick={() => setTextItalic(v => !v)}><i>I</i></button><label>{t('المحاذاة','Align')}<select value={textAlign} onChange={e => setTextAlign(e.target.value as 'left'|'center'|'right')}><option value="right">{t('يمين','Right')}</option><option value="center">{t('وسط','Center')}</option><option value="left">{t('يسار','Left')}</option></select></label></div><label className="board-text-color-label">{t('لون النص','Text color')}<input type="color" value={color} onChange={e => setColor(e.target.value)}/></label><textarea autoFocus rows={5} value={textDraft} onChange={e => setTextDraft(e.target.value)} placeholder={t('اكتب النص هنا...','Type your text here...')} onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') confirmTextItem(); }}/><div className="board-text-modal-actions"><button type="button" className="board-text-cancel" onClick={() => setTextDialogOpen(false)}>{t('إلغاء','Cancel')}</button><button type="button" className="board-text-confirm" onClick={confirmTextItem} disabled={!textDraft.trim()}>{t('إضافة إلى السبورة','Add to board')}</button></div></div></div>}
    {!onToggleFocusMode && activeFocusMode && <button className="board-focus-exit" onClick={() => void toggleStandaloneFocus()}><Minimize2 size={17}/>{t('الخروج من وضع التركيز','Exit focus mode')}</button>}
    <div className="board-toolbar"><div className="tool-group"><button className={tool === 'pen' ? 'selected' : ''} title={t('قلم','Pen')} onClick={() => { setSelectedItemId(null); setBrushSize(3); setTool('pen'); }}><Pen/></button>{!guestMode && <button className={tool === 'highlighter' ? 'selected' : ''} title={t('هايلايتر','Highlighter')} onClick={() => { setSelectedItemId(null); setBrushSize(18); setTool('highlighter'); }}><Highlighter/></button>}<button className={tool === 'eraser' ? 'selected' : ''} title={t('ممحاة','Eraser')} onClick={() => { setSelectedItemId(null); setBrushSize(24); setTool('eraser'); }}><Eraser/></button>{!guestMode && <button className={tool === 'hand' ? 'selected' : ''} title={t('تحريك','Move')} onClick={() => { setSelectedItemId(null); setTool('hand'); }}><Hand/></button>}</div>{!guestMode && <><div className="toolbar-divider"/><div className="tool-group board-shape-tools"><button title={t('الأشكال','Shapes')} className={shapePanel ? 'selected' : ''} onClick={() => setShapePanel(v => !v)}><Shapes/></button><button title={t('إضافة نص','Add text')} onClick={addTextItem}><Type/></button></div><div className="toolbar-divider"/><div className="board-size-control" title={t('حجم الأداة','Tool size')}><label htmlFor="board-brush-size">{t('الحجم','Size')} <b>{brushSize}px</b></label><input id="board-brush-size" type="range" min="1" max={tool === 'eraser' ? 60 : tool === 'highlighter' ? 48 : 24} step="1" value={brushSize} onChange={e => setBrushSize(Number(e.target.value))}/></div><div className="toolbar-divider"/><div className="color-picker">{colors.map(c => <button key={c} className={color === c ? 'color-active' : ''} style={{ background: c }} onClick={() => { setColor(c); if (selectedItemId !== null) { snapshot(); updateItems(old => old.map(item => item.id === selectedItemId ? { ...item, color: c } : item)); } }} aria-label={c}/>)}</div><div className="toolbar-divider"/><div className="tool-group"><button title={t('تراجع','Undo')} onClick={undo} disabled={!history.length}><Undo2/></button><button title={t('إعادة','Redo')} onClick={redoAction} disabled={!redo.length}><Redo2/></button><button title={t('مسح رسومات الصفحة','Clear page drawings')} onClick={clearBoard}><Trash2/></button></div><div className="toolbar-spacer"/><button className="upload-pdf-btn" onClick={() => { if (requirePlus()) fileRef.current?.click(); }}><FileUp size={16}/>{t('فتح PDF','Open PDF')}</button><input ref={fileRef} type="file" accept="application/pdf" hidden onChange={e => uploadPdf(e.target.files?.[0])}/></>}</div>
    {shapePanel && <div className="board-popover-panels">
      <div className="board-tool-panel"><b>{t('الأشكال','Shapes')}</b><div className="board-shape-grid">
        {(['rect','circle','oval','triangle','diamond','star','arrow'] as const).map(shape => <button key={shape} onClick={() => { addBoardShape(shape as any); setShapePanel(false); }}>{shape === 'rect' ? '▭' : shape === 'circle' ? '◯' : shape === 'oval' ? '⬭' : shape === 'triangle' ? '△' : shape === 'diamond' ? '◇' : shape === 'star' ? '☆' : '➜'}<small>{t(({rect:'مستطيل',circle:'دائرة',oval:'بيضاوي',triangle:'مثلث',diamond:'معين',star:'نجمة',arrow:'سهم'} as Record<string,string>)[shape], shape)}</small></button>)}
      </div></div></div>}
    <div className="canvas-wrap"><div className="canvas-topline"><span>{t('صفحة','Page')} {activePageIndex + 1} / {pages.length}</span><span>{activePage.background ? t('صفحة من ملف PDF', 'Imported PDF page') : t('مساحة الشرح', 'Teaching canvas')}</span></div><div className="canvas-stage" style={{ width: stageWidth, height: stageHeight }}>
      {activePage.background && <img src={activePage.background} alt={`PDF page ${activePageIndex + 1}`} className="pdf-underlay"/>}
      <Stage width={stageWidth} height={stageHeight} ref={stageRef} onMouseDown={startDraw} onMousemove={moveDraw} onMouseup={stopDraw} onTouchStart={startDraw} onTouchMove={moveDraw} onTouchEnd={stopDraw} style={{ position: 'absolute', inset: 0, touchAction: 'none', cursor: tool === 'pen' || tool === 'highlighter' ? 'crosshair' : tool === 'eraser' ? 'cell' : 'default' }}>
        <Layer>
          {items.map(item => {
            const common = {
              key: item.id,
              ref: (node: Konva.Node | null) => { if (node) nodeRefs.current[item.id] = node; else delete nodeRefs.current[item.id]; },
              draggable: tool === 'hand',
              onClick: () => { if (tool === 'hand') setSelectedItemId(item.id); },
              onTap: () => { if (tool === 'hand') setSelectedItemId(item.id); },
              onDragStart: () => { if (tool === 'hand') { snapshot(); setSelectedItemId(item.id); } },
              onTransformEnd: (e: any) => {
                const node = e.target;
                updateItems(old => old.map(x => x.id === item.id ? { ...x, scaleX: node.scaleX(), scaleY: node.scaleY(), rotation: node.rotation() } : x));
              }
            };
            const persistPosition = (e: any, offsetX = 0, offsetY = 0) => {
              updateItems(old => old.map(x => x.id === item.id ? { ...x, x: e.target.x() - offsetX, y: e.target.y() - offsetY } : x));
            };
            if (item.emoji) return <KonvaText {...common} x={item.x || 0} y={item.y || 0} text={item.text || '⭐'} fontSize={item.width || 42} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => persistPosition(e)} />;
            if (item.tool === 'shape' && item.shape === 'rect') return <Rect {...common} x={item.x || 0} y={item.y || 0} width={110} height={70} stroke={item.color} strokeWidth={item.width} cornerRadius={8} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => persistPosition(e)} />;
            if (item.tool === 'shape' && item.shape === 'circle') return <Circle {...common} x={(item.x || 0) + 45} y={(item.y || 0) + 35} radius={38} stroke={item.color} strokeWidth={item.width} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => persistPosition(e, 45, 35)} />;
            if (item.tool === 'shape' && item.shape === 'triangle') return <RegularPolygon {...common} x={(item.x || 0) + 40} y={(item.y || 0) + 40} sides={3} radius={40} stroke={item.color} strokeWidth={item.width} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => persistPosition(e, 40, 40)} />;
            if (item.tool === 'shape' && item.shape === 'diamond') return <RegularPolygon {...common} x={(item.x || 0) + 40} y={(item.y || 0) + 40} sides={4} radius={40} stroke={item.color} strokeWidth={item.width} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={45 + (item.rotation || 0)} onDragEnd={(e) => persistPosition(e, 40, 40)} />;
            if (item.tool === 'shape' && item.shape === 'oval') return <Ellipse {...common} x={(item.x || 0) + 55} y={(item.y || 0) + 35} radiusX={55} radiusY={35} stroke={item.color} strokeWidth={item.width} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => persistPosition(e, 55, 35)} />;
            if (item.tool === 'shape' && item.shape === 'star') return <Star {...common} x={(item.x || 0) + 40} y={(item.y || 0) + 40} numPoints={5} innerRadius={18} outerRadius={40} stroke={item.color} strokeWidth={item.width} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => persistPosition(e, 40, 40)} />;
            if (item.tool === 'shape' && item.shape === 'arrow') return <Arrow {...common} points={item.points || []} stroke={item.color} fill={item.color} strokeWidth={item.width} pointerLength={14} pointerWidth={14} x={0} y={0} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => {
              const dx = e.target.x(), dy = e.target.y();
              updateItems(old => old.map(x => x.id === item.id ? { ...x, points: (x.points || []).map((n, i) => n + (i % 2 === 0 ? dx : dy)) } : x));
              e.target.position({ x: 0, y: 0 });
            }} />;
            if (item.tool === 'text') return <KonvaText {...common} x={item.x || 0} y={item.y || 0} text={item.text || ''} fill={item.color} fontSize={item.fontSize || 22} fontFamily={item.fontFamily || 'Cairo'} fontStyle={item.fontStyle || 'normal'} align={item.align || 'right'} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDblClick={() => { setTextDraft(item.text || ''); setTextFontSize(item.fontSize || 22); setTextFontFamily(item.fontFamily || 'Cairo'); setTextBold((item.fontStyle || '').includes('bold')); setTextItalic((item.fontStyle || '').includes('italic')); setTextAlign(item.align || 'right'); setTextPosition({ x: item.x || 0, y: item.y || 0 }); setSelectedItemId(item.id); setTextDialogOpen(true); }} onDragEnd={(e) => persistPosition(e)} />;
            return <Line {...common} points={item.points || []} stroke={item.color} strokeWidth={item.width} tension={0.35} lineCap="round" lineJoin="round" globalCompositeOperation={item.tool === 'eraser' ? 'destination-out' : 'source-over'} scaleX={item.scaleX || 1} scaleY={item.scaleY || 1} rotation={item.rotation || 0} onDragEnd={(e) => {
              const dx = e.target.x(), dy = e.target.y();
              updateItems(old => old.map(x => x.id === item.id ? { ...x, points: (x.points || []).map((n, i) => n + (i % 2 === 0 ? dx : dy)) } : x));
              e.target.position({ x: 0, y: 0 });
            }} />;
          })}
          <Transformer ref={transformerRef} rotateEnabled={true} resizeEnabled={true} enabledAnchors={['top-left','top-center','top-right','middle-left','middle-right','bottom-left','bottom-center','bottom-right']} boundBoxFunc={(oldBox, newBox) => newBox.width < 12 || newBox.height < 12 ? oldBox : newBox}/>
        </Layer>
      </Stage>
      {!activePage.background && items.length === 0 && <div className="canvas-empty"><div className="canvas-empty-icon"><Pen size={24}/></div><b>{t('ابدأ الشرح من هنا', 'Start teaching here')}</b><span>{t('اختار القلم وابدأ اكتب أو ارفع ملف PDF للشرح عليه.', 'Choose a pen to write, or upload a PDF to annotate.')}</span></div>}
    </div>
    {!guestMode && <><div className="page-tabs" aria-label={t('صفحات الدرس','Lesson pages')}>{pages.map((p, i) => <button key={p.id} className={i === activePageIndex ? 'active' : ''} onClick={() => goToPage(i)}>{t('صفحة','Page')} {i + 1}</button>)}</div>
    <div className="page-controls"><button disabled={activePageIndex === 0} onClick={() => goToPage(activePageIndex - 1)} title={t('الصفحة السابقة','Previous page')}><ChevronRight size={16}/></button><span>{activePageIndex + 1} / {pages.length}</span><button disabled={activePageIndex >= pages.length - 1} onClick={() => goToPage(activePageIndex + 1)} title={t('الصفحة التالية','Next page')}><ChevronLeft size={16}/></button><button className="add-page" onClick={addPage}><Plus size={15}/>{t('إضافة صفحة','Add page')}</button><button className="delete-page" onClick={deletePage}><Trash2 size={14}/>{t('حذف الصفحة','Delete page')}</button></div></>}</div>
    <div className="board-bottom-note"><Mic size={14}/>{t('تسجيل الشرح والمايك من مميزات Pro فقط. تصدير PDF يجمع خلفيات الصفحات والرسومات.', 'Lesson recording and microphone controls are Pro-only. PDF export combines page backgrounds and annotations.')}</div>
  </section>;
}
