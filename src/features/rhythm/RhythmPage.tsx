import { useNavigation } from '../../app/NavigationContext';
import type { RhythmSection } from '../../app/NavigationContext';
import { PageHeader } from '../../ui/PageHeader';
import { Anchors } from './Anchors';
import { FinanceBoard } from './FinanceBoard';
import { WeeklyRhythm } from './WeeklyRhythm';
import { RestoreBoard } from './RestoreBoard';
import './rhythm.css';
export function RhythmPage() {
  const nav = useNavigation();
  const section = nav.rhythmSection;
  return (
    <div className="rhythm-page">
      <PageHeader title="生活节律" subtitle="日子稳一点，心里松一点。" />
      <div className="rhythm-tabs" role="tablist" aria-label="节律分区">
        {(
          [
            ['overview', '纸条与收支'],
            ['week', '一周节律'],
            ['restore', '今日回血'],
          ] as [RhythmSection, string][]
        ).map(([id, title]) => (
          <button
            key={id}
            role="tab"
            aria-selected={section === id}
            onClick={() => nav.setRhythmSection(id)}
          >
            {title}
          </button>
        ))}
      </div>
      {section === 'overview' && (
        <>
          <Anchors />
          <FinanceBoard />
        </>
      )}
      {section === 'week' && <WeeklyRhythm />}
      {section === 'restore' && <RestoreBoard />}
    </div>
  );
}
