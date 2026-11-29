import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { BackIcon, SaveIcon } from '../components/Icons';
import { useAuth } from '../context/AuthContext';
import { getEditorConfig } from './editor/editorRegistry';
import { saveEditorBlobFromButton, saveWorkBlob } from './editor/editorSave';

export default function EditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, updateSettings } = useAuth();

  const [work, setWork] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(user?.autoSaveEnabled ?? true);
  const [autoSaveInterval, setAutoSaveInterval] = useState(user?.autoSaveInterval ?? 30);
  const [showAutoSaveMenu, setShowAutoSaveMenu] = useState(false);
  const autoSaveMenuRef = useRef(null);

  const getEditorBlobRef = useRef(null);
  const workRef = useRef(null);

  useEffect(() => {
    workRef.current = work;
  }, [work]);

  useEffect(() => {
    setAutoSaveEnabled(user?.autoSaveEnabled ?? true);
    setAutoSaveInterval(user?.autoSaveInterval ?? 30);
  }, [user]);

  const loadWork = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get(`/works/${id}`);
      setWork(data.work);
    } catch (e) {
      console.error('Failed to load work:', e);
      alert('Не удалось загрузить работу: ' + e.message);
      navigate('/');
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => {
    loadWork();
  }, [loadWork]);

  const registerAutosaveData = useCallback((getter) => {
    getEditorBlobRef.current = getter;
  }, []);

  const saveNow = useCallback(async (isAutosave = false) => {
    const currentWork = workRef.current;
    if (!currentWork || !getEditorBlobRef.current) return;

    try {
      setSaving(true);
      const blob = await getEditorBlobRef.current();
      if (!blob) return;

      await saveWorkBlob({ work: currentWork, blob, isAutosave });
      setLastSaved(new Date());
    } catch (e) {
      console.error(e);
      if (!isAutosave) alert('Ошибка сохранения: ' + e.message);
    } finally {
      setSaving(false);
    }
  }, []);

  const saveAutoSaveSettings = async (overrides = {}) => {
    const nextEnabled = overrides.autoSaveEnabled ?? autoSaveEnabled;
    const nextInterval = Math.max(5, Math.min(3600, Number(overrides.autoSaveInterval ?? autoSaveInterval) || 30));
    try {
      await updateSettings({ autoSaveEnabled: nextEnabled, autoSaveInterval: nextInterval });
    } catch (e) {
      console.error('Failed to save autosave settings:', e);
      alert(e.message);
    }
  };

  useEffect(() => {
    if (!user?.autoSaveEnabled) return undefined;
    const intervalMs = Math.max(5, Number(user.autoSaveInterval || 30)) * 1000;
    const timer = setInterval(() => saveNow(true), intervalMs);
    return () => clearInterval(timer);
  }, [user, saveNow]);

  useEffect(() => {
    if (!showAutoSaveMenu) return undefined;
    const onMouseDown = (e) => {
      if (autoSaveMenuRef.current && !autoSaveMenuRef.current.contains(e.target)) {
        setShowAutoSaveMenu(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [showAutoSaveMenu]);

  const handleTitleBlur = async () => {
    if (!work) return;
    try {
      await api.put(`/works/${work.id}`, { title: work.title });
    } catch (e) {
      console.error('Failed to update work title:', e);
    }
  };

  if (loading) return <div className="main-content">Загрузка...</div>;
  if (!work) return null;

  const { factory: Factory, Component: EditorComponent } = getEditorConfig(work.workType);
  const factory = new Factory();

  const editorProps = {
    factory,
    work,
    onSave: async (blob, type) => {
      await saveEditorBlobFromButton({ work, blob, type });
      setLastSaved(new Date());
    },
    onAutosaveData: registerAutosaveData,
  };

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="d-flex align-items-center gap-2">
          <button className="icon-btn" title="Назад" onClick={() => navigate('/')}>
            <BackIcon />
          </button>
          <input
            className="form-control"
            style={{ width: 260, height: 32 }}
            value={work.title}
            onChange={(e) => setWork({ ...work, title: e.target.value })}
            onBlur={handleTitleBlur}
          />
          <span className="muted" style={{ fontSize: 12 }}>({({ raster: 'Растр', svg: 'SVG', '3d': '3D' })[work.workType] || work.workType})</span>
        </div>

        <div className="d-flex align-items-center gap-2">
          <div ref={autoSaveMenuRef} style={{ position: 'relative' }}>
            <button
              className="icon-btn"
              title="Настройки автосохранения"
              onClick={() => setShowAutoSaveMenu((v) => !v)}
              style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            {showAutoSaveMenu && (
              <div
                style={{
                  position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 1000,
                  background: 'var(--panel, #2a2a2a)', border: '1px solid var(--border, #444)',
                  borderRadius: 8, padding: 12, minWidth: 220, boxShadow: '0 8px 24px rgba(0,0,0,0.35)'
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Автосохранение</div>
                <label className="d-flex align-items-center gap-2 mb-2" style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={autoSaveEnabled}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setAutoSaveEnabled(v);
                      saveAutoSaveSettings({ autoSaveEnabled: v });
                    }}
                  />
                  Включено
                </label>
                <label className="d-flex align-items-center gap-2 mb-2" style={{ fontSize: 13 }}>
                  <span>Интервал</span>
                  <input
                    type="number"
                    className="form-control"
                    style={{ width: 72, height: 30, padding: '2px 6px' }}
                    value={autoSaveInterval}
                    onChange={(e) => setAutoSaveInterval(e.target.value)}
                    onBlur={() => saveAutoSaveSettings()}
                    min={5}
                    max={3600}
                  />
                  <span className="muted">с</span>
                </label>
              </div>
            )}
          </div>
          {lastSaved && (
            <span className="muted" style={{ fontSize: 12 }}>Сохранено: {lastSaved.toLocaleTimeString()}</span>
          )}
          <button className="btn btn-primary d-flex align-items-center gap-1" onClick={() => saveNow(false)} disabled={saving}>
            <SaveIcon /> {saving ? '...' : 'Сохранить'}
          </button>
        </div>
      </div>

      <EditorComponent {...editorProps} />
    </div>
  );
}
