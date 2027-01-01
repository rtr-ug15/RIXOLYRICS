import {useEffect, useState} from 'react';
import {ExportModal} from './components/ExportModal';
import {OfflineIndicator} from './components/OfflineIndicator';
import {FlightMapScreen} from './components/screens/FlightMapScreen';
import {GeneratingScreen} from './components/screens/GeneratingScreen';
import {ActiveModalTool, HomeScreen} from './components/screens/HomeScreen';
import {NewspaperMatchCutScreen} from './components/screens/NewspaperMatchCutScreen';
import {PickMediaScreen} from './components/screens/PickMediaScreen';
import {SceneEditorScreen} from './components/screens/SceneEditorScreen';
import {StylePickerScreen} from './components/screens/StylePickerScreen';
import {ToolsModals} from './components/screens/ToolsModals';
import {useEditorStore} from './store/useEditorStore';

export default function App() {
  const screen = useEditorStore((s) => s.screen);
  const restoreLatestDraftList = useEditorStore(
    (s) => s.restoreLatestDraftList,
  );

  const [activeToolModal, setActiveToolModal] = useState<ActiveModalTool>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [newspaperOpen, setNewspaperOpen] = useState(false);
  const [flightMapOpen, setFlightMapOpen] = useState(false);

  useEffect(() => {
    restoreLatestDraftList();
  }, [restoreLatestDraftList]);

  // Keyboard shortcuts when inside Scene Editor
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (useEditorStore.getState().screen !== 'editor') return;
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) useEditorStore.getState().redo();
        else useEditorStore.getState().undo();
        return;
      }

      if (isInput) return;
      if (e.code === 'Space') {
        e.preventDefault();
        const st = useEditorStore.getState();
        st.setIsPlaying(!st.isPlaying);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="min-h-screen w-full bg-white">
      {newspaperOpen ? (
        <main className="w-full max-w-[100vw] min-h-screen bg-[#0B0E0C] overflow-x-clip box-border flex flex-col">
          <NewspaperMatchCutScreen onClose={() => setNewspaperOpen(false)} />
        </main>
      ) : flightMapOpen ? (
        <main className="w-full max-w-[100vw] min-h-screen bg-[#07131A] overflow-x-clip box-border flex flex-col">
          <FlightMapScreen onClose={() => setFlightMapOpen(false)} />
        </main>
      ) : (
        <main className="w-full max-w-[100vw] min-h-screen tf-shell-bg relative overflow-x-clip box-border flex flex-col">
          {screen === 'home' && (
            <HomeScreen
              onOpenToolModal={setActiveToolModal}
              onOpenNewspaperStudio={() => setNewspaperOpen(true)}
              onOpenFlightMapStudio={() => setFlightMapOpen(true)}
            />
          )}
          {screen === 'pick_media' && (
            <PickMediaScreen onOpenToolModal={setActiveToolModal} />
          )}
          {screen === 'style_picker' && <StylePickerScreen />}
          {screen === 'generating' && <GeneratingScreen />}
          {screen === 'editor' && (
            <SceneEditorScreen onOpenExport={() => setExportOpen(true)} />
          )}
        </main>
      )}

      <ToolsModals
        activeTool={activeToolModal}
        onCloseTool={() => setActiveToolModal(null)}
        onOpenNewspaperStudio={() => {
          setActiveToolModal(null);
          setNewspaperOpen(true);
        }}
        onOpenFlightMapStudio={() => {
          setActiveToolModal(null);
          setFlightMapOpen(true);
        }}
      />

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <OfflineIndicator />
    </div>
  );
}
