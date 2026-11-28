import { AppProvider } from './AppContext';
import { NavigationProvider } from './NavigationContext';
import { AppShell } from './AppShell';
import { FocusProvider } from '../features/focus/FocusController';
import { AssistantSessionProvider } from '../features/assistant/AssistantSession';
import { MeditationProvider } from '../features/rhythm/MeditationController';

/**
 * Composition root. State lives in four providers instead of one component:
 * app data (records, modules, writes), navigation (tab, overlay, page filters),
 * focus (timer, music, immersive) and the assistant session (current conversation).
 */
export default function App() {
  return (
    <AppProvider>
      <NavigationProvider>
        <FocusProvider>
          <AssistantSessionProvider>
            <MeditationProvider>
              <AppShell />
            </MeditationProvider>
          </AssistantSessionProvider>
        </FocusProvider>
      </NavigationProvider>
    </AppProvider>
  );
}
