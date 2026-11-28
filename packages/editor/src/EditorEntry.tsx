import '@xyflow/react/dist/style.css';
import './styles.css';

import { App } from './App';

// Every chosen domain's canvas part (`domains.ts` explains the split): node
// views, palette and quick-add entries, which only the editor route needs.
import 'virtual:joveworks-domains/editor';

export default App;
