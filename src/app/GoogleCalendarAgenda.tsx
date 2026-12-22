import { callPluginRpc } from '@zana-ai/zcc-plugin-sdk/app';
import { CalendarAgenda, createPluginCalendarClient, type CalendarAgendaSupplement } from '@zana-ai/zcc-ui/calendar-agenda';
import { googleCalendarLogo } from './google-calendar-logo.js';

const directSource = { id: 'zana-google-connector', label: 'Direct Google connection' };
const client = createPluginCalendarClient(callPluginRpc, directSource);

export function GoogleCalendarAgenda({ supplement, compact }: { supplement?: CalendarAgendaSupplement; compact?: boolean }) {
  return <CalendarAgenda client={client} serviceName="Google Calendar"
    icon={<img src={googleCalendarLogo} width={20} height={20} alt="" />}
    defaultSourceId={directSource.id} preferenceKey="zcc:calendar-source:v1" cacheKey="zcc:calendar-cache:v1" supplement={supplement} presentation={compact ? 'list' : 'timeline'} />;
}
