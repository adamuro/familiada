import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/800.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BoardPage } from './board/BoardPage.tsx';
import { Home } from './Home.tsx';
import { Panel } from './panel/Panel.tsx';
import './base.css';

const PAGES: Record<string, [title: string, Page: () => React.ReactNode]> = {
  '/panel': ['Panel · Familiada', Panel],
  '/tablica': ['Tablica · Familiada', BoardPage],
};

const [title, Page] = PAGES[location.pathname.replace(/\/$/, '')] ?? ['Familiada', Home];
document.title = title;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
