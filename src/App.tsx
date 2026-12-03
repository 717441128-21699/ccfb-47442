import { useEffect, useState } from 'react';
import InventoryPage from './pages/InventoryPage';
import EditorPage from './pages/EditorPage';
import ManifestPage from './pages/ManifestPage';
import { useStore } from './store';
import { totalHoldCount, totalHoleCount } from './data/seed';

type Tab = 'editor' | 'inventory' | 'manifest';

const TABS: { key: Tab; label: string }[] = [
  { key: 'editor', label: '定线编辑' },
  { key: 'inventory', label: '岩点库存' },
  { key: 'manifest', label: '装点清单' },
];

function readHash(): Tab {
  const h = window.location.hash.replace('#/', '');
  return (TABS.some((t) => t.key === h) ? h : 'editor') as Tab;
}

export default function App() {
  const { data } = useStore();
  const [tab, setTab] = useState<Tab>(readHash);

  useEffect(() => {
    const onHash = () => setTab(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (t: Tab) => {
    window.location.hash = `/${t}`;
    setTab(t);
  };

  const holeCount = totalHoleCount(data.walls);
  const holdCount = totalHoldCount(data.holdSpecs);

  return (
    <>
      <header className="app-header">
        <div className="app-logo">🧗 抱石定线编辑器</div>
        <nav className="app-nav">
          {TABS.map((t) => (
            <button
              key={t.key}
              className={tab === t.key ? 'active' : ''}
              onClick={() => go(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="header-spacer" />
        <span className="header-stat">
          {data.walls.length} 面墙 · {holeCount} 个螺丝孔 · {holdCount} 个在册岩点
        </span>
      </header>

      <main className="page">
        {tab === 'editor' && <EditorPage />}
        {tab === 'inventory' && <InventoryPage />}
        {tab === 'manifest' && <ManifestPage />}
      </main>
    </>
  );
}
