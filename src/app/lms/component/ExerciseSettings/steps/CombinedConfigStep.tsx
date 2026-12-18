import React from 'react';
import { List, Terminal } from 'lucide-react';
import ui from '../SettingsScreen.module.css';
import { Segmented } from '../FormControls';

// Combined exercises: the MCQ part and the programming part, one tab each. Both
// are rendered by ExerciseSettings and passed in.
interface CombinedConfigStepProps {
  combinedConfigTab: 'mcq' | 'programming';
  setCombinedConfigTab: (tab: 'mcq' | 'programming') => void;
  validationErrors: any;
  mcqContent: React.ReactNode;
  programmingContent: React.ReactNode;
}

export const CombinedConfigStep: React.FC<CombinedConfigStepProps> = ({
  combinedConfigTab, setCombinedConfigTab, validationErrors, mcqContent, programmingContent,
}) => {
  const hasError = (part: string) => Object.keys(validationErrors).some(key => key.startsWith(part));
  const tab = (value: 'mcq' | 'programming', name: string, Icon: typeof List) => ({
    value, label: name,
    icon: <><Icon size={16} aria-hidden="true" />{hasError(value) && <i title="Something here needs fixing" />}</>,
  });
  return <>
    <div style={{ marginBottom: 24 }}>
      <Segmented label="Part of the exercise" value={combinedConfigTab}
        onChange={value => setCombinedConfigTab(value as 'mcq' | 'programming')}
        options={[tab('mcq', 'MCQ', List), tab('programming', 'Programming', Terminal)]} />
    </div>
    {combinedConfigTab === 'mcq' ? mcqContent : programmingContent}
  </>;
};
