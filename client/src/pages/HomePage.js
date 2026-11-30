import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import CreateWorkModal from './home/CreateWorkModal';
import HomeHeader from './home/HomeHeader';
import WorksGrid from './home/WorksGrid';

export default function HomePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [works, setWorks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('Без названия');
  const [newType, setNewType] = useState('raster');
  const [newWidth, setNewWidth] = useState(800);
  const [newHeight, setNewHeight] = useState(600);
  const [newUnit, setNewUnit] = useState('px');

  const loadWorks = async () => {
    setLoading(true);
    try {
      const data = await api.get('/works');
      setWorks(data.works || []);
    } catch (e) {
      console.error('Failed to load works:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorks();
  }, []);

  const createWork = async (e) => {
    e.preventDefault();
    try {
      const payload = { title: newTitle || 'Без названия', workType: newType };
      if (newType === 'svg') {
        payload.metadata = {
          width: Math.max(1, Number(newWidth) || 800),
          height: Math.max(1, Number(newHeight) || 600),
          unit: newUnit === 'mm' ? 'mm' : 'px',
        };
      }
      const data = await api.post('/works', payload);
      setShowCreate(false);
      navigate(`/editor/${data.work.id}`);
    } catch (err) {
      console.error('Failed to create work:', err);
      alert(err.message);
    }
  };

  const deleteWork = async (id) => {
    if (!window.confirm('Удалить работу?')) return;
    try {
      await api.delete(`/works/${id}`);
      setWorks((current) => current.filter((work) => work.id !== id));
    } catch (err) {
      console.error('Failed to delete work:', err);
      alert(err.message);
    }
  };

  return (
    <div className="app-shell">
      <HomeHeader username={user?.username} onCreate={() => setShowCreate(true)} onLogout={logout} />

      <div className="main-content">
        <div className="mb-3">
          <h4 className="m-0">Мои работы</h4>
        </div>

        {showCreate && (
          <CreateWorkModal
            title={newTitle}
            workType={newType}
            width={newWidth}
            height={newHeight}
            unit={newUnit}
            onTitleChange={setNewTitle}
            onTypeChange={setNewType}
            onWidthChange={setNewWidth}
            onHeightChange={setNewHeight}
            onUnitChange={setNewUnit}
            onSubmit={createWork}
            onCancel={() => setShowCreate(false)}
          />
        )}

        <WorksGrid
          works={works}
          loading={loading}
          onOpen={(workId) => navigate(`/editor/${workId}`)}
          onDelete={deleteWork}
        />
      </div>
    </div>
  );
}
