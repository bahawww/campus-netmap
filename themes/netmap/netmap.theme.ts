// The netmap theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in netmap.settings.json and the generated netmap.settings.ts;
// change them with `astryx experimental theme editor set netmap ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {netmapSettings} from './netmap.settings';

export const netmapTheme = defineTheme({
  extends: netmapSettings,
  name: 'netmap',
});
