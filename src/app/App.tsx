import { AppProvider } from './AppContext';
import { NavigationProvider } from './NavigationContext';
import { AppShell } from './AppShell';
import { AssistantSessionProvider } from '../features/assistant/AssistantSession';

export default function App() {
  return (
    <AppProvider>
      <NavigationProvider>
        <AssistantSessionProvider>
          <AppShell />
        </AssistantSessionProvider>
      </NavigationProvider>
    </AppProvider>
  );
}
