import { useEffect, useState } from 'react';
import { localMinute } from './nowItem';

export function useMinute() {
  const [minute, setMinute] = useState(localMinute);
  useEffect(() => {
    const refresh = () => setMinute(localMinute());
    const timer = setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return minute;
}
